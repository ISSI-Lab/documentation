import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { PdfAnnotationItem, PdfAnnotationsState, PdfPageDirective } from './models';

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

export function normalizePdfAnnotations(raw: any, originalPageCount: number): PdfAnnotationsState {
  let pages: PdfPageDirective[] = [];
  if (raw && Array.isArray(raw.pages) && raw.pages.length > 0) {
    pages = raw.pages
      .filter(
        (p: any) =>
          p &&
          typeof p.originalPageIndex === 'number' &&
          p.originalPageIndex >= 0 &&
          p.originalPageIndex < originalPageCount
      )
      .map((p: any) => ({
        originalPageIndex: Number(p.originalPageIndex),
        rotation: ((Number(p.rotation || 0) % 360) + 360) % 360,
      }));
  }

  if (pages.length === 0) {
    for (let i = 0; i < originalPageCount; i++) {
      pages.push({ originalPageIndex: i, rotation: 0 });
    }
  }

  const items: PdfAnnotationItem[] = Array.isArray(raw?.items)
    ? raw.items
        .filter((it: any) => it && typeof it.type === 'string' && typeof it.pageIndex === 'number')
        .map((it: any) => ({
          id: String(it.id || `ann-${Math.random().toString(36).slice(2, 10)}`),
          type: it.type,
          pageIndex: Number(it.pageIndex),
          x: Math.max(0, Math.min(1, Number(it.x ?? 0))),
          y: Math.max(0, Math.min(1, Number(it.y ?? 0))),
          width: it.width !== undefined ? Math.max(0.01, Math.min(1, Number(it.width))) : undefined,
          height: it.height !== undefined ? Math.max(0.01, Math.min(1, Number(it.height))) : undefined,
          text: it.text !== undefined ? String(it.text) : undefined,
          fontSize: it.fontSize !== undefined ? Math.max(6, Math.min(72, Number(it.fontSize))) : 14,
          fontWeight: it.fontWeight === 'bold' ? 'bold' : 'normal',
          color: it.color ? String(it.color) : undefined,
          opacity: it.opacity !== undefined ? Math.max(0.05, Math.min(1, Number(it.opacity))) : undefined,
          strokeWidth: it.strokeWidth !== undefined ? Math.max(1, Math.min(20, Number(it.strokeWidth))) : 2,
          points: Array.isArray(it.points)
            ? it.points.map((pt: any) => ({
                x: Math.max(0, Math.min(1, Number(pt?.x ?? 0))),
                y: Math.max(0, Math.min(1, Number(pt?.y ?? 0))),
              }))
            : undefined,
          author: it.author ? String(it.author) : undefined,
          createdAt: it.createdAt ? String(it.createdAt) : undefined,
        }))
    : [];

  return { pages, items };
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

export async function bakePdfWithAnnotations(
  originalBuffer: Buffer,
  rawState: any
): Promise<{ buffer: Buffer; pageCount: number; normalizedState: PdfAnnotationsState }> {
  const srcDoc = await PDFDocument.load(originalBuffer, { ignoreEncryption: true });
  const srcPageCount = srcDoc.getPageCount();
  const state = normalizePdfAnnotations(rawState, srcPageCount);

  const outDoc = await PDFDocument.create();
  const fontRegular = await outDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);

  const copyIndices = state.pages.map((p) => p.originalPageIndex);
  const copiedPages = await outDoc.copyPages(srcDoc, copyIndices);

  copiedPages.forEach((page, outIdx) => {
    const directive = state.pages[outIdx];
    outDoc.addPage(page);

    if (directive.rotation) {
      const currentAngle = page.getRotation().angle;
      page.setRotation(degrees((currentAngle + directive.rotation) % 360));
    }

    const { width: pageW, height: pageH } = page.getSize();

    // Find annotations anchored to this output page's originalPageIndex
    const pageItems = state.items.filter((it) => it.pageIndex === directive.originalPageIndex);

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
          borderColor: parseHexToRgb(item.color || '#2563EB', [0.15, 0.39, 0.92]),
          borderWidth: item.strokeWidth ?? 2,
          opacity: 0,
          borderOpacity: item.opacity ?? 0.9,
        });
      } else if (item.type === 'text') {
        const textVal = sanitizeWinAnsiText(item.text || '');
        if (!textVal.trim()) continue;
        const size = item.fontSize ?? 14;
        const chosenFont = item.fontWeight === 'bold' ? fontBold : fontRegular;
        const textColor = parseHexToRgb(item.color || '#0F172A', [0.06, 0.09, 0.16]);
        const lines = textVal.split('\n');
        const baseX = item.x * pageW;
        let currentY = pageH - item.y * pageH - size;
        for (const line of lines) {
          page.drawText(line, {
            x: baseX,
            y: currentY,
            size,
            font: chosenFont,
            color: textColor,
          });
          currentY -= size * 1.25;
        }
      } else if (item.type === 'note') {
        const noteText = sanitizeWinAnsiText(item.text || '');
        const pdfX = item.x * pageW;
        const boxW = Math.min(200, Math.max(120, (item.width ?? 0.24) * pageW));
        const lines = noteText ? noteText.split('\n').slice(0, 5) : ['Note'];
        const boxH = Math.max(36, lines.length * 12 + 20);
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
          page.drawText(ln.slice(0, 38), {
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
  });

  const pdfBytes = await outDoc.save();
  return {
    buffer: Buffer.from(pdfBytes),
    pageCount: outDoc.getPageCount(),
    normalizedState: state,
  };
}
