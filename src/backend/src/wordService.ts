import mammoth from 'mammoth';
import {
  AlignmentType,
  BorderStyle,
  Document as DocxDocument,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from 'docx';
import { WordPageSetup } from './models';

export const DEFAULT_WORD_PAGE_SETUP: WordPageSetup = {
  pageSize: 'letter',
  orientation: 'portrait',
  margins: 'normal',
};

export function normalizePageSetup(raw: any): WordPageSetup {
  return {
    pageSize: raw?.pageSize === 'a4' ? 'a4' : 'letter',
    orientation: raw?.orientation === 'landscape' ? 'landscape' : 'portrait',
    margins: raw?.margins === 'narrow' || raw?.margins === 'wide' ? raw.margins : 'normal',
  };
}

export function createStarterWordHtml(
  title: string,
  preset: 'blank' | 'memo' | 'report' = 'blank',
  author = 'Author'
): string {
  const safeTitle = escapeHtml(title || 'Untitled Word Document');
  const safeAuthor = escapeHtml(author || 'Author');
  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  if (preset === 'memo') {
    return [
      `<h1>${safeTitle}</h1>`,
      `<table><tbody>`,
      `<tr><th>TO:</th><td>Project Stakeholders</td></tr>`,
      `<tr><th>FROM:</th><td>${safeAuthor}</td></tr>`,
      `<tr><th>DATE:</th><td>${dateStr}</td></tr>`,
      `<tr><th>SUBJECT:</th><td>${safeTitle}</td></tr>`,
      `</tbody></table>`,
      `<hr />`,
      `<h2>1. Executive Summary</h2>`,
      `<p>Provide a concise overview of the key points and recommended actions.</p>`,
      `<h2>2. Background &amp; Context</h2>`,
      `<p>Summarize relevant background details, objectives, and supporting evidence.</p>`,
      `<h2>3. Next Steps</h2>`,
      `<ul><li><p>Review proposed timeline and resource allocation.</p></li><li><p>Confirm sign-off across engineering and product leads.</p></li></ul>`,
    ].join('');
  }

  if (preset === 'report') {
    return [
      `<h1 style="text-align: center">${safeTitle}</h1>`,
      `<p style="text-align: center"><strong>Prepared by:</strong> ${safeAuthor} &bull; ${dateStr}</p>`,
      `<hr />`,
      `<h2>1. Introduction</h2>`,
      `<p>This report outlines the objectives, methodology, findings, and recommendations.</p>`,
      `<h2>2. Key Findings</h2>`,
      `<table><tbody>`,
      `<tr><th>Area</th><th>Observation</th><th>Impact</th></tr>`,
      `<tr><td>Architecture</td><td>Modular multi-service design</td><td>High maintainability</td></tr>`,
      `<tr><td>Collaboration</td><td>Personal &amp; Shared workspaces</td><td>Fast team iteration</td></tr>`,
      `</tbody></table>`,
      `<h2>3. Recommendations</h2>`,
      `<ol><li><p>Finalize technical review with the team.</p></li><li><p>Publish final deliverable to the shared project workspace.</p></li></ol>`,
    ].join('');
  }

  return `<h1>${safeTitle}</h1><p>Start typing your document here...</p>`;
}

export async function parseDocxToHtml(buffer: Buffer): Promise<{ html: string; messages: string[] }> {
  const result = await mammoth.convertToHtml(
    { buffer },
    {
      styleMap: [
        "p[style-name='Title'] => h1:fresh",
        "p[style-name='Subtitle'] => h2:fresh",
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
        "p[style-name='Heading 4'] => h4:fresh",
        "p[style-name='Quote'] => blockquote > p:fresh",
      ],
      convertImage: mammoth.images.imgElement((image: any) => {
        return image.read('base64').then((imageBuffer: string) => {
          const mime = image.contentType || 'image/png';
          return {
            src: `data:${mime};base64,${imageBuffer}`,
          };
        });
      }),
    }
  );

  const cleanedHtml = (result.value || '').trim() || '<p></p>';
  const messages = (result.messages || []).map((m: any) => String(m.message || ''));
  return { html: cleanedHtml, messages };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&bull;/gi, '•')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function normalizeHexColor(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (/^[0-9a-fA-F]{6}$/.test(hex)) return hex.toUpperCase();
    if (/^[0-9a-fA-F]{3}$/.test(hex)) {
      return hex
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase();
    }
  }
  const rgbMatch = trimmed.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i);
  if (rgbMatch) {
    const r = Math.min(255, Math.max(0, parseInt(rgbMatch[1], 10)));
    const g = Math.min(255, Math.max(0, parseInt(rgbMatch[2], 10)));
    const b = Math.min(255, Math.max(0, parseInt(rgbMatch[3], 10)));
    return [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  return undefined;
}

function parseFontSizeHalfPoints(raw?: string | number | null): number | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === 'number' && !isNaN(raw)) return Math.round(raw * 2);
  const str = String(raw).trim().toLowerCase();
  const ptMatch = str.match(/^([\d.]+)\s*pt$/);
  if (ptMatch) return Math.round(parseFloat(ptMatch[1]) * 2);
  const pxMatch = str.match(/^([\d.]+)\s*px$/);
  if (pxMatch) return Math.round(parseFloat(pxMatch[1]) * 0.75 * 2);
  const num = parseFloat(str);
  if (!isNaN(num) && num > 0) return Math.round(num * 2);
  return undefined;
}

function mapAlignment(align?: string | null): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
  switch (align) {
    case 'center':
      return AlignmentType.CENTER;
    case 'right':
      return AlignmentType.RIGHT;
    case 'justify':
      return AlignmentType.JUSTIFIED;
    case 'left':
      return AlignmentType.LEFT;
    default:
      return undefined;
  }
}

function decodeDataUrlImage(src?: string): { buffer: Buffer; type: 'png' | 'jpg' | 'gif' | 'bmp' } | null {
  if (!src || !src.startsWith('data:image/')) return null;
  const match = src.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return null;
  const subtype = match[1].toLowerCase();
  const base64 = match[2];
  let type: 'png' | 'jpg' | 'gif' | 'bmp' = 'png';
  if (subtype.includes('jpeg') || subtype.includes('jpg')) type = 'jpg';
  else if (subtype.includes('gif')) type = 'gif';
  else if (subtype.includes('bmp')) type = 'bmp';
  try {
    return { buffer: Buffer.from(base64, 'base64'), type };
  } catch {
    return null;
  }
}

function serializeInlineNodes(nodes: any[] | undefined): Array<TextRun | ImageRun | ExternalHyperlink> {
  if (!Array.isArray(nodes) || nodes.length === 0) return [];
  const runs: Array<TextRun | ImageRun | ExternalHyperlink> = [];

  for (const node of nodes) {
    if (!node) continue;
    if (node.type === 'hardBreak') {
      runs.push(new TextRun({ text: '', break: 1 }));
      continue;
    }

    if (node.type === 'image') {
      const img = decodeDataUrlImage(node.attrs?.src);
      if (img) {
        const width = Number(node.attrs?.width) > 0 ? Math.min(560, Number(node.attrs.width)) : 420;
        const height = Number(node.attrs?.height) > 0 ? Math.min(560, Number(node.attrs.height)) : 280;
        runs.push(
          new ImageRun({
            data: img.buffer,
            transformation: { width, height },
            type: img.type,
          } as any)
        );
      }
      continue;
    }

    if (node.type === 'text' && typeof node.text === 'string') {
      const marks: any[] = Array.isArray(node.marks) ? node.marks : [];
      let bold = false;
      let italics = false;
      let underline = false;
      let strike = false;
      let subScript = false;
      let superScript = false;
      let isCode = false;
      let color: string | undefined;
      let highlightFill: string | undefined;
      let fontFamily: string | undefined;
      let fontSizeHalfPts: number | undefined;
      let linkHref: string | undefined;

      for (const mark of marks) {
        switch (mark.type) {
          case 'bold':
            bold = true;
            break;
          case 'italic':
            italics = true;
            break;
          case 'underline':
            underline = true;
            break;
          case 'strike':
            strike = true;
            break;
          case 'subscript':
            subScript = true;
            break;
          case 'superscript':
            superScript = true;
            break;
          case 'code':
            isCode = true;
            fontFamily = 'Courier New';
            break;
          case 'textStyle':
            if (mark.attrs?.color) color = normalizeHexColor(mark.attrs.color);
            if (mark.attrs?.fontFamily) fontFamily = String(mark.attrs.fontFamily).replace(/['"]/g, '').split(',')[0].trim();
            if (mark.attrs?.fontSize) fontSizeHalfPts = parseFontSizeHalfPoints(mark.attrs.fontSize);
            break;
          case 'highlight':
            highlightFill = normalizeHexColor(mark.attrs?.color) || 'FEF08A';
            break;
          case 'link':
            if (mark.attrs?.href) linkHref = String(mark.attrs.href);
            break;
        }
      }

      const textRun = new TextRun({
        text: node.text,
        bold,
        italics,
        strike,
        subScript,
        superScript,
        underline: underline || linkHref ? { type: UnderlineType.SINGLE } : undefined,
        color: color || (linkHref ? '2563EB' : undefined),
        font: fontFamily,
        size: fontSizeHalfPts,
        shading: highlightFill
          ? { type: ShadingType.CLEAR, color: 'auto', fill: highlightFill }
          : isCode
          ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' }
          : undefined,
      });

      if (linkHref) {
        runs.push(
          new ExternalHyperlink({
            link: linkHref,
            children: [textRun],
          })
        );
      } else {
        runs.push(textRun);
      }
    }
  }

  return runs;
}

function serializeProseMirrorBlocks(blocks: any[] | undefined, listDepth = 0): Array<Paragraph | Table> {
  if (!Array.isArray(blocks)) return [];
  const out: Array<Paragraph | Table> = [];

  for (const node of blocks) {
    if (!node) continue;

    switch (node.type) {
      case 'paragraph': {
        const children = serializeInlineNodes(node.content);
        out.push(
          new Paragraph({
            alignment: mapAlignment(node.attrs?.textAlign),
            children: children.length > 0 ? children : [new TextRun('')],
            spacing: { after: 140 },
          })
        );
        break;
      }

      case 'heading': {
        const levelNum = Number(node.attrs?.level || 1);
        const headingMap: Record<number, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
          1: HeadingLevel.HEADING_1,
          2: HeadingLevel.HEADING_2,
          3: HeadingLevel.HEADING_3,
          4: HeadingLevel.HEADING_4,
          5: HeadingLevel.HEADING_5,
          6: HeadingLevel.HEADING_6,
        };
        out.push(
          new Paragraph({
            heading: headingMap[levelNum] || HeadingLevel.HEADING_2,
            alignment: mapAlignment(node.attrs?.textAlign),
            children: serializeInlineNodes(node.content),
            spacing: { before: 240, after: 120 },
          })
        );
        break;
      }

      case 'bulletList': {
        const items = Array.isArray(node.content) ? node.content : [];
        for (const li of items) {
          const liBlocks = Array.isArray(li?.content) ? li.content : [];
          for (const child of liBlocks) {
            if (child.type === 'paragraph') {
              out.push(
                new Paragraph({
                  bullet: { level: Math.min(8, listDepth) },
                  alignment: mapAlignment(child.attrs?.textAlign),
                  children: serializeInlineNodes(child.content),
                  spacing: { after: 80 },
                })
              );
            } else if (child.type === 'bulletList' || child.type === 'orderedList') {
              out.push(...serializeProseMirrorBlocks([child], listDepth + 1));
            }
          }
        }
        break;
      }

      case 'orderedList': {
        const items = Array.isArray(node.content) ? node.content : [];
        items.forEach((li: any, idx: number) => {
          const liBlocks = Array.isArray(li?.content) ? li.content : [];
          liBlocks.forEach((child: any, cIdx: number) => {
            if (child.type === 'paragraph') {
              const prefix = cIdx === 0 ? [new TextRun({ text: `${idx + 1}. `, bold: false })] : [];
              out.push(
                new Paragraph({
                  indent: { left: 360 * (listDepth + 1) },
                  alignment: mapAlignment(child.attrs?.textAlign),
                  children: [...prefix, ...serializeInlineNodes(child.content)],
                  spacing: { after: 80 },
                })
              );
            } else if (child.type === 'bulletList' || child.type === 'orderedList') {
              out.push(...serializeProseMirrorBlocks([child], listDepth + 1));
            }
          });
        });
        break;
      }

      case 'taskList': {
        const items = Array.isArray(node.content) ? node.content : [];
        for (const ti of items) {
          const checked = Boolean(ti?.attrs?.checked);
          const marker = checked ? '☑ ' : '☐ ';
          const tiBlocks = Array.isArray(ti?.content) ? ti.content : [];
          for (const child of tiBlocks) {
            if (child.type === 'paragraph') {
              out.push(
                new Paragraph({
                  indent: { left: 360 },
                  children: [new TextRun({ text: marker }), ...serializeInlineNodes(child.content)],
                  spacing: { after: 80 },
                })
              );
            }
          }
        }
        break;
      }

      case 'blockquote': {
        const inner = serializeProseMirrorBlocks(node.content, listDepth);
        if (inner.length === 0) {
          out.push(new Paragraph({ indent: { left: 480 }, children: [new TextRun('')] }));
        } else {
          for (const item of inner) {
            if (item instanceof Paragraph) {
              out.push(item);
            }
          }
        }
        break;
      }

      case 'codeBlock': {
        const rawCode = (node.content || []).map((c: any) => c.text || '').join('');
        const lines = rawCode.split('\n');
        for (const line of lines) {
          out.push(
            new Paragraph({
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' },
              indent: { left: 240, right: 240 },
              children: [new TextRun({ text: line, font: 'Courier New', size: 20 })],
              spacing: { after: 40 },
            })
          );
        }
        break;
      }

      case 'horizontalRule': {
        if (node.attrs?.pageBreak) {
          out.push(new Paragraph({ children: [new PageBreak()] }));
        } else {
          out.push(
            new Paragraph({
              border: {
                bottom: { color: 'CBD5E1', space: 4, style: BorderStyle.SINGLE, size: 6 },
              },
              spacing: { before: 120, after: 120 },
              children: [],
            })
          );
        }
        break;
      }

      case 'pageBreak': {
        out.push(new Paragraph({ children: [new PageBreak()] }));
        break;
      }

      case 'image': {
        const imgRuns = serializeInlineNodes([node]);
        if (imgRuns.length > 0) {
          out.push(new Paragraph({ children: imgRuns, spacing: { before: 120, after: 120 } }));
        }
        break;
      }

      case 'table': {
        const rowNodes = Array.isArray(node.content) ? node.content : [];
        const tableRows: TableRow[] = [];
        for (const rNode of rowNodes) {
          if (rNode?.type !== 'tableRow') continue;
          const cellNodes = Array.isArray(rNode.content) ? rNode.content : [];
          const cells: TableCell[] = [];
          for (const cNode of cellNodes) {
            if (cNode?.type !== 'tableCell' && cNode?.type !== 'tableHeader') continue;
            const isHeader = cNode.type === 'tableHeader';
            const cellChildren = serializeProseMirrorBlocks(cNode.content);
            cells.push(
              new TableCell({
                columnSpan: Number(cNode.attrs?.colspan) > 1 ? Number(cNode.attrs.colspan) : undefined,
                rowSpan: Number(cNode.attrs?.rowspan) > 1 ? Number(cNode.attrs.rowspan) : undefined,
                shading: isHeader
                  ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' }
                  : undefined,
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: cellChildren.length > 0 ? cellChildren : [new Paragraph('')],
              })
            );
          }
          if (cells.length > 0) {
            tableRows.push(new TableRow({ children: cells }));
          }
        }
        if (tableRows.length > 0) {
          out.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: tableRows,
            })
          );
          out.push(new Paragraph({ children: [], spacing: { after: 120 } }));
        }
        break;
      }
    }
  }

  return out;
}

/**
 * Lightweight HTML fallback -> Paragraphs/Tables when only content_html is supplied (e.g. initial upload or starter HTML).
 */
function serializeHtmlFallback(html: string): Array<Paragraph | Table> {
  const out: Array<Paragraph | Table> = [];
  if (!html || !html.trim()) {
    return [new Paragraph('')];
  }

  // Match top-level block tags including tables, headings, lists, hr, blockquote, p
  const blockRegex = /<(h[1-6]|p|ul|ol|table|hr|blockquote|pre)([^>]*)>([\s\S]*?)<\/\1>|<hr\s*\/?>/gi;
  let match: RegExpExecArray | null;
  let matchedAny = false;

  while ((match = blockRegex.exec(html)) !== null) {
    matchedAny = true;
    const tag = (match[1] || 'hr').toLowerCase();
    const attrs = match[2] || '';
    const inner = match[3] || '';

    const alignMatch = attrs.match(/text-align:\s*(left|center|right|justify)/i);
    const alignment = mapAlignment(alignMatch ? alignMatch[1].toLowerCase() : undefined);

    if (tag === 'hr') {
      if (/data-page-break/i.test(match[0])) {
        out.push(new Paragraph({ children: [new PageBreak()] }));
      } else {
        out.push(
          new Paragraph({
            border: { bottom: { color: 'CBD5E1', space: 4, style: BorderStyle.SINGLE, size: 6 } },
            children: [],
          })
        );
      }
      continue;
    }

    if (tag.startsWith('h')) {
      const lvl = parseInt(tag.slice(1), 10);
      const headingMap: Record<number, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
        1: HeadingLevel.HEADING_1,
        2: HeadingLevel.HEADING_2,
        3: HeadingLevel.HEADING_3,
        4: HeadingLevel.HEADING_4,
        5: HeadingLevel.HEADING_5,
        6: HeadingLevel.HEADING_6,
      };
      out.push(
        new Paragraph({
          heading: headingMap[lvl] || HeadingLevel.HEADING_2,
          alignment,
          children: parseInlineHtmlRuns(inner),
          spacing: { before: 220, after: 100 },
        })
      );
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      let idx = 1;
      while ((liMatch = liRegex.exec(inner)) !== null) {
        const liText = liMatch[1].replace(/<\/?p[^>]*>/gi, '');
        if (tag === 'ul') {
          out.push(new Paragraph({ bullet: { level: 0 }, children: parseInlineHtmlRuns(liText) }));
        } else {
          out.push(
            new Paragraph({
              indent: { left: 360 },
              children: [new TextRun(`${idx}. `), ...parseInlineHtmlRuns(liText)],
            })
          );
          idx++;
        }
      }
      continue;
    }

    if (tag === 'table') {
      const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      const rows: TableRow[] = [];
      let trMatch: RegExpExecArray | null;
      while ((trMatch = trRegex.exec(inner)) !== null) {
        const cellRegex = /<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi;
        const cells: TableCell[] = [];
        let cMatch: RegExpExecArray | null;
        while ((cMatch = cellRegex.exec(trMatch[1])) !== null) {
          const isTh = cMatch[1].toLowerCase() === 'th';
          const cleanInner = cMatch[2].replace(/<\/?p[^>]*>/gi, '');
          cells.push(
            new TableCell({
              shading: isTh ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F1F5F9' } : undefined,
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [new Paragraph({ children: parseInlineHtmlRuns(cleanInner, isTh) })],
            })
          );
        }
        if (cells.length > 0) rows.push(new TableRow({ children: cells }));
      }
      if (rows.length > 0) {
        out.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }));
      }
      continue;
    }

    // p, blockquote, pre
    out.push(
      new Paragraph({
        alignment,
        indent: tag === 'blockquote' ? { left: 480 } : undefined,
        children: parseInlineHtmlRuns(inner),
        spacing: { after: 140 },
      })
    );
  }

  if (!matchedAny) {
    out.push(new Paragraph({ children: parseInlineHtmlRuns(html) }));
  }

  return out;
}

function parseInlineHtmlRuns(fragment: string, defaultBold = false): Array<TextRun | ImageRun> {
  const runs: Array<TextRun | ImageRun> = [];
  // Check for inline images
  const imgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
  let lastIndex = 0;
  let imgMatch: RegExpExecArray | null;

  const pushTextSegment = (htmlChunk: string) => {
    // Tokenize simple inline formatting tags
    const tokenRegex = /(<\/?(?:strong|b|em|i|u|s|strike|del|code|br)\s*\/?>)/gi;
    const parts = htmlChunk.split(tokenRegex);
    let bold = defaultBold;
    let italics = false;
    let underline = false;
    let strike = false;
    let code = false;

    for (const part of parts) {
      if (!part) continue;
      const lower = part.toLowerCase();
      if (lower.startsWith('<strong') || lower === '<b>') bold = true;
      else if (lower === '</strong>' || lower === '</b>') bold = defaultBold;
      else if (lower.startsWith('<em') || lower === '<i>') italics = true;
      else if (lower === '</em>' || lower === '</i>') italics = false;
      else if (lower === '<u>') underline = true;
      else if (lower === '</u>') underline = false;
      else if (lower === '<s>' || lower === '<strike>' || lower === '<del>') strike = true;
      else if (lower === '</s>' || lower === '</strike>' || lower === '</del>') strike = false;
      else if (lower === '<code>') code = true;
      else if (lower === '</code>') code = false;
      else if (lower.startsWith('<br')) runs.push(new TextRun({ text: '', break: 1 }));
      else {
        const plain = decodeHtmlEntities(part.replace(/<[^>]+>/g, ''));
        if (plain) {
          runs.push(
            new TextRun({
              text: plain,
              bold,
              italics,
              strike,
              underline: underline ? { type: UnderlineType.SINGLE } : undefined,
              font: code ? 'Courier New' : undefined,
            })
          );
        }
      }
    }
  };

  while ((imgMatch = imgRegex.exec(fragment)) !== null) {
    if (imgMatch.index > lastIndex) {
      pushTextSegment(fragment.slice(lastIndex, imgMatch.index));
    }
    const decoded = decodeDataUrlImage(imgMatch[1]);
    if (decoded) {
      runs.push(
        new ImageRun({
          data: decoded.buffer,
          transformation: { width: 420, height: 280 },
          type: decoded.type,
        } as any)
      );
    }
    lastIndex = imgMatch.index + imgMatch[0].length;
  }

  if (lastIndex < fragment.length) {
    pushTextSegment(fragment.slice(lastIndex));
  }

  return runs.length > 0 ? runs : [new TextRun('')];
}

export async function buildDocxFromContent(options: {
  title: string;
  contentJson?: Record<string, any> | null;
  contentHtml?: string;
  pageSetup?: WordPageSetup;
}): Promise<Buffer> {
  const setup = normalizePageSetup(options.pageSetup);

  // Page dimensions in twips (1 inch = 1440 twips)
  const isA4 = setup.pageSize === 'a4';
  const baseWidth = isA4 ? 11906 : 12240; // A4 8.27" vs Letter 8.5"
  const baseHeight = isA4 ? 16838 : 15840; // A4 11.69" vs Letter 11"

  const marginTwips =
    setup.margins === 'narrow' ? 720 : setup.margins === 'wide' ? 2160 : 1440;

  let children: Array<Paragraph | Table> = [];
  if (options.contentJson && Array.isArray(options.contentJson.content)) {
    children = serializeProseMirrorBlocks(options.contentJson.content);
  } else if (options.contentHtml) {
    children = serializeHtmlFallback(options.contentHtml);
  }

  if (children.length === 0) {
    children = [new Paragraph('')];
  }

  const doc = new DocxDocument({
    title: options.title || 'Untitled Document',
    creator: 'DocForge Document Portal',
    styles: {
      default: {
        document: {
          run: {
            font: 'Calibri',
            size: 22, // 11pt
            color: '0F172A',
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: baseWidth,
              height: baseHeight,
              orientation:
                setup.orientation === 'landscape'
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT,
            },
            margin: {
              top: marginTwips,
              right: marginTwips,
              bottom: marginTwips,
              left: marginTwips,
            },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
