# ADR-0015: MS Word Editing, Multi-Format Document Uploads, and Personal-to-Shared Workspace Promotion

- **Status**: Accepted
- **Date**: 2026-12-13
- **Deciders**: Platform Architecture Team, Antigravity AI Assistant

---

## Context
DocForge provides structured template-driven Markdown authoring (`format = 'markdown'`) and an Overleaf-style multi-file LaTeX IDE (`format = 'latex'`). Teams and individual users need to:
1. Author and edit Microsoft Word (`.docx`) documents natively inside the web portal with rich paginated WYSIWYG formatting and round-trip `.docx` binary compatibility.
2. Upload external **PDF** (`.pdf`), **MS Word** (`.docx`), **LaTeX** (`.tex` or multi-file `.zip`), and **Markdown** (`.md`) documents directly into their private Personal Workspace (`{username}_workspace`).
3. Edit all uploaded formats directly inside DocForge without modifying or disrupting existing structured Markdown templates (`templates`), LaTeX templates (`latex_templates`), or existing template-driven Markdown documents.
4. Promote (move or copy) uploaded or personal documents into Shared Workspaces (organizations and collaborative projects) for multi-user editing with revision safety.

---

## Decision

### 1. Non-Disruptive Multi-Format Extension (`documents.format`)
We extended `documents.format` from `ENUM('markdown', 'latex')` to `ENUM('markdown', 'latex', 'docx', 'pdf', 'markdown_file')`:
- **`markdown`** *(Unchanged)*: Structured element-driven Markdown documents bound to `templates`, edited in `DocumentEditor.tsx`, and compiled via `compiler.ts`.
- **`latex`** *(Extended with Upload)*: Multi-file LaTeX projects edited in `LatexDocumentEditor.tsx`. Uploading a `.tex` file or `.zip` bundle populates `latex_projects`, `latex_folders`, `latex_docs`, and `latex_files`.
- **`docx`** *(New)*: Native MS Word documents (created blank or uploaded from `.docx`), backed by `word_documents` (`content_html`, `content_json`, `docx_data LONGBLOB`, `page_setup`, `rev`) and edited in `WordDocumentEditor.tsx`.
- **`pdf`** *(New)*: Uploaded PDF documents backed by `pdf_documents` (`original_pdf_data LONGBLOB`, `current_pdf_data LONGBLOB`, `annotations_json`, `page_count`, `rev`) and edited in `PdfDocumentEditor.tsx`.
- **`markdown_file`** *(New)*: Uploaded freeform `.md` files stored in `documents.compiled_markdown` and edited in `MarkdownFileEditor.tsx` (split-pane raw editor + live GFM preview) without touching `DocumentEditor.tsx`.

### 2. In-App MS Word & PDF Editing Pipelines
- **MS Word (`mammoth` + TipTap ProseMirror + `docx`)**:
  - `.docx` uploads are converted via `mammoth` into semantic HTML/JSON while preserving inline images and archiving the original `.docx` as version `v0`.
  - `WordDocumentEditor.tsx` provides a paginated Word-style Ribbon editor (`@tiptap/react`) supporting headings, font families/sizes, colors/highlights, alignment, lists, checklists, tables, images, and page breaks.
  - On every save, backend `wordService.ts` compiles the document into a valid OOXML `.docx` buffer using `docx`, keeping `word_documents.docx_data` ready for instant download.
- **PDF Studio (`pdfjs-dist` + `pdf-lib`)**:
  - `PdfDocumentEditor.tsx` renders pages with `pdfjs-dist` and layers interactive, movable annotations (text boxes, highlights, freehand pen strokes, shapes, sticky notes) and page operations (rotate, reorder, delete).
  - Backend `pdfService.ts` preserves `original_pdf_data` and uses `pdf-lib` on save to bake page operations and vector/text overlays into `current_pdf_data`.

### 3. Personal-to-Shared Workspace Promotion & Optimistic Concurrency
- Uploads default to the user's private `{username}_workspace` (`document_type = 'personal'`).
- Added `POST /api/v1/documents/:id/workspace` supporting `mode: 'move'` (transfers the live document and history into a target organization/project) and `mode: 'copy'` (deep-clones the document and format payload into the shared workspace while preserving the personal original).
- Centralized RBAC (`canViewDocument`, `canEditDocument`) and optimistic concurrency (`rev` / `expected_rev` returning `409 Conflict` on stale writes) protect shared workspace editing across all formats.
- Added `document_versions` table for named version checkpoints across `docx`, `pdf`, and `markdown_file` documents.

---

## Consequences

### Positive
- Zero regression risk to existing Markdown templates, LaTeX templates, element compilation, or deliverable submission workflows.
- Complete self-contained Docker execution within the existing 3-container topology (`frontend`, `backend`, `mysql`) without heavyweight external document server containers.
- Seamless lifecycle from private personal upload/drafting in `{username}_workspace` to team collaboration in shared organization workspaces.

### Negative / Trade-offs
- Storing binary `.docx` and `.pdf` buffers in MySQL `LONGBLOB` increases database volume growth; mitigated by setting `client_max_body_size 50M` in Nginx and `--max-allowed-packet=67108864` in MySQL.
- Complex Word macros or proprietary SmartArt from desktop Word are simplified into standard OOXML paragraphs, tables, styles, and images during `mammoth` -> TipTap -> `docx` round-tripping, while the original uploaded binary remains preserved in version snapshot `v0`.
