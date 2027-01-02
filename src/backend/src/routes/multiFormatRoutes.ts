import { Router, Response } from 'express';
import crypto from 'crypto';
import path from 'path';
import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import multer from 'multer';
import JSZip from 'jszip';
import { ensureUserPersonalOrganization, pool } from '../db';
import {
  AuthenticatedRequest,
  canEditDocument,
  canViewDocument,
  isOrganizationCreator,
  isOrganizationManager,
  isOrganizationMember,
  requireAuth,
} from '../auth';
import {
  Document,
  DocumentFormat,
  DocumentType,
  DocumentVersionSnapshot,
  WordPageSetup,
} from '../models';
import {
  DEFAULT_WORD_PAGE_SETUP,
  buildDocxFromContent,
  createStarterWordHtml,
  normalizePageSetup,
  parseDocxToHtml,
} from '../wordService';
import {
  bakePdfWithAnnotations,
  createBlankPdfBuffer,
  extractPdfPages,
  inspectPdfBuffer,
  mergePdfBuffers,
  normalizePdfAnnotations,
  parsePageRangeString,
} from '../pdfService';

export const multiFormatRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB
  },
});

function formatDocRow(row: any): Document {
  let tags: string[] = [];
  if (typeof row.tags === 'string') {
    try {
      tags = JSON.parse(row.tags);
    } catch {
      tags = [];
    }
  } else if (Array.isArray(row.tags)) {
    tags = row.tags;
  }

  let elementsData: Record<string, any> = {};
  if (typeof row.elements_data === 'string') {
    try {
      elementsData = JSON.parse(row.elements_data);
    } catch {
      elementsData = {};
    }
  } else if (typeof row.elements_data === 'object' && row.elements_data !== null) {
    elementsData = row.elements_data;
  }

  const orgId = row.organization_id || row.team_id || null;

  return {
    id: row.id,
    title: row.title,
    project_id: row.project_id || null,
    project_association_type: row.project_association_type || null,
    organization_id: orgId,
    team_id: orgId,
    assigned_team_id: row.assigned_team_id || null,
    assigned_team_name: row.assigned_team_name || undefined,
    template_id: row.template_id,
    template_title: row.template_title,
    document_type: row.document_type === 'personal' ? 'personal' : 'project_shared',
    is_submittable: Boolean(row.is_submittable),
    copied_from_id: row.copied_from_id || null,
    master_creator_id: row.master_creator_id || null,
    status: row.status,
    author: row.author || 'Anonymous',
    created_by: row.created_by || null,
    creator_name: row.creator_name || undefined,
    creator_username: row.creator_username || undefined,
    last_edited_by: row.last_edited_by || null,
    tags,
    elements_data: elementsData,
    compiled_markdown: row.compiled_markdown || '',
    format: (row.format || 'markdown') as DocumentFormat,
    rev: Number(row.rev || 1),
    version_tag: row.version_tag || row.latex_version_tag || null,
    current_version_id: row.current_version_id || row.latex_current_version_id || null,
    submissions_count: Number(row.submissions_count || 0),
    copies_count: Number(row.copies_count || 0),
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
  };
}

async function fetchFormattedDocument(docId: string): Promise<Document | null> {
  const [rows] = await pool.query<any[]>(
    `SELECT d.*,
       u.name as creator_name,
       u.username as creator_username,
       p.association_type as project_association_type,
       ot.name as assigned_team_name,
       (SELECT version_tag FROM latex_projects WHERE document_id = d.id LIMIT 1) as latex_version_tag,
       (SELECT current_version_id FROM latex_projects WHERE document_id = d.id LIMIT 1) as latex_current_version_id,
       (SELECT COUNT(*) FROM document_submissions WHERE (document_id = d.id OR document_id IN (SELECT id FROM documents WHERE copied_from_id = d.id)) AND status = 'submitted') as submissions_count,
       (SELECT COUNT(*) FROM documents WHERE copied_from_id = d.id) as copies_count
     FROM documents d
     LEFT JOIN users u ON d.created_by = u.id
     LEFT JOIN projects p ON d.project_id = p.id
     LEFT JOIN organization_teams ot ON d.assigned_team_id = ot.id
     WHERE d.id = ?`,
    [docId]
  );
  if (!rows || rows.length === 0) return null;
  return formatDocRow(rows[0]);
}

function parseTagsInput(raw: any): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t).trim().replace(/^#+/, '')).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((t) => String(t).trim().replace(/^#+/, '')).filter(Boolean);
        }
      } catch {
        // fall through to comma split
      }
    }
    return trimmed
      .split(',')
      .map((t) => t.trim().replace(/^#+/, ''))
      .filter(Boolean);
  }
  return [];
}

async function resolveTargetWorkspace(
  user: { id: string; username: string; name: string },
  rawOrgId?: string | null,
  rawProjectId?: string | null,
  requestedDocType?: string | null
): Promise<
  | {
      ok: true;
      organizationId: string;
      projectId: string | null;
      docType: DocumentType;
      isPersonalWorkspace: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  const personalOrgId = await ensureUserPersonalOrganization(user.id, user.username, user.name);
  const cleanProjectId = rawProjectId && String(rawProjectId).trim() && rawProjectId !== 'null' ? String(rawProjectId).trim() : null;
  const cleanOrgId =
    rawOrgId && String(rawOrgId).trim() && rawOrgId !== 'null' && rawOrgId !== 'personal'
      ? String(rawOrgId).trim()
      : null;

  if (cleanProjectId) {
    const [projRows] = await pool.query<any[]>('SELECT * FROM projects WHERE id = ?', [cleanProjectId]);
    if (!projRows || projRows.length === 0) {
      return { ok: false, status: 400, error: 'Selected project not found' };
    }
    const proj = projRows[0];
    const projOrgId = proj.organization_id || proj.team_id || personalOrgId;
    const isMember = await isOrganizationMember(user.id, projOrgId);
    if (!isMember) {
      return { ok: false, status: 403, error: 'You are not a member of the organization for this project' };
    }

    if (proj.document_creation_permission === 'creator_only') {
      const isProjCreator = proj.created_by === user.id;
      const isOrgCreator = await isOrganizationCreator(user.id, projOrgId);
      if (!isProjCreator && !isOrgCreator) {
        return { ok: false, status: 403, error: 'Only the project creator can add documents to this project' };
      }
    }

    const isPersonalWs = projOrgId === personalOrgId;
    let docType: DocumentType = 'project_shared';
    if (isPersonalWs || proj.association_type === 'individual') {
      docType = 'personal';
    } else if (requestedDocType === 'personal') {
      docType = 'personal';
    }
    return {
      ok: true,
      organizationId: projOrgId,
      projectId: cleanProjectId,
      docType,
      isPersonalWorkspace: isPersonalWs,
    };
  }

  if (cleanOrgId) {
    const isMember = await isOrganizationMember(user.id, cleanOrgId);
    if (!isMember) {
      return { ok: false, status: 403, error: 'You are not a member of the selected workspace' };
    }
    const isPersonalWs = cleanOrgId === personalOrgId;
    const docType: DocumentType = isPersonalWs
      ? 'personal'
      : requestedDocType === 'personal'
      ? 'personal'
      : 'project_shared';
    return {
      ok: true,
      organizationId: cleanOrgId,
      projectId: null,
      docType,
      isPersonalWorkspace: isPersonalWs,
    };
  }

  // Default: User's Personal Workspace ({username}_workspace)
  return {
    ok: true,
    organizationId: personalOrgId,
    projectId: null,
    docType: 'personal',
    isPersonalWorkspace: true,
  };
}

function detectUploadKind(filename: string, mimetype?: string): 'docx' | 'pdf' | 'latex_tex' | 'latex_zip' | 'markdown_file' | null {
  const ext = path.extname(filename || '').toLowerCase();
  if (ext === '.docx') return 'docx';
  if (ext === '.pdf' || mimetype === 'application/pdf') return 'pdf';
  if (ext === '.tex') return 'latex_tex';
  if (ext === '.zip') return 'latex_zip';
  if (ext === '.md' || ext === '.markdown') return 'markdown_file';
  if (mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (mimetype === 'text/markdown' || mimetype === 'text/x-markdown') return 'markdown_file';
  if (mimetype === 'application/x-tex' || mimetype === 'text/x-tex') return 'latex_tex';
  return null;
}

const LATEX_TEXT_EXTS = new Set(['.tex', '.bib', '.sty', '.cls', '.bst', '.def', '.cfg', '.txt', '.md', '.tikz']);
const LATEX_BINARY_MIMES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.eps': 'application/postscript',
  '.svg': 'image/svg+xml',
};

// ==============================================================================
// 1. Multi-Format Document Upload (PDF, MS Word .docx, LaTeX .tex/.zip, Markdown .md)
// ==============================================================================

multiFormatRouter.post(
  '/documents/upload',
  requireAuth,
  upload.single('file'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const file = req.file;
      if (!file || !file.buffer) {
        return res.status(400).json({ error: 'No file uploaded. Please attach a PDF, Word (.docx), LaTeX (.tex/.zip), or Markdown (.md) file.' });
      }

      const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8') || file.originalname || 'uploaded-document';
      const uploadKind = detectUploadKind(originalName, file.mimetype);
      if (!uploadKind) {
        return res.status(400).json({
          error: 'Unsupported file format. Supported formats: .docx (MS Word), .pdf (PDF), .tex or .zip (LaTeX), and .md (Markdown).',
        });
      }

      const ws = await resolveTargetWorkspace(
        user,
        req.body?.organization_id || req.body?.team_id,
        req.body?.project_id,
        req.body?.document_type
      );
      if (!ws.ok) {
        return res.status(ws.status).json({ error: ws.error });
      }

      const baseName = path.basename(originalName, path.extname(originalName)).trim() || 'Uploaded Document';
      const docTitle =
        req.body?.title && typeof req.body.title === 'string' && req.body.title.trim()
          ? req.body.title.trim()
          : baseName;
      const cleanAuthor =
        (req.body?.author && typeof req.body.author === 'string' && req.body.author.trim()) ||
        user.name ||
        user.username;
      const cleanTags = parseTagsInput(req.body?.tags);
      const docId = `doc-${crypto.randomBytes(4).toString('hex')}`;

      // ------------------------------------------------------------------------
      // A. MS Word (.docx) Upload
      // ------------------------------------------------------------------------
      if (uploadKind === 'docx') {
        let parsedHtml = '<p></p>';
        try {
          const parsed = await parseDocxToHtml(file.buffer);
          parsedHtml = parsed.html;
        } catch (parseErr: any) {
          return res.status(400).json({
            error: 'Invalid or corrupted .docx file. Please upload a valid Microsoft Word (.docx) document.',
            detail: parseErr.message,
          });
        }

        const wordId = `word-${crypto.randomUUID()}`;
        const ver0Id = `ver-${crypto.randomUUID()}`;
        const pageSetup = normalizePageSetup(null);

        await pool.query(
          `INSERT INTO documents (
             id, title, project_id, organization_id, template_id, template_title,
             document_type, format, is_submittable, status, author, created_by, last_edited_by,
             version_tag, current_version_id, rev, tags, elements_data, compiled_markdown, created_at, updated_at
           ) VALUES (?, ?, ?, ?, 'tpl-word-docx', 'MS Word Document', ?, 'docx', FALSE, 'draft', ?, ?, ?, '0', ?, 1, ?, ?, '', NOW(), NOW())`,
          [
            docId,
            docTitle,
            ws.projectId,
            ws.organizationId,
            ws.docType,
            cleanAuthor,
            user.id,
            user.id,
            ver0Id,
            JSON.stringify(cleanTags),
            JSON.stringify({ original_filename: originalName, file_size: file.size }),
          ]
        );

        await pool.query(
          `INSERT INTO word_documents (
             id, document_id, content_html, content_json, docx_data, page_setup,
             original_filename, file_size, rev, created_at, updated_at
           ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 1, NOW(), NOW())`,
          [
            wordId,
            docId,
            parsedHtml,
            file.buffer,
            JSON.stringify(pageSetup),
            originalName,
            file.buffer.length,
          ]
        );

        await pool.query(
          `INSERT INTO document_versions (
             id, document_id, format, version_number, version_tag, comment,
             created_by, creator_name, snapshot_meta, binary_data, created_at
           ) VALUES (?, ?, 'docx', 0, '0', 'Initial uploaded MS Word document', ?, ?, ?, ?, NOW())`,
          [
            ver0Id,
            docId,
            user.id,
            cleanAuthor,
            JSON.stringify({ content_html: parsedHtml, content_json: null, page_setup: pageSetup }),
            file.buffer,
          ]
        );

        const created = await fetchFormattedDocument(docId);
        return res.status(201).json(created);
      }

      // ------------------------------------------------------------------------
      // B. PDF (.pdf) Upload
      // ------------------------------------------------------------------------
      if (uploadKind === 'pdf') {
        let pageCount = 1;
        let defaultAnnotations: any;
        try {
          const info = await inspectPdfBuffer(file.buffer);
          pageCount = info.pageCount;
          defaultAnnotations = info.defaultAnnotations;
        } catch (pdfErr: any) {
          return res.status(400).json({
            error: 'Invalid or corrupted PDF file. Please upload a valid .pdf document.',
            detail: pdfErr.message,
          });
        }

        const pdfRowId = `pdf-${crypto.randomUUID()}`;
        const ver0Id = `ver-${crypto.randomUUID()}`;

        await pool.query(
          `INSERT INTO documents (
             id, title, project_id, organization_id, template_id, template_title,
             document_type, format, is_submittable, status, author, created_by, last_edited_by,
             version_tag, current_version_id, rev, tags, elements_data, compiled_markdown, created_at, updated_at
           ) VALUES (?, ?, ?, ?, 'tpl-pdf-document', 'PDF Document', ?, 'pdf', FALSE, 'draft', ?, ?, ?, '0', ?, 1, ?, ?, '', NOW(), NOW())`,
          [
            docId,
            docTitle,
            ws.projectId,
            ws.organizationId,
            ws.docType,
            cleanAuthor,
            user.id,
            user.id,
            ver0Id,
            JSON.stringify(cleanTags),
            JSON.stringify({ original_filename: originalName, file_size: file.size, page_count: pageCount }),
          ]
        );

        await pool.query(
          `INSERT INTO pdf_documents (
             id, document_id, original_pdf_data, current_pdf_data, annotations_json,
             page_count, original_filename, file_size, rev, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
          [
            pdfRowId,
            docId,
            file.buffer,
            file.buffer,
            JSON.stringify(defaultAnnotations),
            pageCount,
            originalName,
            file.buffer.length,
          ]
        );

        await pool.query(
          `INSERT INTO document_versions (
             id, document_id, format, version_number, version_tag, comment,
             created_by, creator_name, snapshot_meta, binary_data, created_at
           ) VALUES (?, ?, 'pdf', 0, '0', 'Initial uploaded PDF document', ?, ?, ?, ?, NOW())`,
          [
            ver0Id,
            docId,
            user.id,
            cleanAuthor,
            JSON.stringify({ annotations: defaultAnnotations, page_count: pageCount }),
            file.buffer,
          ]
        );

        const created = await fetchFormattedDocument(docId);
        return res.status(201).json(created);
      }

      // ------------------------------------------------------------------------
      // C. LaTeX (.tex single file or .zip multi-file project) Upload
      // ------------------------------------------------------------------------
      if (uploadKind === 'latex_tex' || uploadKind === 'latex_zip') {
        const latexProjectId = `proj-${crypto.randomUUID()}`;
        const compiler =
          req.body?.compiler && ['pdflatex', 'xelatex', 'lualatex'].includes(req.body.compiler)
            ? req.body.compiler
            : 'pdflatex';

        interface StagedFolder {
          id: string;
          parent_folder_id: string | null;
          name: string;
          path: string;
        }
        interface StagedDoc {
          id: string;
          folder_id: string | null;
          name: string;
          path: string;
          content: string;
          hasDocClass: boolean;
        }
        interface StagedBinary {
          id: string;
          folder_id: string | null;
          name: string;
          path: string;
          mime_type: string;
          data: Buffer;
        }

        const stagedFolders = new Map<string, StagedFolder>();
        const stagedDocs: StagedDoc[] = [];
        const stagedBinaries: StagedBinary[] = [];

        const ensureFolderHierarchy = (folderPath: string): string | null => {
          const clean = folderPath.replace(/^\/+|\/+$/g, '');
          if (!clean || clean === '.') return null;
          const parts = clean.split('/').filter(Boolean);
          let currentPath = '';
          let parentId: string | null = null;
          for (const segment of parts) {
            currentPath = currentPath ? `${currentPath}/${segment}` : segment;
            const existingFolder = stagedFolders.get(currentPath);
            if (existingFolder) {
              parentId = existingFolder.id;
            } else {
              const fId = `fld-${crypto.randomUUID()}`;
              stagedFolders.set(currentPath, {
                id: fId,
                parent_folder_id: parentId,
                name: segment,
                path: currentPath,
              });
              parentId = fId;
            }
          }
          return parentId;
        };

        if (uploadKind === 'latex_tex') {
          const texContent = file.buffer.toString('utf8');
          const safeTexName = path.basename(originalName).replace(/[^a-zA-Z0-9._-]/g, '_') || 'main.tex';
          stagedDocs.push({
            id: `doc-${crypto.randomUUID()}`,
            folder_id: null,
            name: safeTexName,
            path: safeTexName,
            content: texContent,
            hasDocClass: /\\documentclass/i.test(texContent),
          });
        } else {
          // .zip archive
          let zip: JSZip;
          try {
            zip = await JSZip.loadAsync(file.buffer);
          } catch (zipErr: any) {
            return res.status(400).json({
              error: 'Invalid or corrupted .zip archive.',
              detail: zipErr.message,
            });
          }

          const validEntries: Array<{ relPath: string; entry: JSZip.JSZipObject }> = [];
          zip.forEach((relPath, entry) => {
            if (entry.dir) return;
            const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
            if (
              !normalized ||
              normalized.includes('..') ||
              normalized.startsWith('__MACOSX/') ||
              path.posix.basename(normalized).startsWith('.')
            ) {
              return;
            }
            validEntries.push({ relPath: normalized, entry });
          });

          // Strip single wrapper root folder if every entry shares the same top directory
          if (validEntries.length > 0) {
            const firstSegs = new Set(
              validEntries.map((e) => {
                const idx = e.relPath.indexOf('/');
                return idx > 0 ? e.relPath.slice(0, idx) : '';
              })
            );
            if (firstSegs.size === 1 && !firstSegs.has('')) {
              const prefix = `${Array.from(firstSegs)[0]}/`;
              for (const item of validEntries) {
                item.relPath = item.relPath.slice(prefix.length);
              }
            }
          }

          for (const { relPath, entry } of validEntries) {
            if (!relPath) continue;
            const ext = path.posix.extname(relPath).toLowerCase();
            const fileName = path.posix.basename(relPath);
            const dirName = path.posix.dirname(relPath);
            const folderId = dirName && dirName !== '.' ? ensureFolderHierarchy(dirName) : null;

            if (LATEX_TEXT_EXTS.has(ext)) {
              const content = await entry.async('string');
              stagedDocs.push({
                id: `doc-${crypto.randomUUID()}`,
                folder_id: folderId,
                name: fileName,
                path: relPath,
                content,
                hasDocClass: ext === '.tex' && /\\documentclass/i.test(content),
              });
            } else {
              const buf = await entry.async('nodebuffer');
              stagedBinaries.push({
                id: `file-${crypto.randomUUID()}`,
                folder_id: folderId,
                name: fileName,
                path: relPath,
                mime_type: LATEX_BINARY_MIMES[ext] || 'application/octet-stream',
                data: buf,
              });
            }
          }

          if (!stagedDocs.some((d) => d.name.toLowerCase().endsWith('.tex'))) {
            return res.status(400).json({
              error: 'Uploaded LaTeX .zip archive does not contain any .tex source files.',
            });
          }
        }

        // Choose main root_doc_id: root main.tex with \documentclass -> any main.tex -> any .tex with \documentclass -> first .tex
        const texDocs = stagedDocs.filter((d) => d.name.toLowerCase().endsWith('.tex'));
        const chosenRoot =
          texDocs.find((d) => d.path === 'main.tex' && d.hasDocClass) ||
          texDocs.find((d) => d.name === 'main.tex') ||
          texDocs.find((d) => d.hasDocClass) ||
          texDocs[0] ||
          stagedDocs[0];
        const rootDocId = chosenRoot ? chosenRoot.id : null;
        const snapshot0Id = `ver-${crypto.randomUUID()}`;

        await pool.query(
          `INSERT INTO documents (
             id, title, project_id, organization_id, template_id, template_title,
             document_type, format, is_submittable, status, author, created_by, last_edited_by,
             version_tag, current_version_id, rev, tags, elements_data, compiled_markdown, created_at, updated_at
           ) VALUES (?, ?, ?, ?, 'tpl-latex-upload', 'Uploaded LaTeX Project', ?, 'latex', FALSE, 'draft', ?, ?, ?, '0', ?, 1, ?, ?, '', NOW(), NOW())`,
          [
            docId,
            docTitle,
            ws.projectId,
            ws.organizationId,
            ws.docType,
            cleanAuthor,
            user.id,
            user.id,
            snapshot0Id,
            JSON.stringify(cleanTags),
            JSON.stringify({ original_filename: originalName }),
          ]
        );

        await pool.query(
          `INSERT INTO latex_projects (
             id, document_id, name, description, compiler, root_doc_id, version_tag, current_version_id, active, created_at, updated_at
           ) VALUES (?, ?, ?, '', ?, ?, '0', ?, TRUE, NOW(), NOW())`,
          [latexProjectId, docId, docTitle, compiler, rootDocId, snapshot0Id]
        );

        for (const fld of stagedFolders.values()) {
          await pool.query(
            `INSERT INTO latex_folders (id, project_id, parent_folder_id, name, path, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
            [fld.id, latexProjectId, fld.parent_folder_id, fld.name, fld.path]
          );
        }

        for (const ld of stagedDocs) {
          await pool.query(
            `INSERT INTO latex_docs (id, project_id, folder_id, name, path, content, rev, version, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, 1, NOW(), NOW())`,
            [ld.id, latexProjectId, ld.folder_id, ld.name, ld.path, ld.content]
          );
        }

        for (const lf of stagedBinaries) {
          await pool.query(
            `INSERT INTO latex_files (id, project_id, folder_id, name, path, size, mime_type, data, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [lf.id, latexProjectId, lf.folder_id, lf.name, lf.path, lf.data.length, lf.mime_type, lf.data]
          );
        }

        const snapshotPayload = {
          compiler,
          root_doc_id: rootDocId,
          folders: Array.from(stagedFolders.values()),
          docs: stagedDocs.map((d) => ({
            id: d.id,
            folder_id: d.folder_id,
            name: d.name,
            path: d.path,
            content: d.content,
            rev: 0,
            version: 1,
            is_main: d.id === rootDocId,
          })),
          files: stagedBinaries.map((fl) => ({
            id: fl.id,
            folder_id: fl.folder_id,
            name: fl.name,
            path: fl.path,
            size: fl.data.length,
            mime_type: fl.mime_type,
            data_base64: fl.data.toString('base64'),
          })),
        };

        await pool.query(
          `INSERT INTO latex_doc_snapshots (id, project_id, user_id, user_name, label, version, comment, snapshot_data, created_at)
           VALUES (?, ?, ?, ?, '0', 0, 'Initial uploaded LaTeX project', ?, NOW())`,
          [snapshot0Id, latexProjectId, user.id, cleanAuthor, JSON.stringify(snapshotPayload)]
        );

        const created = await fetchFormattedDocument(docId);
        return res.status(201).json(created);
      }

      // ------------------------------------------------------------------------
      // D. Markdown (.md / .markdown) Upload
      // ------------------------------------------------------------------------
      const markdownText = file.buffer.toString('utf8');
      const ver0Id = `ver-${crypto.randomUUID()}`;

      await pool.query(
        `INSERT INTO documents (
           id, title, project_id, organization_id, template_id, template_title,
           document_type, format, is_submittable, status, author, created_by, last_edited_by,
           version_tag, current_version_id, rev, tags, elements_data, compiled_markdown, created_at, updated_at
         ) VALUES (?, ?, ?, ?, 'tpl-markdown-file', 'Markdown Document', ?, 'markdown_file', FALSE, 'draft', ?, ?, ?, '0', ?, 1, ?, ?, ?, NOW(), NOW())`,
        [
          docId,
          docTitle,
          ws.projectId,
          ws.organizationId,
          ws.docType,
          cleanAuthor,
          user.id,
          user.id,
          ver0Id,
          JSON.stringify(cleanTags),
          JSON.stringify({ original_filename: originalName, file_size: file.size }),
          markdownText,
        ]
      );

      await pool.query(
        `INSERT INTO document_versions (
           id, document_id, format, version_number, version_tag, comment,
           created_by, creator_name, snapshot_meta, binary_data, created_at
         ) VALUES (?, ?, 'markdown_file', 0, '0', 'Initial uploaded Markdown document', ?, ?, ?, NULL, NOW())`,
        [
          ver0Id,
          docId,
          user.id,
          cleanAuthor,
          JSON.stringify({ compiled_markdown: markdownText }),
        ]
      );

      const created = await fetchFormattedDocument(docId);
      return res.status(201).json(created);
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to upload document', detail: err.message });
    }
  }
);

// ==============================================================================
// 2. Native MS Word (.docx) Creation, Editing & Download APIs
// ==============================================================================

// POST /api/v1/documents/word - Create a new MS Word document in Personal or Shared Workspace
multiFormatRouter.post('/documents/word', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const {
      title,
      organization_id,
      team_id,
      project_id,
      document_type,
      author,
      tags,
      preset,
      page_setup,
      content_html,
    } = req.body || {};

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Document title is required' });
    }

    const ws = await resolveTargetWorkspace(
      user,
      organization_id || team_id,
      project_id,
      document_type
    );
    if (!ws.ok) {
      return res.status(ws.status).json({ error: ws.error });
    }

    const cleanTitle = title.trim();
    const cleanAuthor =
      (author && typeof author === 'string' && author.trim()) || user.name || user.username;
    const cleanTags = parseTagsInput(tags);
    const chosenPreset: 'blank' | 'memo' | 'report' =
      preset === 'memo' || preset === 'report' ? preset : 'blank';
    const pageSetup: WordPageSetup = normalizePageSetup(page_setup || DEFAULT_WORD_PAGE_SETUP);

    const starterHtml =
      content_html && typeof content_html === 'string' && content_html.trim()
        ? content_html
        : createStarterWordHtml(cleanTitle, chosenPreset, cleanAuthor);

    const docxBuffer = await buildDocxFromContent({
      title: cleanTitle,
      contentHtml: starterHtml,
      pageSetup,
    });

    const docId = `doc-${crypto.randomBytes(4).toString('hex')}`;
    const wordId = `word-${crypto.randomUUID()}`;
    const ver0Id = `ver-${crypto.randomUUID()}`;

    await pool.query(
      `INSERT INTO documents (
         id, title, project_id, organization_id, template_id, template_title,
         document_type, format, is_submittable, status, author, created_by, last_edited_by,
         version_tag, current_version_id, rev, tags, elements_data, compiled_markdown, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'tpl-word-docx', 'MS Word Document', ?, 'docx', FALSE, 'draft', ?, ?, ?, '0', ?, 1, ?, '{}', '', NOW(), NOW())`,
      [
        docId,
        cleanTitle,
        ws.projectId,
        ws.organizationId,
        ws.docType,
        cleanAuthor,
        user.id,
        user.id,
        ver0Id,
        JSON.stringify(cleanTags),
      ]
    );

    await pool.query(
      `INSERT INTO word_documents (
         id, document_id, content_html, content_json, docx_data, page_setup,
         original_filename, file_size, rev, created_at, updated_at
       ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 1, NOW(), NOW())`,
      [
        wordId,
        docId,
        starterHtml,
        docxBuffer,
        JSON.stringify(pageSetup),
        `${cleanTitle}.docx`,
        docxBuffer.length,
      ]
    );

    await pool.query(
      `INSERT INTO document_versions (
         id, document_id, format, version_number, version_tag, comment,
         created_by, creator_name, snapshot_meta, binary_data, created_at
       ) VALUES (?, ?, 'docx', 0, '0', 'Initial MS Word document', ?, ?, ?, ?, NOW())`,
      [
        ver0Id,
        docId,
        user.id,
        cleanAuthor,
        JSON.stringify({ content_html: starterHtml, content_json: null, page_setup: pageSetup }),
        docxBuffer,
      ]
    );

    const created = await fetchFormattedDocument(docId);
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to create MS Word document', detail: err.message });
  }
});

// GET /api/v1/documents/:id/word - Load MS Word document editor payload
multiFormatRouter.get('/documents/:id/word', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const docId = req.params.id;
    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const doc = docRows[0];
    const perm = await canViewDocument(req.user, doc);
    if (!perm.allowed) {
      return res.status(perm.status || 403).json({ error: perm.error });
    }
    const editPerm = await canEditDocument(req.user, doc);

    const [wordRows] = await pool.query<any[]>('SELECT * FROM word_documents WHERE document_id = ?', [docId]);
    if (!wordRows || wordRows.length === 0) {
      return res.status(404).json({ error: 'MS Word content record not found for this document' });
    }
    const w = wordRows[0];

    let contentJson: any = null;
    if (typeof w.content_json === 'string') {
      try {
        contentJson = JSON.parse(w.content_json);
      } catch {
        contentJson = null;
      }
    } else if (w.content_json && typeof w.content_json === 'object') {
      contentJson = w.content_json;
    }

    let rawSetup: any = null;
    if (typeof w.page_setup === 'string') {
      try {
        rawSetup = JSON.parse(w.page_setup);
      } catch {
        rawSetup = null;
      }
    } else if (w.page_setup && typeof w.page_setup === 'object') {
      rawSetup = w.page_setup;
    }

    const formattedDoc = await fetchFormattedDocument(docId);

    return res.json({
      document: formattedDoc,
      can_edit: editPerm.allowed,
      word: {
        id: w.id,
        document_id: w.document_id,
        content_html: w.content_html || '<p></p>',
        content_json: contentJson,
        page_setup: normalizePageSetup(rawSetup),
        original_filename: w.original_filename || null,
        file_size: Number(w.file_size || 0),
        rev: Number(w.rev || 1),
        created_at: new Date(w.created_at).toISOString(),
        updated_at: new Date(w.updated_at).toISOString(),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load MS Word document', detail: err.message });
  }
});

// PUT /api/v1/documents/:id/word - Save MS Word content & rebuild OOXML .docx binary
multiFormatRouter.put('/documents/:id/word', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const docId = req.params.id;
    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const doc = docRows[0];
    const perm = await canEditDocument(user, doc);
    if (!perm.allowed) {
      return res.status(perm.status || 403).json({ error: perm.error });
    }

    const [wordRows] = await pool.query<any[]>('SELECT * FROM word_documents WHERE document_id = ?', [docId]);
    if (!wordRows || wordRows.length === 0) {
      return res.status(404).json({ error: 'MS Word content record not found' });
    }
    const currentWord = wordRows[0];
    const currentRev = Number(currentWord.rev || 1);

    const { title, tags, content_html, content_json, page_setup, expected_rev } = req.body || {};
    if (expected_rev !== undefined && expected_rev !== null && Number(expected_rev) !== currentRev) {
      return res.status(409).json({
        error: 'This document was updated by another collaborator. Please reload the latest version before saving.',
        current_rev: currentRev,
      });
    }

    const nextTitle =
      title !== undefined && typeof title === 'string' && title.trim() ? title.trim() : doc.title;
    const nextHtml =
      content_html !== undefined && typeof content_html === 'string'
        ? content_html
        : currentWord.content_html || '<p></p>';
    const nextJson = content_json !== undefined ? content_json : currentWord.content_json;

    let existingSetup = null;
    try {
      existingSetup =
        typeof currentWord.page_setup === 'string'
          ? JSON.parse(currentWord.page_setup)
          : currentWord.page_setup;
    } catch {
      existingSetup = null;
    }
    const nextSetup = normalizePageSetup(page_setup || existingSetup);

    const docxBuffer = await buildDocxFromContent({
      title: nextTitle,
      contentJson: typeof nextJson === 'string' ? JSON.parse(nextJson) : nextJson,
      contentHtml: nextHtml,
      pageSetup: nextSetup,
    });

    const nextRev = currentRev + 1;

    await pool.query(
      `UPDATE word_documents
       SET content_html = ?, content_json = ?, docx_data = ?, page_setup = ?, file_size = ?, rev = ?, updated_at = NOW()
       WHERE document_id = ?`,
      [
        nextHtml,
        nextJson ? (typeof nextJson === 'string' ? nextJson : JSON.stringify(nextJson)) : null,
        docxBuffer,
        JSON.stringify(nextSetup),
        docxBuffer.length,
        nextRev,
        docId,
      ]
    );

    if (tags !== undefined) {
      const cleanTags = parseTagsInput(tags);
      await pool.query(
        `UPDATE documents SET title = ?, tags = ?, last_edited_by = ?, rev = ?, updated_at = NOW() WHERE id = ?`,
        [nextTitle, JSON.stringify(cleanTags), user.id, nextRev, docId]
      );
    } else {
      await pool.query(
        `UPDATE documents SET title = ?, last_edited_by = ?, rev = ?, updated_at = NOW() WHERE id = ?`,
        [nextTitle, user.id, nextRev, docId]
      );
    }

    const updatedDoc = await fetchFormattedDocument(docId);
    return res.json({
      document: updatedDoc,
      rev: nextRev,
      file_size: docxBuffer.length,
      updated_at: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to save MS Word document', detail: err.message });
  }
});

// GET /api/v1/documents/:id/word/download - Download .docx binary
multiFormatRouter.get('/documents/:id/word/download', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const docId = req.params.id;
    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const doc = docRows[0];
    const perm = await canViewDocument(req.user, doc);
    if (!perm.allowed) {
      return res.status(perm.status || 403).json({ error: perm.error });
    }

    const [wordRows] = await pool.query<any[]>('SELECT * FROM word_documents WHERE document_id = ?', [docId]);
    if (!wordRows || wordRows.length === 0) {
      return res.status(404).json({ error: 'MS Word record not found' });
    }
    const w = wordRows[0];

    let buffer: Buffer;
    if (w.docx_data && Buffer.isBuffer(w.docx_data) && w.docx_data.length > 0) {
      buffer = w.docx_data;
    } else {
      let parsedJson = null;
      try {
        parsedJson = typeof w.content_json === 'string' ? JSON.parse(w.content_json) : w.content_json;
      } catch {
        parsedJson = null;
      }
      let parsedSetup = null;
      try {
        parsedSetup = typeof w.page_setup === 'string' ? JSON.parse(w.page_setup) : w.page_setup;
      } catch {
        parsedSetup = null;
      }
      buffer = await buildDocxFromContent({
        title: doc.title,
        contentJson: parsedJson,
        contentHtml: w.content_html,
        pageSetup: normalizePageSetup(parsedSetup),
      });
    }

    const safeFile =
      (doc.title || 'document')
        .replace(/[^a-zA-Z0-9._ -]/g, '')
        .trim()
        .replace(/\s+/g, '_') || 'document';

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${safeFile}.docx"`);
    res.setHeader('Content-Length', String(buffer.length));
    return res.send(buffer);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to export MS Word document', detail: err.message });
  }
});

// ==============================================================================
// 3. PDF Studio Inspection, Streaming & Non-Destructive Baking APIs
// ==============================================================================

// POST /api/v1/documents/pdf - Create a new blank PDF document from scratch
multiFormatRouter.post('/documents/pdf', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const {
      title,
      organization_id,
      team_id,
      project_id,
      document_type,
      author,
      tags,
      page_size,
      orientation,
      page_count,
      background,
    } = req.body || {};

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Document title is required' });
    }

    const ws = await resolveTargetWorkspace(
      user,
      organization_id || team_id,
      project_id,
      document_type
    );
    if (!ws.ok) {
      return res.status(ws.status).json({ error: ws.error });
    }

    const cleanTitle = title.trim();
    const cleanAuthor =
      (author && typeof author === 'string' && author.trim()) || user.name || user.username;
    const cleanTags = parseTagsInput(tags);
    const chosenSize =
      page_size === 'a4' || page_size === 'legal' || page_size === 'letter' ? page_size : 'letter';
    const chosenOrientation = orientation === 'landscape' ? 'landscape' : 'portrait';
    const chosenBg =
      background === 'lined' || background === 'grid' || background === 'blank'
        ? background
        : 'blank';
    const chosenCount = Math.max(1, Math.min(50, Math.floor(Number(page_count) || 1)));

    const { buffer, pageCount, defaultAnnotations } = await createBlankPdfBuffer({
      pageSize: chosenSize,
      orientation: chosenOrientation,
      pageCount: chosenCount,
      background: chosenBg,
      title: cleanTitle,
      author: cleanAuthor,
    });

    const docId = `doc-${crypto.randomBytes(4).toString('hex')}`;
    const pdfRowId = `pdf-${crypto.randomUUID()}`;
    const ver0Id = `ver-${crypto.randomUUID()}`;

    await pool.query(
      `INSERT INTO documents (
         id, title, project_id, organization_id, template_id, template_title,
         document_type, format, is_submittable, status, author, created_by, last_edited_by,
         version_tag, current_version_id, rev, tags, elements_data, compiled_markdown, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'tpl-pdf-document', 'PDF Document', ?, 'pdf', FALSE, 'draft', ?, ?, ?, '0', ?, 1, ?, ?, '', NOW(), NOW())`,
      [
        docId,
        cleanTitle,
        ws.projectId,
        ws.organizationId,
        ws.docType,
        cleanAuthor,
        user.id,
        user.id,
        ver0Id,
        JSON.stringify(cleanTags),
        JSON.stringify({
          created_blank: true,
          page_size: chosenSize,
          orientation: chosenOrientation,
          background: chosenBg,
          page_count: pageCount,
        }),
      ]
    );

    await pool.query(
      `INSERT INTO pdf_documents (
         id, document_id, original_pdf_data, current_pdf_data, annotations_json,
         page_count, original_filename, file_size, rev, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
      [
        pdfRowId,
        docId,
        buffer,
        buffer,
        JSON.stringify(defaultAnnotations),
        pageCount,
        `${cleanTitle}.pdf`,
        buffer.length,
      ]
    );

    await pool.query(
      `INSERT INTO document_versions (
         id, document_id, format, version_number, version_tag, comment,
         created_by, creator_name, snapshot_meta, binary_data, created_at
       ) VALUES (?, ?, 'pdf', 0, '0', 'Initial blank PDF document', ?, ?, ?, ?, NOW())`,
      [
        ver0Id,
        docId,
        user.id,
        cleanAuthor,
        JSON.stringify({ annotations: defaultAnnotations, page_count: pageCount }),
        buffer,
      ]
    );

    const created = await fetchFormattedDocument(docId);
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to create blank PDF document', detail: err.message });
  }
});

// GET /api/v1/documents/:id/pdf - Load PDF metadata & interactive annotations state
multiFormatRouter.get('/documents/:id/pdf', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const docId = req.params.id;
    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const doc = docRows[0];
    const perm = await canViewDocument(req.user, doc);
    if (!perm.allowed) {
      return res.status(perm.status || 403).json({ error: perm.error });
    }
    const editPerm = await canEditDocument(req.user, doc);

    const [pdfRows] = await pool.query<any[]>(
      `SELECT id, document_id, annotations_json, page_count, original_filename, file_size, rev, created_at, updated_at,
              OCTET_LENGTH(original_pdf_data) as orig_len
       FROM pdf_documents WHERE document_id = ?`,
      [docId]
    );
    if (!pdfRows || pdfRows.length === 0) {
      return res.status(404).json({ error: 'PDF record not found for this document' });
    }
    const p = pdfRows[0];

    // Inspect original page count safely for normalization
    let parsedAnn: any = null;
    if (typeof p.annotations_json === 'string') {
      try {
        parsedAnn = JSON.parse(p.annotations_json);
      } catch {
        parsedAnn = null;
      }
    } else if (p.annotations_json && typeof p.annotations_json === 'object') {
      parsedAnn = p.annotations_json;
    }

    const [origBufRows] = await pool.query<any[]>(
      'SELECT original_pdf_data FROM pdf_documents WHERE document_id = ?',
      [docId]
    );
    let origPageCount = Number(p.page_count || 1);
    if (origBufRows?.[0]?.original_pdf_data) {
      try {
        const info = await inspectPdfBuffer(origBufRows[0].original_pdf_data);
        origPageCount = info.pageCount;
      } catch {
        // fallback to stored page_count
      }
    }

    const normalizedAnnotations = normalizePdfAnnotations(parsedAnn, origPageCount);
    const formattedDoc = await fetchFormattedDocument(docId);

    return res.json({
      document: formattedDoc,
      can_edit: editPerm.allowed,
      pdf: {
        id: p.id,
        document_id: p.document_id,
        annotations: normalizedAnnotations,
        original_page_count: origPageCount,
        page_count: normalizedAnnotations.pages.length,
        original_filename: p.original_filename || null,
        file_size: Number(p.file_size || 0),
        rev: Number(p.rev || 1),
        created_at: new Date(p.created_at).toISOString(),
        updated_at: new Date(p.updated_at).toISOString(),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load PDF document', detail: err.message });
  }
});

// GET /api/v1/documents/:id/pdf/raw - Stream working or original PDF binary
multiFormatRouter.get('/documents/:id/pdf/raw', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const docId = req.params.id;
    const source = req.query.source === 'original' ? 'original' : 'current';
    const asDownload = req.query.download === '1' || req.query.download === 'true';

    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const doc = docRows[0];
    const perm = await canViewDocument(req.user, doc);
    if (!perm.allowed) {
      return res.status(perm.status || 403).json({ error: perm.error });
    }

    const col = source === 'original' ? 'original_pdf_data' : 'current_pdf_data';
    const [pdfRows] = await pool.query<any[]>(
      `SELECT ${col} as pdf_buf FROM pdf_documents WHERE document_id = ?`,
      [docId]
    );
    if (!pdfRows || pdfRows.length === 0 || !pdfRows[0].pdf_buf) {
      return res.status(404).json({ error: 'PDF binary not found' });
    }

    const buffer: Buffer = Buffer.from(pdfRows[0].pdf_buf);
    const safeFile =
      (doc.title || 'document')
        .replace(/[^a-zA-Z0-9._ -]/g, '')
        .trim()
        .replace(/\s+/g, '_') || 'document';

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${asDownload ? 'attachment' : 'inline'}; filename="${safeFile}.pdf"`
    );
    res.setHeader('Content-Length', String(buffer.length));
    return res.send(buffer);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to stream PDF binary', detail: err.message });
  }
});

// PUT /api/v1/documents/:id/pdf - Save PDF annotations & page directives and bake into current_pdf_data
multiFormatRouter.put('/documents/:id/pdf', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const docId = req.params.id;
    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const doc = docRows[0];
    const perm = await canEditDocument(user, doc);
    if (!perm.allowed) {
      return res.status(perm.status || 403).json({ error: perm.error });
    }

    const [pdfRows] = await pool.query<any[]>(
      'SELECT id, original_pdf_data, annotations_json, rev FROM pdf_documents WHERE document_id = ?',
      [docId]
    );
    if (!pdfRows || pdfRows.length === 0) {
      return res.status(404).json({ error: 'PDF record not found' });
    }
    const currentPdf = pdfRows[0];
    const currentRev = Number(currentPdf.rev || 1);

    const { title, tags, annotations, expected_rev } = req.body || {};
    if (expected_rev !== undefined && expected_rev !== null && Number(expected_rev) !== currentRev) {
      return res.status(409).json({
        error: 'This PDF was updated by another collaborator. Please reload the latest version before saving.',
        current_rev: currentRev,
      });
    }

    const baked = await bakePdfWithAnnotations(Buffer.from(currentPdf.original_pdf_data), annotations);
    const nextRev = currentRev + 1;
    const nextTitle =
      title !== undefined && typeof title === 'string' && title.trim() ? title.trim() : doc.title;

    await pool.query(
      `UPDATE pdf_documents
       SET current_pdf_data = ?, annotations_json = ?, page_count = ?, file_size = ?, rev = ?, updated_at = NOW()
       WHERE document_id = ?`,
      [
        baked.buffer,
        JSON.stringify(baked.normalizedState),
        baked.pageCount,
        baked.buffer.length,
        nextRev,
        docId,
      ]
    );

    if (tags !== undefined) {
      const cleanTags = parseTagsInput(tags);
      await pool.query(
        `UPDATE documents SET title = ?, tags = ?, last_edited_by = ?, rev = ?, updated_at = NOW() WHERE id = ?`,
        [nextTitle, JSON.stringify(cleanTags), user.id, nextRev, docId]
      );
    } else {
      await pool.query(
        `UPDATE documents SET title = ?, last_edited_by = ?, rev = ?, updated_at = NOW() WHERE id = ?`,
        [nextTitle, user.id, nextRev, docId]
      );
    }

    const updatedDoc = await fetchFormattedDocument(docId);
    return res.json({
      document: updatedDoc,
      annotations: baked.normalizedState,
      page_count: baked.pageCount,
      file_size: baked.buffer.length,
      rev: nextRev,
      updated_at: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to save PDF edits', detail: err.message });
  }
});

// POST /api/v1/documents/:id/pdf/merge - Append pages from another PDF into this document
multiFormatRouter.post(
  '/documents/:id/pdf/merge',
  requireAuth,
  upload.single('file'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const docId = req.params.id;
      const user = req.user!;
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'Please upload a .pdf file to merge.' });
      }

      const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
      if (!docRows || docRows.length === 0) {
        return res.status(404).json({ error: 'Document not found' });
      }
      const doc = docRows[0];
      if (!(await canEditDocument(user, doc))) {
        return res.status(403).json({ error: 'You do not have permission to edit this PDF.' });
      }

      const [pdfRows] = await pool.query<any[]>(
        'SELECT original_pdf_data, annotations_json, rev FROM pdf_documents WHERE document_id = ?',
        [docId]
      );
      if (!pdfRows || pdfRows.length === 0) {
        return res.status(404).json({ error: 'PDF payload not found' });
      }
      const currentPdf = pdfRows[0];

      let mergedResult: { mergedBuffer: Buffer; originalPageCount: number; addedCount: number };
      try {
        mergedResult = await mergePdfBuffers(Buffer.from(currentPdf.original_pdf_data), file.buffer);
      } catch (err: any) {
        return res.status(400).json({ error: 'Invalid PDF file to merge.', detail: err.message });
      }

      const existingState =
        typeof currentPdf.annotations_json === 'string'
          ? JSON.parse(currentPdf.annotations_json)
          : currentPdf.annotations_json || {};
      const normalized = normalizePdfAnnotations(existingState, mergedResult.originalPageCount);

      for (let i = 0; i < mergedResult.addedCount; i++) {
        const origIdx = mergedResult.originalPageCount + i;
        normalized.pages.push({
          id: `orig-${origIdx}`,
          source: 'original',
          originalPageIndex: origIdx,
          rotation: 0,
        });
      }

      const baked = await bakePdfWithAnnotations(mergedResult.mergedBuffer, normalized);
      const nextRev = Number(currentPdf.rev || 1) + 1;

      await pool.query(
        `UPDATE pdf_documents
         SET original_pdf_data = ?, current_pdf_data = ?, annotations_json = ?, page_count = ?, file_size = ?, rev = ?, updated_at = NOW()
         WHERE document_id = ?`,
        [
          mergedResult.mergedBuffer,
          baked.buffer,
          JSON.stringify(baked.normalizedState),
          baked.pageCount,
          baked.buffer.length,
          nextRev,
          docId,
        ]
      );

      await pool.query(
        `UPDATE documents SET last_edited_by = ?, rev = ?, updated_at = NOW() WHERE id = ?`,
        [user.id, nextRev, docId]
      );

      return res.json({
        added_pages: mergedResult.addedCount,
        original_page_count: mergedResult.originalPageCount + mergedResult.addedCount,
        page_count: baked.pageCount,
        annotations: baked.normalizedState,
        rev: nextRev,
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to merge PDF', detail: err.message });
    }
  }
);

// GET /api/v1/documents/:id/pdf/extract?pages=1-3,5 - Extract selected pages as a new PDF download
multiFormatRouter.get(
  '/documents/:id/pdf/extract',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const docId = req.params.id;
      const user = req.user!;
      const rangeParam = String(req.query.pages || '').trim();

      const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
      if (!docRows || docRows.length === 0) {
        return res.status(404).json({ error: 'Document not found' });
      }
      const doc = docRows[0];
      if (!(await canViewDocument(user, doc))) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const [pdfRows] = await pool.query<any[]>(
        'SELECT current_pdf_data, page_count FROM pdf_documents WHERE document_id = ?',
        [docId]
      );
      if (!pdfRows || pdfRows.length === 0 || !pdfRows[0].current_pdf_data) {
        return res.status(404).json({ error: 'PDF binary not found' });
      }

      const totalPages = Number(pdfRows[0].page_count || 1);
      const indices = parsePageRangeString(rangeParam, totalPages);
      if (indices.length === 0) {
        return res.status(400).json({
          error: `Invalid page range "${rangeParam}". Example: 1-3, 5 (max page ${totalPages}).`,
        });
      }

      const extractedBuf = await extractPdfPages(Buffer.from(pdfRows[0].current_pdf_data), indices);
      const safeFile = (doc.title || 'document').replace(/[^a-zA-Z0-9._-]+/g, '_');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeFile}_pages_${rangeParam.replace(/[^0-9,-]/g, '')}.pdf"`
      );
      res.setHeader('Content-Length', extractedBuf.length);
      return res.send(extractedBuf);
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to extract PDF pages', detail: err.message });
    }
  }
);

// POST /api/v1/documents/:id/pdf/protect - Export a password-protected copy (requires qpdf in container)
multiFormatRouter.post(
  '/documents/:id/pdf/protect',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const docId = req.params.id;
    const user = req.user!;
    const password = String(req.body?.password || '');
    if (password.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters long.' });
    }

    let tmpDir: string | null = null;
    try {
      const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
      if (!docRows || docRows.length === 0) {
        return res.status(404).json({ error: 'Document not found' });
      }
      const doc = docRows[0];
      if (!(await canViewDocument(user, doc))) {
        return res.status(403).json({ error: 'Access denied' });
      }

      const [pdfRows] = await pool.query<any[]>(
        'SELECT current_pdf_data FROM pdf_documents WHERE document_id = ?',
        [docId]
      );
      if (!pdfRows || pdfRows.length === 0 || !pdfRows[0].current_pdf_data) {
        return res.status(404).json({ error: 'PDF binary not found' });
      }

      tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdf-protect-'));
      const inPath = path.join(tmpDir, 'in.pdf');
      const outPath = path.join(tmpDir, 'out.pdf');
      await fs.writeFile(inPath, Buffer.from(pdfRows[0].current_pdf_data));

      await new Promise<void>((resolve, reject) => {
        execFile(
          'qpdf',
          ['--encrypt', password, password, '256', '--', inPath, outPath],
          (err) => {
            if (err) reject(err);
            else resolve();
          }
        );
      });

      const protectedBuf = await fs.readFile(outPath);
      const safeFile = (doc.title || 'document').replace(/[^a-zA-Z0-9._-]+/g, '_');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFile}_protected.pdf"`);
      res.setHeader('Content-Length', protectedBuf.length);
      return res.send(protectedBuf);
    } catch (err: any) {
      if (err && (err.code === 'ENOENT' || /not found/i.test(String(err.message)))) {
        return res.status(501).json({
          error:
            'Password encryption requires qpdf installed in the backend container (apk add qpdf / apt-get install -y qpdf).',
        });
      }
      return res.status(500).json({ error: 'Failed to encrypt PDF', detail: err.message });
    } finally {
      if (tmpDir) {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }
);

// ==============================================================================
// 4. Freeform / Uploaded Markdown File Editing APIs (format = 'markdown_file')
// ==============================================================================

// POST /api/v1/documents/markdown-file - Create a new freeform Markdown document
multiFormatRouter.post('/documents/markdown-file', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const {
      title,
      organization_id,
      team_id,
      project_id,
      document_type,
      author,
      tags,
      content,
    } = req.body || {};

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Document title is required' });
    }

    const ws = await resolveTargetWorkspace(
      user,
      organization_id || team_id,
      project_id,
      document_type
    );
    if (!ws.ok) {
      return res.status(ws.status).json({ error: ws.error });
    }

    const cleanTitle = title.trim();
    const cleanAuthor =
      (author && typeof author === 'string' && author.trim()) || user.name || user.username;
    const cleanTags = parseTagsInput(tags);
    const initialMarkdown =
      content !== undefined && typeof content === 'string'
        ? content
        : `# ${cleanTitle}\n\n`;

    const docId = `doc-${crypto.randomBytes(4).toString('hex')}`;
    const ver0Id = `ver-${crypto.randomUUID()}`;

    await pool.query(
      `INSERT INTO documents (
         id, title, project_id, organization_id, template_id, template_title,
         document_type, format, is_submittable, status, author, created_by, last_edited_by,
         version_tag, current_version_id, rev, tags, elements_data, compiled_markdown, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'tpl-markdown-file', 'Markdown Document', ?, 'markdown_file', FALSE, 'draft', ?, ?, ?, '0', ?, 1, ?, '{}', ?, NOW(), NOW())`,
      [
        docId,
        cleanTitle,
        ws.projectId,
        ws.organizationId,
        ws.docType,
        cleanAuthor,
        user.id,
        user.id,
        ver0Id,
        JSON.stringify(cleanTags),
        initialMarkdown,
      ]
    );

    await pool.query(
      `INSERT INTO document_versions (
         id, document_id, format, version_number, version_tag, comment,
         created_by, creator_name, snapshot_meta, binary_data, created_at
       ) VALUES (?, ?, 'markdown_file', 0, '0', 'Initial Markdown document', ?, ?, ?, NULL, NOW())`,
      [
        ver0Id,
        docId,
        user.id,
        cleanAuthor,
        JSON.stringify({ compiled_markdown: initialMarkdown }),
      ]
    );

    const created = await fetchFormattedDocument(docId);
    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to create Markdown document', detail: err.message });
  }
});

multiFormatRouter.get('/documents/:id/markdown-file', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const docId = req.params.id;
    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const doc = docRows[0];
    const perm = await canViewDocument(req.user, doc);
    if (!perm.allowed) {
      return res.status(perm.status || 403).json({ error: perm.error });
    }
    const editPerm = await canEditDocument(req.user, doc);
    const formatted = await fetchFormattedDocument(docId);
    return res.json({
      document: formatted,
      can_edit: editPerm.allowed,
      content: doc.compiled_markdown || '',
      rev: Number(doc.rev || 1),
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load Markdown file', detail: err.message });
  }
});

multiFormatRouter.put('/documents/:id/markdown-file', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const docId = req.params.id;
    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const doc = docRows[0];
    const perm = await canEditDocument(user, doc);
    if (!perm.allowed) {
      return res.status(perm.status || 403).json({ error: perm.error });
    }

    const currentRev = Number(doc.rev || 1);
    const { title, tags, content, compiled_markdown, expected_rev } = req.body || {};

    if (expected_rev !== undefined && expected_rev !== null && Number(expected_rev) !== currentRev) {
      return res.status(409).json({
        error: 'This Markdown document was updated by another collaborator. Please reload before saving.',
        current_rev: currentRev,
      });
    }

    const nextTitle =
      title !== undefined && typeof title === 'string' && title.trim() ? title.trim() : doc.title;
    const nextContent =
      content !== undefined
        ? String(content)
        : compiled_markdown !== undefined
        ? String(compiled_markdown)
        : doc.compiled_markdown || '';
    const nextRev = currentRev + 1;

    if (tags !== undefined) {
      const cleanTags = parseTagsInput(tags);
      await pool.query(
        `UPDATE documents
         SET title = ?, tags = ?, compiled_markdown = ?, last_edited_by = ?, rev = ?, updated_at = NOW()
         WHERE id = ?`,
        [nextTitle, JSON.stringify(cleanTags), nextContent, user.id, nextRev, docId]
      );
    } else {
      await pool.query(
        `UPDATE documents
         SET title = ?, compiled_markdown = ?, last_edited_by = ?, rev = ?, updated_at = NOW()
         WHERE id = ?`,
        [nextTitle, nextContent, user.id, nextRev, docId]
      );
    }

    const updated = await fetchFormattedDocument(docId);
    return res.json({
      document: updated,
      rev: nextRev,
      updated_at: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to save Markdown file', detail: err.message });
  }
});

// ==============================================================================
// 5. Personal -> Shared Workspace Promotion (Move or Copy Across Workspaces)
// ==============================================================================

multiFormatRouter.post('/documents/:id/workspace', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const sourceDocId = req.params.id;
    const {
      mode = 'move',
      target_organization_id,
      target_team_id,
      target_project_id,
      document_type,
      title,
    } = req.body || {};

    if (mode !== 'move' && mode !== 'copy') {
      return res.status(400).json({ error: "Invalid mode. Must be 'move' or 'copy'." });
    }

    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [sourceDocId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const sourceDoc = docRows[0];

    // Check source access
    if (mode === 'move') {
      const srcOrgId = sourceDoc.organization_id || sourceDoc.team_id || null;
      const isCreator = !sourceDoc.created_by || sourceDoc.created_by === user.id;
      const isSrcMgr = srcOrgId ? await isOrganizationManager(user.id, srcOrgId) : false;
      if (!isCreator && !isSrcMgr) {
        return res.status(403).json({
          error: 'Only the document creator can move this document to another workspace.',
        });
      }
      if (sourceDoc.is_submittable) {
        const [copyCountRows] = await pool.query<any[]>(
          'SELECT COUNT(*) as cnt FROM documents WHERE copied_from_id = ?',
          [sourceDocId]
        );
        if (Number(copyCountRows?.[0]?.cnt || 0) > 0) {
          return res.status(400).json({
            error: 'Cannot move a submittable document after participant copies have been created. Use copy mode instead.',
          });
        }
      }
    } else {
      const viewCheck = await canViewDocument(user, sourceDoc);
      if (!viewCheck.allowed) {
        return res.status(viewCheck.status || 403).json({ error: viewCheck.error });
      }
    }

    const rawTargetOrg = target_organization_id || target_team_id;
    if (!rawTargetOrg && !target_project_id) {
      return res.status(400).json({ error: 'Target workspace (target_organization_id or target_project_id) is required.' });
    }

    const ws = await resolveTargetWorkspace(user, rawTargetOrg, target_project_id, document_type);
    if (!ws.ok) {
      return res.status(ws.status).json({ error: ws.error });
    }

    const targetTitle =
      title && typeof title === 'string' && title.trim() ? title.trim() : sourceDoc.title;

    // --------------------------------------------------------------------------
    // Mode 1: MOVE (in-place reassignment of workspace, project, and collaboration mode)
    // --------------------------------------------------------------------------
    if (mode === 'move') {
      await pool.query(
        `UPDATE documents
         SET title = ?, organization_id = ?, project_id = ?, document_type = ?, last_edited_by = ?, updated_at = NOW()
         WHERE id = ?`,
        [targetTitle, ws.organizationId, ws.projectId, ws.docType, user.id, sourceDocId]
      );

      if (sourceDoc.format === 'latex' && targetTitle !== sourceDoc.title) {
        await pool.query(
          'UPDATE latex_projects SET name = ?, updated_at = NOW() WHERE document_id = ?',
          [targetTitle, sourceDocId]
        );
      }

      const moved = await fetchFormattedDocument(sourceDocId);
      return res.json({
        mode: 'move',
        document: moved,
      });
    }

    // --------------------------------------------------------------------------
    // Mode 2: COPY (deep-clone document & underlying format storage into target workspace)
    // --------------------------------------------------------------------------
    const newDocId = `doc-${crypto.randomBytes(4).toString('hex')}`;
    const cleanAuthor = user.name || user.username || sourceDoc.author || 'Author';
    const tagsJson =
      typeof sourceDoc.tags === 'string'
        ? sourceDoc.tags
        : JSON.stringify(Array.isArray(sourceDoc.tags) ? sourceDoc.tags : []);
    const elementsJson =
      typeof sourceDoc.elements_data === 'string'
        ? sourceDoc.elements_data
        : JSON.stringify(sourceDoc.elements_data || {});
    const docFormat: DocumentFormat = (sourceDoc.format || 'markdown') as DocumentFormat;
    const newVer0Id = `ver-${crypto.randomUUID()}`;

    await pool.query(
      `INSERT INTO documents (
         id, title, project_id, organization_id, template_id, template_title,
         document_type, format, is_submittable, status, author, created_by, last_edited_by,
         version_tag, current_version_id, rev, tags, elements_data, compiled_markdown, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, FALSE, 'draft', ?, ?, ?, ?, ?, 1, ?, ?, ?, NOW(), NOW())`,
      [
        newDocId,
        targetTitle,
        ws.projectId,
        ws.organizationId,
        sourceDoc.template_id,
        sourceDoc.template_title,
        ws.docType,
        docFormat,
        cleanAuthor,
        user.id,
        user.id,
        docFormat === 'markdown' ? null : '0',
        docFormat === 'markdown' ? null : newVer0Id,
        tagsJson,
        elementsJson,
        sourceDoc.compiled_markdown || '',
      ]
    );

    if (docFormat === 'docx') {
      const [wRows] = await pool.query<any[]>('SELECT * FROM word_documents WHERE document_id = ?', [sourceDocId]);
      if (wRows && wRows.length > 0) {
        const sw = wRows[0];
        const newWordId = `word-${crypto.randomUUID()}`;
        const jsonStr =
          sw.content_json === null || sw.content_json === undefined
            ? null
            : typeof sw.content_json === 'string'
            ? sw.content_json
            : JSON.stringify(sw.content_json);
        const setupStr =
          sw.page_setup === null || sw.page_setup === undefined
            ? JSON.stringify(DEFAULT_WORD_PAGE_SETUP)
            : typeof sw.page_setup === 'string'
            ? sw.page_setup
            : JSON.stringify(sw.page_setup);

        await pool.query(
          `INSERT INTO word_documents (
             id, document_id, content_html, content_json, docx_data, page_setup,
             original_filename, file_size, rev, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
          [
            newWordId,
            newDocId,
            sw.content_html || '<p></p>',
            jsonStr,
            sw.docx_data,
            setupStr,
            sw.original_filename,
            Number(sw.file_size || 0),
          ]
        );

        await pool.query(
          `INSERT INTO document_versions (
             id, document_id, format, version_number, version_tag, comment,
             created_by, creator_name, snapshot_meta, binary_data, created_at
           ) VALUES (?, ?, 'docx', 0, '0', 'Copied to workspace', ?, ?, ?, ?, NOW())`,
          [
            newVer0Id,
            newDocId,
            user.id,
            cleanAuthor,
            JSON.stringify({ content_html: sw.content_html, page_setup: setupStr }),
            sw.docx_data,
          ]
        );
      }
    } else if (docFormat === 'pdf') {
      const [pRows] = await pool.query<any[]>('SELECT * FROM pdf_documents WHERE document_id = ?', [sourceDocId]);
      if (pRows && pRows.length > 0) {
        const sp = pRows[0];
        const newPdfId = `pdf-${crypto.randomUUID()}`;
        const annStr =
          typeof sp.annotations_json === 'string'
            ? sp.annotations_json
            : JSON.stringify(sp.annotations_json || { pages: [], items: [] });

        await pool.query(
          `INSERT INTO pdf_documents (
             id, document_id, original_pdf_data, current_pdf_data, annotations_json,
             page_count, original_filename, file_size, rev, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
          [
            newPdfId,
            newDocId,
            sp.original_pdf_data,
            sp.current_pdf_data,
            annStr,
            Number(sp.page_count || 1),
            sp.original_filename,
            Number(sp.file_size || 0),
          ]
        );

        await pool.query(
          `INSERT INTO document_versions (
             id, document_id, format, version_number, version_tag, comment,
             created_by, creator_name, snapshot_meta, binary_data, created_at
           ) VALUES (?, ?, 'pdf', 0, '0', 'Copied to workspace', ?, ?, ?, ?, NOW())`,
          [
            newVer0Id,
            newDocId,
            user.id,
            cleanAuthor,
            annStr,
            sp.current_pdf_data,
          ]
        );
      }
    } else if (docFormat === 'markdown_file') {
      await pool.query(
        `INSERT INTO document_versions (
           id, document_id, format, version_number, version_tag, comment,
           created_by, creator_name, snapshot_meta, binary_data, created_at
         ) VALUES (?, ?, 'markdown_file', 0, '0', 'Copied to workspace', ?, ?, ?, NULL, NOW())`,
        [
          newVer0Id,
          newDocId,
          user.id,
          cleanAuthor,
          JSON.stringify({ compiled_markdown: sourceDoc.compiled_markdown || '' }),
        ]
      );
    } else if (docFormat === 'latex') {
      const [lpRows] = await pool.query<any[]>('SELECT * FROM latex_projects WHERE document_id = ?', [sourceDocId]);
      if (lpRows && lpRows.length > 0) {
        const srcProj = lpRows[0];
        const newLatexProjId = `proj-${crypto.randomUUID()}`;
        const [srcFolders] = await pool.query<any[]>('SELECT * FROM latex_folders WHERE project_id = ?', [srcProj.id]);
        const [srcDocs] = await pool.query<any[]>('SELECT * FROM latex_docs WHERE project_id = ?', [srcProj.id]);
        const [srcFiles] = await pool.query<any[]>('SELECT * FROM latex_files WHERE project_id = ?', [srcProj.id]);

        const folderIdMap = new Map<string, string>();
        for (const f of srcFolders || []) {
          folderIdMap.set(f.id, `fld-${crypto.randomUUID()}`);
        }
        const docIdMap = new Map<string, string>();
        for (const d of srcDocs || []) {
          docIdMap.set(d.id, `doc-${crypto.randomUUID()}`);
        }

        const newRootDocId = srcProj.root_doc_id ? docIdMap.get(srcProj.root_doc_id) || null : null;

        await pool.query(
          `INSERT INTO latex_projects (
             id, document_id, name, description, compiler, root_doc_id, version_tag, current_version_id, active, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, '0', ?, TRUE, NOW(), NOW())`,
          [
            newLatexProjId,
            newDocId,
            targetTitle,
            srcProj.description || '',
            srcProj.compiler || 'pdflatex',
            newRootDocId,
            newVer0Id,
          ]
        );

        const clonedFoldersSnap: any[] = [];
        for (const f of srcFolders || []) {
          const newFId = folderIdMap.get(f.id)!;
          const newParentId = f.parent_folder_id ? folderIdMap.get(f.parent_folder_id) || null : null;
          await pool.query(
            `INSERT INTO latex_folders (id, project_id, parent_folder_id, name, path, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
            [newFId, newLatexProjId, newParentId, f.name, f.path]
          );
          clonedFoldersSnap.push({ id: newFId, parent_folder_id: newParentId, name: f.name, path: f.path });
        }

        const clonedDocsSnap: any[] = [];
        for (const d of srcDocs || []) {
          const newDId = docIdMap.get(d.id)!;
          const newFldId = d.folder_id ? folderIdMap.get(d.folder_id) || null : null;
          await pool.query(
            `INSERT INTO latex_docs (id, project_id, folder_id, name, path, content, rev, version, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, 1, NOW(), NOW())`,
            [newDId, newLatexProjId, newFldId, d.name, d.path, d.content || '']
          );
          clonedDocsSnap.push({
            id: newDId,
            folder_id: newFldId,
            name: d.name,
            path: d.path,
            content: d.content || '',
            rev: 0,
            version: 1,
            is_main: newDId === newRootDocId,
          });
        }

        const clonedFilesSnap: any[] = [];
        for (const fl of srcFiles || []) {
          const newFlId = `file-${crypto.randomUUID()}`;
          const newFldId = fl.folder_id ? folderIdMap.get(fl.folder_id) || null : null;
          await pool.query(
            `INSERT INTO latex_files (id, project_id, folder_id, name, path, size, mime_type, data, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [newFlId, newLatexProjId, newFldId, fl.name, fl.path, Number(fl.size || 0), fl.mime_type, fl.data]
          );
          clonedFilesSnap.push({
            id: newFlId,
            folder_id: newFldId,
            name: fl.name,
            path: fl.path,
            size: Number(fl.size || 0),
            mime_type: fl.mime_type,
            data_base64: fl.data ? Buffer.from(fl.data).toString('base64') : null,
          });
        }

        await pool.query(
          `INSERT INTO latex_doc_snapshots (id, project_id, user_id, user_name, label, version, comment, snapshot_data, created_at)
           VALUES (?, ?, ?, ?, '0', 0, 'Copied to workspace', ?, NOW())`,
          [
            newVer0Id,
            newLatexProjId,
            user.id,
            cleanAuthor,
            JSON.stringify({
              compiler: srcProj.compiler || 'pdflatex',
              root_doc_id: newRootDocId,
              folders: clonedFoldersSnap,
              docs: clonedDocsSnap,
              files: clonedFilesSnap,
            }),
          ]
        );
      }
    }

    const copiedDoc = await fetchFormattedDocument(newDocId);
    return res.status(201).json({
      mode: 'copy',
      document: copiedDoc,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to move or copy document to workspace', detail: err.message });
  }
});

// ==============================================================================
// 6. Named Version Checkpoints & Restore for docx, pdf, and markdown_file
// ==============================================================================

multiFormatRouter.get('/documents/:id/versions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const docId = req.params.id;
    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const doc = docRows[0];
    const perm = await canViewDocument(req.user, doc);
    if (!perm.allowed) {
      return res.status(perm.status || 403).json({ error: perm.error });
    }

    const [verRows] = await pool.query<any[]>(
      `SELECT id, document_id, format, version_number, version_tag, comment, created_by, creator_name, created_at
       FROM document_versions
       WHERE document_id = ?
       ORDER BY version_number DESC, created_at DESC`,
      [docId]
    );

    const versions: DocumentVersionSnapshot[] = (verRows || []).map((v) => ({
      id: v.id,
      document_id: v.document_id,
      format: v.format,
      version_number: Number(v.version_number || 0),
      version_tag: v.version_tag,
      comment: v.comment || null,
      created_by: v.created_by || null,
      creator_name: v.creator_name || null,
      created_at: new Date(v.created_at).toISOString(),
    }));

    return res.json({
      document_id: docId,
      current_version_tag: doc.version_tag || '0',
      current_version_id: doc.current_version_id || null,
      versions,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to list document versions', detail: err.message });
  }
});

multiFormatRouter.post('/documents/:id/versions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const docId = req.params.id;
    const { version_tag, comment } = req.body || {};

    if (!version_tag || typeof version_tag !== 'string' || !version_tag.trim()) {
      return res.status(400).json({ error: 'Version tag is required (e.g., 1.0)' });
    }

    const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
    if (!docRows || docRows.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const doc = docRows[0];
    const perm = await canEditDocument(user, doc);
    if (!perm.allowed) {
      return res.status(perm.status || 403).json({ error: perm.error });
    }

    const fmt = doc.format as 'docx' | 'pdf' | 'markdown_file';
    if (!['docx', 'pdf', 'markdown_file'].includes(fmt)) {
      return res.status(400).json({ error: 'Use format-specific versioning for this document type' });
    }

    const [maxRows] = await pool.query<any[]>(
      'SELECT COALESCE(MAX(version_number), 0) as max_num FROM document_versions WHERE document_id = ?',
      [docId]
    );
    const nextNum = Number(maxRows?.[0]?.max_num || 0) + 1;
    const verId = `ver-${crypto.randomUUID()}`;
    const cleanTag = version_tag.trim();
    const creatorName = user.name || user.username;

    let metaJson = '{}';
    let binData: Buffer | null = null;

    if (fmt === 'docx') {
      const [wRows] = await pool.query<any[]>('SELECT * FROM word_documents WHERE document_id = ?', [docId]);
      if (wRows && wRows.length > 0) {
        const w = wRows[0];
        metaJson = JSON.stringify({
          content_html: w.content_html,
          content_json: typeof w.content_json === 'string' ? JSON.parse(w.content_json) : w.content_json,
          page_setup: typeof w.page_setup === 'string' ? JSON.parse(w.page_setup) : w.page_setup,
        });
        binData = w.docx_data;
      }
    } else if (fmt === 'pdf') {
      const [pRows] = await pool.query<any[]>('SELECT * FROM pdf_documents WHERE document_id = ?', [docId]);
      if (pRows && pRows.length > 0) {
        const p = pRows[0];
        metaJson = JSON.stringify({
          annotations:
            typeof p.annotations_json === 'string' ? JSON.parse(p.annotations_json) : p.annotations_json,
          page_count: p.page_count,
        });
        binData = p.current_pdf_data;
      }
    } else {
      metaJson = JSON.stringify({ compiled_markdown: doc.compiled_markdown || '' });
    }

    await pool.query(
      `INSERT INTO document_versions (
         id, document_id, format, version_number, version_tag, comment,
         created_by, creator_name, snapshot_meta, binary_data, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [verId, docId, fmt, nextNum, cleanTag, comment || null, user.id, creatorName, metaJson, binData]
    );

    await pool.query(
      'UPDATE documents SET version_tag = ?, current_version_id = ?, updated_at = NOW() WHERE id = ?',
      [cleanTag, verId, docId]
    );

    return res.status(201).json({
      id: verId,
      document_id: docId,
      format: fmt,
      version_number: nextNum,
      version_tag: cleanTag,
      comment: comment || null,
      created_by: user.id,
      creator_name: creatorName,
      created_at: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to commit document version', detail: err.message });
  }
});

multiFormatRouter.post(
  '/documents/:id/versions/:versionId/restore',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { id: docId, versionId } = req.params;

      const [docRows] = await pool.query<any[]>('SELECT * FROM documents WHERE id = ?', [docId]);
      if (!docRows || docRows.length === 0) {
        return res.status(404).json({ error: 'Document not found' });
      }
      const doc = docRows[0];
      const perm = await canEditDocument(user, doc);
      if (!perm.allowed) {
        return res.status(perm.status || 403).json({ error: perm.error });
      }

      const [verRows] = await pool.query<any[]>(
        'SELECT * FROM document_versions WHERE id = ? AND document_id = ?',
        [versionId, docId]
      );
      if (!verRows || verRows.length === 0) {
        return res.status(404).json({ error: 'Version snapshot not found' });
      }
      const snap = verRows[0];
      let meta: any = {};
      try {
        meta = typeof snap.snapshot_meta === 'string' ? JSON.parse(snap.snapshot_meta) : snap.snapshot_meta || {};
      } catch {
        meta = {};
      }

      const nextRev = Number(doc.rev || 1) + 1;

      if (doc.format === 'docx') {
        await pool.query(
          `UPDATE word_documents
           SET content_html = ?, content_json = ?, docx_data = COALESCE(?, docx_data), page_setup = ?, rev = rev + 1, updated_at = NOW()
           WHERE document_id = ?`,
          [
            meta.content_html || '<p></p>',
            meta.content_json ? JSON.stringify(meta.content_json) : null,
            snap.binary_data || null,
            JSON.stringify(normalizePageSetup(meta.page_setup)),
            docId,
          ]
        );
      } else if (doc.format === 'pdf') {
        const annotations = meta.annotations || meta;
        await pool.query(
          `UPDATE pdf_documents
           SET current_pdf_data = COALESCE(?, current_pdf_data), annotations_json = ?, page_count = ?, rev = rev + 1, updated_at = NOW()
           WHERE document_id = ?`,
          [
            snap.binary_data || null,
            JSON.stringify(annotations),
            Number(meta.page_count || annotations?.pages?.length || 1),
            docId,
          ]
        );
      } else if (doc.format === 'markdown_file') {
        await pool.query(
          `UPDATE documents SET compiled_markdown = ? WHERE id = ?`,
          [meta.compiled_markdown || '', docId]
        );
      }

      await pool.query(
        `UPDATE documents
         SET version_tag = ?, current_version_id = ?, last_edited_by = ?, rev = ?, updated_at = NOW()
         WHERE id = ?`,
        [snap.version_tag, snap.id, user.id, nextRev, docId]
      );

      const updated = await fetchFormattedDocument(docId);
      return res.json({
        success: true,
        version_tag: snap.version_tag,
        current_version_id: snap.id,
        document: updated,
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to restore document version', detail: err.message });
    }
  }
);
