import { PDFDocument, PDFFont, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  PdfAnnotationItem,
  PdfAnnotationsState,
  PdfDocumentSettings,
  PdfFontFamily,
  PdfPageBackground,
  PdfPageDirective,
  PdfPageSizePreset,
  PdfTextAlign,
} from './models';

export const PDF_PAGE_SIZES: Record<PdfPageSizePreset, [number, number]> = {
  letter: [612, 792], // 8.5 x 11 in
  a4: [595.28, 841.89], // 210 x 297 mm
  legal: [612, 1008], // 8.5 x 14 in
};

export function resolvePageDimensions(
  preset: PdfPageSizePreset = 'letter',
  orientation: 'portrait' | 'landscape' = 'portrait'
): { width: number; height: number } {
  const [baseW, baseH] = PDF_PAGE_SIZES[preset] || PDF_PAGE_SIZES.letter;
  return orientation === 'landscape'
    ? { width: baseH, height: baseW }
    : { width: baseW, height: baseH };
}

function parseHexToRgb(hex?: string, fallback: [number, number, number] = [0.09, 0.13, 0.22]) {
  if (!hex || typeof hex !== 'string') {
    return rgb(fallback[0], fallback[1], fallback[2]);
  }
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return rgb(r, g, b);
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return rgb(r, g, b);
  }
  return rgb(fallback[0], fallback[1], fallback[2]);
}

function drawBlankPageBackground(
  page: any,
  width: number,
  height: number,
  background?: PdfPageBackground
) {
  if (!background || background === 'blank') return;

  const lineColor = rgb(0.84, 0.88, 0.93);
  if (background === 'lined') {
    const spacing = 28;
    const marginX = 36;
    for (let y = height - 56; y >= 36; y -= spacing) {
      page.drawLine({
        start: { x: marginX, y },
        end: { x: width - marginX, y },
        thickness: 0.6,
        color: lineColor,
      });
    }
    page.drawLine({
      start: { x: 60, y: 24 },
      end: { x: 60, y: height - 24 },
      thickness: 0.75,
      color: rgb(0.95, 0.76, 0.76),
    });
  } else if (background === 'grid') {
    const step = 24;
    for (let x = step; x < width; x += step) {
      page.drawLine({
        start: { x, y: 0 },
        end: { x, y: height },
        thickness: 0.45,
        color: lineColor,
      });
    }
    for (let y = step; y < height; y += step) {
      page.drawLine({
        start: { x: 0, y },
        end: { x: width, y },
        thickness: 0.45,
        color: lineColor,
      });
    }
  }
}

export async function createBlankPdfBuffer(options: {
  pageSize?: PdfPageSizePreset;
  orientation?: 'portrait' | 'landscape';
  pageCount?: number;
  background?: PdfPageBackground;
  title?: string;
  author?: string;
}): Promise<{ buffer: Buffer; pageCount: number; defaultAnnotations: PdfAnnotationsState }> {
  const pageSize: PdfPageSizePreset =
    options.pageSize && PDF_PAGE_SIZES[options.pageSize] ? options.pageSize : 'letter';
  const orientation: 'portrait' | 'landscape' =
    options.orientation === 'landscape' ? 'landscape' : 'portrait';
  const pageCount = Math.max(1, Math.min(50, Math.floor(Number(options.pageCount) || 1)));
  const background: PdfPageBackground =
    options.background === 'lined' || options.background === 'grid' ? options.background : 'blank';

  const { width, height } = resolvePageDimensions(pageSize, orientation);

  const pdfDoc = await PDFDocument.create();
  if (options.title) pdfDoc.setTitle(options.title);
  if (options.author) pdfDoc.setAuthor(options.author);
  pdfDoc.setCreator('DocForge PDF Studio');
  pdfDoc.setProducer('DocForge (pdf-lib)');

  const pages: PdfPageDirective[] = [];
  for (let i = 0; i < pageCount; i++) {
    const page = pdfDoc.addPage([width, height]);
    drawBlankPageBackground(page, width, height, background);
    pages.push({
      id: `orig-${i}`,
      source: 'original',
      originalPageIndex: i,
      rotation: 0,
      width,
      height,
      background,
    });
  }

  const pdfBytes = await pdfDoc.save();
  return {
    buffer: Buffer.from(pdfBytes),
    pageCount,
    defaultAnnotations: { pages, items: [], settings: {} },
  };
}

function normalizeSettings(raw: any): PdfDocumentSettings {
  if (!raw || typeof raw !== 'object') return {};
  const out: PdfDocumentSettings = {};

  if (raw.watermark && typeof raw.watermark === 'object') {
    out.watermark = {
      enabled: Boolean(raw.watermark.enabled),
      text: String(raw.watermark.text || '').slice(0, 80),
      color: raw.watermark.color ? String(raw.watermark.color) : '#DC2626',
      opacity:
        raw.watermark.opacity !== undefined
          ? Math.max(0.05, Math.min(0.8, Number(raw.watermark.opacity)))
          : 0.16,
      fontSize:
        raw.watermark.fontSize !== undefined
          ? Math.max(16, Math.min(120, Number(raw.watermark.fontSize)))
          : 54,
      angle:
        raw.watermark.angle !== undefined
          ? Math.max(-90, Math.min(90, Number(raw.watermark.angle)))
          : 35,
    };
  }

  const normalizeHf = (hf: any) => {
    if (!hf || typeof hf !== 'object') return undefined;
    return {
      enabled: Boolean(hf.enabled),
      left: hf.left !== undefined ? String(hf.left).slice(0, 120) : '',
      center: hf.center !== undefined ? String(hf.center).slice(0, 120) : '',
      right: hf.right !== undefined ? String(hf.right).slice(0, 120) : '',
      fontSize:
        hf.fontSize !== undefined ? Math.max(7, Math.min(20, Number(hf.fontSize))) : 9,
      color: hf.color ? String(hf.color) : '#475569',
    };
  };

  if (raw.header) out.header = normalizeHf(raw.header);
  if (raw.footer) out.footer = normalizeHf(raw.footer);

  if (raw.metadata && typeof raw.metadata === 'object') {
    out.metadata = {
      title: raw.metadata.title !== undefined ? String(raw.metadata.title).slice(0, 200) : '',
      author: raw.metadata.author !== undefined ? String(raw.metadata.author).slice(0, 200) : '',
      subject: raw.metadata.subject !== undefined ? String(raw.metadata.subject).slice(0, 300) : '',
      keywords: raw.metadata.keywords !== undefined ? String(raw.metadata.keywords).slice(0, 300) : '',
    };
  }
  return out;
}

export function normalizePdfAnnotations(raw: any, originalPageCount: number): PdfAnnotationsState {
  let pages: PdfPageDirective[] = [];
  const seenIds = new Set<string>();

  if (raw && Array.isArray(raw.pages) && raw.pages.length > 0) {
    pages = raw.pages
      .filter((p: any) => {
        if (!p) return false;
        if (p.source === 'blank') return true;
        return (
          typeof p.originalPageIndex === 'number' &&
          p.originalPageIndex >= 0 &&
          p.originalPageIndex < originalPageCount
        );
      })
      .map((p: any, idx: number) => {
        const isBlank = p.source === 'blank';
        const rotation = ((Number(p.rotation || 0) % 360) + 360) % 360;
        let id =
          typeof p.id === 'string' && p.id.trim()
            ? p.id.trim()
            : isBlank
            ? `blank-${idx}-${Math.random().toString(36).slice(2, 8)}`
            : `orig-${Number(p.originalPageIndex)}`;
        if (seenIds.has(id)) {
          id = `${id}-dup-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        }
        seenIds.add(id);

        const bg: PdfPageBackground =
          p.background === 'lined' || p.background === 'grid' ? p.background : 'blank';

        const directive: PdfPageDirective = {
          id,
          source: isBlank ? 'blank' : 'original',
          originalPageIndex: isBlank ? -1 : Number(p.originalPageIndex),
          rotation,
        };
        if (typeof p.width === 'number' && p.width > 50) directive.width = p.width;
        if (typeof p.height === 'number' && p.height > 50) directive.height = p.height;
        if (isBlank || p.background) directive.background = bg;
        return directive;
      });
  }

  if (pages.length === 0) {
    for (let i = 0; i < originalPageCount; i++) {
      pages.push({
        id: `orig-${i}`,
        source: 'original',
        originalPageIndex: i,
        rotation: 0,
      });
    }
  }

  const items: PdfAnnotationItem[] = Array.isArray(raw?.items)
    ? raw.items
        .filter((it: any) => it && typeof it.type === 'string' && typeof it.pageIndex === 'number')
        .map((it: any, idx: number) => {
          const fontFamily: PdfFontFamily =
            it.fontFamily === 'times' || it.fontFamily === 'courier' ? it.fontFamily : 'helvetica';
          const textAlign: PdfTextAlign =
            it.textAlign === 'center' || it.textAlign === 'right' ? it.textAlign : 'left';
          return {
            id: String(it.id || `ann-${Math.random().toString(36).slice(2, 10)}`),
            type: it.type,
            pageIndex: Number(it.pageIndex),
            pageId: typeof it.pageId === 'string' && it.pageId.trim() ? it.pageId.trim() : undefined,
            zIndex: typeof it.zIndex === 'number' ? it.zIndex : idx + 1,
            x: Math.max(0, Math.min(1, Number(it.x ?? 0))),
            y: Math.max(0, Math.min(1, Number(it.y ?? 0))),
            width:
              it.width !== undefined ? Math.max(0.01, Math.min(1, Number(it.width))) : undefined,
            height:
              it.height !== undefined ? Math.max(0.01, Math.min(1, Number(it.height))) : undefined,
            x2: it.x2 !== undefined ? Math.max(0, Math.min(1, Number(it.x2))) : undefined,
            y2: it.y2 !== undefined ? Math.max(0, Math.min(1, Number(it.y2))) : undefined,
            text: it.text !== undefined ? String(it.text) : undefined,
            fontFamily,
            fontSize:
              it.fontSize !== undefined ? Math.max(6, Math.min(96, Number(it.fontSize))) : 14,
            fontWeight: it.fontWeight === 'bold' ? 'bold' : 'normal',
            fontStyle: it.fontStyle === 'italic' ? 'italic' : 'normal',
            textDecoration: it.textDecoration === 'underline' ? 'underline' : 'none',
            textAlign,
            color: it.color ? String(it.color) : undefined,
            fillColor: it.fillColor ? String(it.fillColor) : undefined,
            opacity:
              it.opacity !== undefined ? Math.max(0.05, Math.min(1, Number(it.opacity))) : undefined,
            strokeWidth:
              it.strokeWidth !== undefined
                ? Math.max(1, Math.min(24, Number(it.strokeWidth)))
                : 2,
            rotation:
              it.rotation !== undefined ? Math.max(-180, Math.min(180, Number(it.rotation))) : 0,
            imageDataUrl:
              typeof it.imageDataUrl === 'string' && it.imageDataUrl.startsWith('data:image/')
                ? it.imageDataUrl
                : undefined,
            fieldName:
              typeof it.fieldName === 'string' && it.fieldName.trim()
                ? it.fieldName.trim().slice(0, 80)
                : undefined,
            fieldOptions: Array.isArray(it.fieldOptions)
              ? it.fieldOptions.map((o: any) => String(o).trim()).filter(Boolean).slice(0, 50)
              : undefined,
            checked: it.checked !== undefined ? Boolean(it.checked) : undefined,
            placeholder:
              it.placeholder !== undefined ? String(it.placeholder).slice(0, 120) : undefined,
            points: Array.isArray(it.points)
              ? it.points.map((pt: any) => ({
                  x: Math.max(0, Math.min(1, Number(pt?.x ?? 0))),
                  y: Math.max(0, Math.min(1, Number(pt?.y ?? 0))),
                }))
              : undefined,
            author: it.author ? String(it.author) : undefined,
            createdAt: it.createdAt ? String(it.createdAt) : undefined,
          };
        })
    : [];

  return { pages, items, settings: normalizeSettings(raw?.settings) };
}

export async function inspectPdfBuffer(
  buffer: Buffer
): Promise<{ pageCount: number; defaultAnnotations: PdfAnnotationsState }> {
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const pageCount = Math.max(1, pdfDoc.getPageCount());
  const defaultAnnotations = normalizePdfAnnotations(null, pageCount);
  return { pageCount, defaultAnnotations };
}

/**
 * Merge/append pages from `appendBuffer` onto `originalBuffer`.
 */
export async function mergePdfBuffers(
  originalBuffer: Buffer,
  appendBuffer: Buffer
): Promise<{ mergedBuffer: Buffer; originalPageCount: number; addedCount: number }> {
  const baseDoc = await PDFDocument.load(originalBuffer, { ignoreEncryption: true });
  const extraDoc = await PDFDocument.load(appendBuffer, { ignoreEncryption: true });

  const baseCount = baseDoc.getPageCount();
  const extraIndices = extraDoc.getPageIndices();
  const copied = await baseDoc.copyPages(extraDoc, extraIndices);
  for (const page of copied) {
    baseDoc.addPage(page);
  }

  const mergedBytes = await baseDoc.save();
  return {
    mergedBuffer: Buffer.from(mergedBytes),
    originalPageCount: baseCount,
    addedCount: copied.length,
  };
}

/**
 * Parse a 1-based page range string such as "1-3, 5, 7-9" into unique ordered 0-based indices.
 */
export function parsePageRangeString(rangeStr: string, totalPages: number): number[] {
  const cleaned = String(rangeStr || '').trim();
  if (!cleaned) return [];
  const result: number[] = [];
  const parts = cleaned.split(',');

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;
    const matchRange = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (matchRange) {
      const start = Math.max(1, Number(matchRange[1]));
      const end = Math.min(totalPages, Number(matchRange[2]));
      if (start <= end) {
        for (let p = start; p <= end; p++) result.push(p - 1);
      } else {
        for (let p = start; p >= Math.min(start, totalPages) && p >= Math.max(1, Number(matchRange[2])); p--) {
          result.push(p - 1);
        }
      }
      continue;
    }
    const single = Number(part);
    if (Number.isInteger(single) && single >= 1 && single <= totalPages) {
      result.push(single - 1);
    }
  }
  return result;
}

/**
 * Extract selected 0-based page indices from a PDF buffer into a new downloadable PDF buffer.
 */
export async function extractPdfPages(buffer: Buffer, zeroBasedIndices: number[]): Promise<Buffer> {
  const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const maxIdx = srcDoc.getPageCount() - 1;
  const valid = zeroBasedIndices.filter((i) => i >= 0 && i <= maxIdx);
  if (valid.length === 0) {
    throw new Error('No valid pages selected for extraction.');
  }
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(srcDoc, valid);
  for (const page of copied) {
    outDoc.addPage(page);
  }
  return Buffer.from(await outDoc.save());
}

/**
 * Sanitize WinAnsi unsupported characters so StandardFonts in pdf-lib never throw encoding errors.
 */
function sanitizeWinAnsiText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '?');
}

function getFontKey(family: PdfFontFamily = 'helvetica', bold = false, italic = false): string {
  return `${family}-${bold ? 'b' : 'r'}-${italic ? 'i' : 'n'}`;
}

async function createFontLoader(doc: PDFDocument) {
  const cache: Record<string, PDFFont> = {};
  const map: Record<string, StandardFonts> = {
    'helvetica-r-n': StandardFonts.Helvetica,
    'helvetica-b-n': StandardFonts.HelveticaBold,
    'helvetica-r-i': StandardFonts.HelveticaOblique,
    'helvetica-b-i': StandardFonts.HelveticaBoldOblique,
    'times-r-n': StandardFonts.TimesRoman,
    'times-b-n': StandardFonts.TimesRomanBold,
    'times-r-i': StandardFonts.TimesRomanItalic,
    'times-b-i': StandardFonts.TimesRomanBoldItalic,
    'courier-r-n': StandardFonts.Courier,
    'courier-b-n': StandardFonts.CourierBold,
    'courier-r-i': StandardFonts.CourierOblique,
    'courier-b-i': StandardFonts.CourierBoldOblique,
  };

  return async (family: PdfFontFamily = 'helvetica', bold = false, italic = false) => {
    const key = getFontKey(family, bold, italic);
    if (!cache[key]) {
      cache[key] = await doc.embedFont(map[key] || StandardFonts.Helvetica);
    }
    return cache[key];
  };
}

function decodeDataUrl(dataUrl: string): { mime: string; bytes: Buffer } | null {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/i);
  if (!match) return null;
  return {
    mime: match[1].toLowerCase(),
    bytes: Buffer.from(match[2], 'base64'),
  };
}

function replacePageTokens(text: string, pageNum: number, totalPages: number): string {
  return sanitizeWinAnsiText(
    text.replace(/\{page\}/gi, String(pageNum)).replace(/\{total\}/gi, String(totalPages))
  );
}

export async function bakePdfWithAnnotations(
  originalBuffer: Buffer,
  rawState: any
): Promise<{ buffer: Buffer; pageCount: number; normalizedState: PdfAnnotationsState }> {
  const srcDoc = await PDFDocument.load(originalBuffer, { ignoreEncryption: true });
  const srcPageCount = srcDoc.getPageCount();
  const state = normalizePdfAnnotations(rawState, srcPageCount);
  const settings = state.settings || {};

  const outDoc = await PDFDocument.create();
  if (settings.metadata?.title?.trim()) outDoc.setTitle(settings.metadata.title.trim());
  if (settings.metadata?.author?.trim()) outDoc.setAuthor(settings.metadata.author.trim());
  if (settings.metadata?.subject?.trim()) outDoc.setSubject(settings.metadata.subject.trim());
  if (settings.metadata?.keywords?.trim()) {
    outDoc.setKeywords(
      settings.metadata.keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
    );
  }
  outDoc.setCreator('DocForge PDF Studio');
  outDoc.setProducer('DocForge (pdf-lib)');

  const form = outDoc.getForm();
  const usedFieldNames = new Set<string>();
  const ensureUniqueFieldName = (base: string, fallbackId: string): string => {
    const clean = (base || fallbackId || 'field').replace(/[^a-zA-Z0-9_.-]/g, '_');
    if (!usedFieldNames.has(clean)) {
      usedFieldNames.add(clean);
      return clean;
    }
    let counter = 2;
    while (usedFieldNames.has(`${clean}_${counter}`)) counter++;
    const unique = `${clean}_${counter}`;
    usedFieldNames.add(unique);
    return unique;
  };

  const getFont = await createFontLoader(outDoc);
  const fontRegular = await getFont('helvetica', false, false);
  const fontBold = await getFont('helvetica', true, false);
  const imageCache = new Map<string, any>();

  const originalIndices = state.pages
    .filter((p) => p.source !== 'blank' && p.originalPageIndex >= 0 && p.originalPageIndex < srcPageCount)
    .map((p) => p.originalPageIndex);
  const copiedOriginalPages =
    originalIndices.length > 0 ? await outDoc.copyPages(srcDoc, originalIndices) : [];
  let copiedCursor = 0;

  const totalOutPages = state.pages.length;

  for (let outIdx = 0; outIdx < totalOutPages; outIdx++) {
    const directive = state.pages[outIdx];
    let page: any;

    if (directive.source === 'blank') {
      const w = directive.width || PDF_PAGE_SIZES.letter[0];
      const h = directive.height || PDF_PAGE_SIZES.letter[1];
      page = outDoc.addPage([w, h]);
      drawBlankPageBackground(page, w, h, directive.background);
      if (directive.rotation) {
        page.setRotation(degrees(directive.rotation % 360));
      }
    } else {
      page = copiedOriginalPages[copiedCursor++];
      outDoc.addPage(page);
      if (directive.rotation) {
        const currentAngle = page.getRotation().angle;
        page.setRotation(degrees((currentAngle + directive.rotation) % 360));
      }
    }

    const { width: pageW, height: pageH } = page.getSize();
    const pageNum = outIdx + 1;

    // 1. Render page watermark beneath annotations
    if (settings.watermark?.enabled && settings.watermark.text?.trim()) {
      const wmText = sanitizeWinAnsiText(settings.watermark.text.trim());
      const wmSize = settings.watermark.fontSize ?? 54;
      const wmColor = parseHexToRgb(settings.watermark.color || '#DC2626', [0.86, 0.15, 0.15]);
      const wmOpacity = settings.watermark.opacity ?? 0.16;
      const wmAngle = settings.watermark.angle ?? 35;
      const textWidth = fontBold.widthOfTextAtSize(wmText, wmSize);
      const cx = pageW / 2;
      const cy = pageH / 2;
      const rad = (wmAngle * Math.PI) / 180;
      const drawX = cx - (textWidth / 2) * Math.cos(rad);
      const drawY = cy - (textWidth / 2) * Math.sin(rad) - wmSize * 0.3;

      page.drawText(wmText, {
        x: drawX,
        y: drawY,
        size: wmSize,
        font: fontBold,
        color: wmColor,
        opacity: wmOpacity,
        rotate: degrees(wmAngle),
      });
    }

    // 2. Match annotations by stable pageId when present, otherwise fall back to originalPageIndex
    const pageItems = state.items
      .filter((it) => {
        if (it.pageId && directive.id) {
          return it.pageId === directive.id;
        }
        return directive.source !== 'blank' && it.pageIndex === directive.originalPageIndex;
      })
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

    for (const item of pageItems) {
      if (item.type === 'highlight') {
        const w = (item.width ?? 0.25) * pageW;
        const h = (item.height ?? 0.04) * pageH;
        const pdfX = item.x * pageW;
        const pdfY = pageH - item.y * pageH - h;
        page.drawRectangle({
          x: pdfX,
          y: pdfY,
          width: w,
          height: h,
          color: parseHexToRgb(item.color || '#FACC15', [0.98, 0.8, 0.08]),
          opacity: item.opacity ?? 0.35,
        });
      } else if (item.type === 'whiteout') {
        const w = (item.width ?? 0.2) * pageW;
        const h = (item.height ?? 0.05) * pageH;
        const pdfX = item.x * pageW;
        const pdfY = pageH - item.y * pageH - h;
        page.drawRectangle({
          x: pdfX,
          y: pdfY,
          width: w,
          height: h,
          color: parseHexToRgb(item.fillColor || '#FFFFFF', [1, 1, 1]),
          opacity: 1,
        });
      } else if (item.type === 'redact') {
        const w = (item.width ?? 0.22) * pageW;
        const h = (item.height ?? 0.04) * pageH;
        const pdfX = item.x * pageW;
        const pdfY = pageH - item.y * pageH - h;
        page.drawRectangle({
          x: pdfX,
          y: pdfY,
          width: w,
          height: h,
          color: rgb(0.05, 0.05, 0.05),
          opacity: 1,
        });
        if (item.text?.trim()) {
          const lbl = sanitizeWinAnsiText(item.text.trim().toUpperCase());
          const sz = Math.min(11, Math.max(7, h * 0.45));
          const lw = fontBold.widthOfTextAtSize(lbl, sz);
          if (lw < w - 8) {
            page.drawText(lbl, {
              x: pdfX + (w - lw) / 2,
              y: pdfY + (h - sz) / 2 + 1,
              size: sz,
              font: fontBold,
              color: rgb(1, 1, 1),
            });
          }
        }
      } else if (item.type === 'form_text') {
        try {
          const w = Math.max(40, (item.width ?? 0.28) * pageW);
          const h = Math.max(16, (item.height ?? 0.042) * pageH);
          const pdfX = item.x * pageW;
          const pdfY = pageH - item.y * pageH - h;
          const name = ensureUniqueFieldName(item.fieldName || 'text_field', item.id);
          const tf = form.createTextField(name);
          if (item.text) tf.setText(sanitizeWinAnsiText(item.text));
          tf.addToPage(page, {
            x: pdfX,
            y: pdfY,
            width: w,
            height: h,
            textColor: parseHexToRgb(item.color || '#0F172A', [0.06, 0.09, 0.16]),
            backgroundColor: rgb(0.95, 0.97, 1),
            borderColor: rgb(0.23, 0.51, 0.96),
            borderWidth: 1,
          });
          tf.setFontSize(item.fontSize ?? 11);
        } catch {
          // ignore field creation conflict
        }
      } else if (item.type === 'form_checkbox') {
        try {
          const size = Math.max(12, Math.min(36, (item.width ?? 0.03) * pageW));
          const pdfX = item.x * pageW;
          const pdfY = pageH - item.y * pageH - size;
          const name = ensureUniqueFieldName(item.fieldName || 'checkbox', item.id);
          const cb = form.createCheckBox(name);
          cb.addToPage(page, {
            x: pdfX,
            y: pdfY,
            width: size,
            height: size,
            textColor: rgb(0.06, 0.09, 0.16),
            backgroundColor: rgb(1, 1, 1),
            borderColor: rgb(0.23, 0.51, 0.96),
            borderWidth: 1.2,
          });
          if (item.checked) cb.check();
        } catch {
          // ignore field creation conflict
        }
      } else if (item.type === 'form_dropdown') {
        try {
          const w = Math.max(60, (item.width ?? 0.28) * pageW);
          const h = Math.max(18, (item.height ?? 0.042) * pageH);
          const pdfX = item.x * pageW;
          const pdfY = pageH - item.y * pageH - h;
          const name = ensureUniqueFieldName(item.fieldName || 'dropdown', item.id);
          const opts =
            item.fieldOptions && item.fieldOptions.length > 0
              ? item.fieldOptions.map((o) => sanitizeWinAnsiText(o))
              : ['Option 1', 'Option 2'];
          const dd = form.createDropdown(name);
          dd.addOptions(opts);
          if (item.text && opts.includes(sanitizeWinAnsiText(item.text))) {
            dd.select(sanitizeWinAnsiText(item.text));
          }
          dd.addToPage(page, {
            x: pdfX,
            y: pdfY,
            width: w,
            height: h,
            textColor: parseHexToRgb(item.color || '#0F172A', [0.06, 0.09, 0.16]),
            backgroundColor: rgb(0.95, 0.97, 1),
            borderColor: rgb(0.23, 0.51, 0.96),
            borderWidth: 1,
          });
        } catch {
          // ignore field creation conflict
        }
      } else if (item.type === 'rect') {
        const w = (item.width ?? 0.2) * pageW;
        const h = (item.height ?? 0.1) * pageH;
        const pdfX = item.x * pageW;
        const pdfY = pageH - item.y * pageH - h;
        page.drawRectangle({
          x: pdfX,
          y: pdfY,
          width: w,
          height: h,
          color: item.fillColor ? parseHexToRgb(item.fillColor, [1, 1, 1]) : undefined,
          borderColor: parseHexToRgb(item.color || '#2563EB', [0.15, 0.39, 0.92]),
          borderWidth: item.strokeWidth ?? 2,
          opacity: item.fillColor ? item.opacity ?? 0.25 : 0,
          borderOpacity: item.opacity ?? 0.95,
        });
      } else if (item.type === 'ellipse') {
        const w = (item.width ?? 0.18) * pageW;
        const h = (item.height ?? 0.12) * pageH;
        const cx = (item.x + (item.width ?? 0.18) / 2) * pageW;
        const cy = pageH - (item.y + (item.height ?? 0.12) / 2) * pageH;
        page.drawEllipse({
          x: cx,
          y: cy,
          xScale: w / 2,
          yScale: h / 2,
          color: item.fillColor ? parseHexToRgb(item.fillColor, [1, 1, 1]) : undefined,
          borderColor: parseHexToRgb(item.color || '#2563EB', [0.15, 0.39, 0.92]),
          borderWidth: item.strokeWidth ?? 2,
          opacity: item.fillColor ? item.opacity ?? 0.25 : 0,
          borderOpacity: item.opacity ?? 0.95,
        });
      } else if (item.type === 'line' || item.type === 'arrow') {
        const sx = item.x * pageW;
        const sy = pageH - item.y * pageH;
        const ex = (item.x2 ?? item.x + 0.15) * pageW;
        const ey = pageH - (item.y2 ?? item.y) * pageH;
        const color = parseHexToRgb(item.color || '#DC2626', [0.86, 0.15, 0.15]);
        const thickness = item.strokeWidth ?? 2;

        page.drawLine({
          start: { x: sx, y: sy },
          end: { x: ex, y: ey },
          thickness,
          color,
          opacity: item.opacity ?? 0.95,
        });

        if (item.type === 'arrow') {
          const angle = Math.atan2(ey - sy, ex - sx);
          const headLen = Math.max(10, thickness * 4.5);
          const spread = 0.45;
          page.drawLine({
            start: { x: ex, y: ey },
            end: {
              x: ex - headLen * Math.cos(angle - spread),
              y: ey - headLen * Math.sin(angle - spread),
            },
            thickness,
            color,
            opacity: item.opacity ?? 0.95,
          });
          page.drawLine({
            start: { x: ex, y: ey },
            end: {
              x: ex - headLen * Math.cos(angle + spread),
              y: ey - headLen * Math.sin(angle + spread),
            },
            thickness,
            color,
            opacity: item.opacity ?? 0.95,
          });
        }
      } else if (item.type === 'stamp') {
        const label = sanitizeWinAnsiText((item.text || 'APPROVED').toUpperCase());
        const color = parseHexToRgb(item.color || '#DC2626', [0.86, 0.15, 0.15]);
        const w = (item.width ?? 0.22) * pageW;
        const h = (item.height ?? 0.055) * pageH;
        const pdfX = item.x * pageW;
        const pdfY = pageH - item.y * pageH - h;
        const rot = item.rotation ?? -8;

        page.drawRectangle({
          x: pdfX,
          y: pdfY,
          width: w,
          height: h,
          borderColor: color,
          borderWidth: 2.5,
          color: rgb(1, 1, 1),
          opacity: 0.75,
          borderOpacity: 0.95,
          rotate: degrees(rot),
        });

        const fontSize = Math.min(20, Math.max(10, h * 0.48));
        const textW = fontBold.widthOfTextAtSize(label, fontSize);
        const rad = (rot * Math.PI) / 180;
        const tx = pdfX + (w - textW) / 2;
        const ty = pdfY + (h - fontSize) / 2 + 2;
        page.drawText(label, {
          x: tx,
          y: ty,
          size: fontSize,
          font: fontBold,
          color,
          opacity: 0.95,
          rotate: degrees(rot),
        });
        // Unused var guard if rad needed later
        void rad;
      } else if (item.type === 'image' && item.imageDataUrl) {
        try {
          let embedded = imageCache.get(item.imageDataUrl);
          if (!embedded) {
            const decoded = decodeDataUrl(item.imageDataUrl);
            if (decoded) {
              embedded =
                decoded.mime === 'image/png'
                  ? await outDoc.embedPng(decoded.bytes)
                  : await outDoc.embedJpg(decoded.bytes);
              imageCache.set(item.imageDataUrl, embedded);
            }
          }
          if (embedded) {
            const w = (item.width ?? 0.25) * pageW;
            const h = (item.height ?? 0.12) * pageH;
            const pdfX = item.x * pageW;
            const pdfY = pageH - item.y * pageH - h;
            page.drawImage(embedded, {
              x: pdfX,
              y: pdfY,
              width: w,
              height: h,
              opacity: item.opacity ?? 1,
            });
          }
        } catch {
          // Ignore malformed/unsupported embedded image gracefully
        }
      } else if (item.type === 'text') {
        const textVal = sanitizeWinAnsiText(item.text || '');
        if (!textVal.trim()) continue;
        const size = item.fontSize ?? 14;
        const chosenFont = await getFont(
          item.fontFamily || 'helvetica',
          item.fontWeight === 'bold',
          item.fontStyle === 'italic'
        );
        const textColor = parseHexToRgb(item.color || '#0F172A', [0.06, 0.09, 0.16]);
        const lines = textVal.split('\n');
        const lineHeight = size * 1.25;
        const boxW = item.width ? item.width * pageW : 0;

        if (item.fillColor) {
          const pad = 4;
          const totalH = lines.length * lineHeight + pad * 2;
          const maxLineW = Math.max(
            boxW,
            ...lines.map((ln) => chosenFont.widthOfTextAtSize(ln, size) + pad * 2)
          );
          page.drawRectangle({
            x: item.x * pageW - pad,
            y: pageH - item.y * pageH - totalH + pad,
            width: maxLineW,
            height: totalH,
            color: parseHexToRgb(item.fillColor, [1, 1, 1]),
            opacity: item.opacity ?? 0.95,
          });
        }

        const baseX = item.x * pageW;
        let currentY = pageH - item.y * pageH - size;
        for (const line of lines) {
          const lw = chosenFont.widthOfTextAtSize(line, size);
          let lineX = baseX;
          if (boxW > 0 && item.textAlign === 'center') {
            lineX = baseX + (boxW - lw) / 2;
          } else if (boxW > 0 && item.textAlign === 'right') {
            lineX = baseX + (boxW - lw);
          }

          page.drawText(line, {
            x: lineX,
            y: currentY,
            size,
            font: chosenFont,
            color: textColor,
          });

          if (item.textDecoration === 'underline' && line.length > 0) {
            page.drawLine({
              start: { x: lineX, y: currentY - 2 },
              end: { x: lineX + lw, y: currentY - 2 },
              thickness: Math.max(0.75, size * 0.06),
              color: textColor,
            });
          }

          currentY -= lineHeight;
        }
      } else if (item.type === 'note') {
        const noteText = sanitizeWinAnsiText(item.text || '');
        const pdfX = item.x * pageW;
        const boxW = Math.min(280, Math.max(120, (item.width ?? 0.24) * pageW));
        const lines = noteText ? noteText.split('\n').slice(0, 8) : ['Note'];
        const boxH = Math.max(36, item.height ? item.height * pageH : lines.length * 12 + 20);
        const pdfY = Math.max(8, pageH - item.y * pageH - boxH);

        page.drawRectangle({
          x: pdfX,
          y: pdfY,
          width: boxW,
          height: boxH,
          color: rgb(1, 0.97, 0.78),
          borderColor: parseHexToRgb(item.color || '#F59E0B', [0.96, 0.62, 0.04]),
          borderWidth: 1.2,
          opacity: 0.95,
        });

        const headerLabel = sanitizeWinAnsiText(item.author ? `Note (${item.author}):` : 'Note:');
        page.drawText(headerLabel, {
          x: pdfX + 6,
          y: pdfY + boxH - 12,
          size: 8,
          font: fontBold,
          color: rgb(0.57, 0.25, 0.05),
        });

        let textY = pdfY + boxH - 23;
        for (const ln of lines) {
          page.drawText(ln.slice(0, 44), {
            x: pdfX + 6,
            y: textY,
            size: 9,
            font: fontRegular,
            color: rgb(0.12, 0.16, 0.23),
          });
          textY -= 11;
        }
      } else if (item.type === 'drawing' && Array.isArray(item.points) && item.points.length > 1) {
        const strokeColor = parseHexToRgb(item.color || '#DC2626', [0.86, 0.15, 0.15]);
        const thickness = item.strokeWidth ?? 2;
        for (let i = 1; i < item.points.length; i++) {
          const p0 = item.points[i - 1];
          const p1 = item.points[i];
          page.drawLine({
            start: { x: p0.x * pageW, y: pageH - p0.y * pageH },
            end: { x: p1.x * pageW, y: pageH - p1.y * pageH },
            thickness,
            color: strokeColor,
            opacity: item.opacity ?? 0.9,
          });
        }
      }
    }

    // 3. Headers & Footers with {page} / {total} tokens
    const drawHeaderFooter = (hf: PdfDocumentSettings['header'], isHeader: boolean) => {
      if (!hf?.enabled) return;
      const size = hf.fontSize ?? 9;
      const color = parseHexToRgb(hf.color || '#475569', [0.28, 0.33, 0.41]);
      const y = isHeader ? pageH - 26 : 18;
      const margin = 36;

      if (hf.left?.trim()) {
        page.drawText(replacePageTokens(hf.left, pageNum, totalOutPages), {
          x: margin,
          y,
          size,
          font: fontRegular,
          color,
        });
      }
      if (hf.center?.trim()) {
        const txt = replacePageTokens(hf.center, pageNum, totalOutPages);
        const tw = fontRegular.widthOfTextAtSize(txt, size);
        page.drawText(txt, {
          x: (pageW - tw) / 2,
          y,
          size,
          font: fontRegular,
          color,
        });
      }
      if (hf.right?.trim()) {
        const txt = replacePageTokens(hf.right, pageNum, totalOutPages);
        const tw = fontRegular.widthOfTextAtSize(txt, size);
        page.drawText(txt, {
          x: pageW - margin - tw,
          y,
          size,
          font: fontRegular,
          color,
        });
      }
    };

    drawHeaderFooter(settings.header, true);
    drawHeaderFooter(settings.footer, false);
  }

  const pdfBytes = await outDoc.save();
  return {
    buffer: Buffer.from(pdfBytes),
    pageCount: outDoc.getPageCount(),
    normalizedState: state,
  };
}
