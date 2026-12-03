import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { createYieldController } from '../../shared/yieldToMain';
import type { DocxBlock, DocxRun } from '../shared/docxParser';

export type DocxPdfPageSize = 'auto' | 'a4' | 'letter';
export type DocxPdfQuality = 'standard' | 'high' | 'lossless';

export interface DocxFallbackPdfOptions {
  pageSize?: DocxPdfPageSize;
  preservePageBreaks?: boolean;
}

const PAGE_DIMENSIONS: Record<'a4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const MARGIN_X = 54;
const MARGIN_TOP = 56;
const MARGIN_BOTTOM = 56;

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/\t/g, '    ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?');
}

function wrapTextToLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const safe = sanitizeWinAnsi(text);
  const paragraphs = safe.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = '';
        }
        if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines;
}

function runsToPlainText(runs: DocxRun[]): string {
  return runs.map((r) => r.text).join('');
}

function choosePrimaryFont(
  runs: DocxRun[],
  fonts: {
    regular: PDFFont;
    bold: PDFFont;
    italic: PDFFont;
    boldItalic: PDFFont;
    mono: PDFFont;
  },
): PDFFont {
  const nonEmpty = runs.filter((r) => r.text.trim().length > 0);
  if (nonEmpty.length === 0) return fonts.regular;
  if (nonEmpty.every((r) => r.code)) return fonts.mono;
  const allBold = nonEmpty.every((r) => r.bold);
  const allItalic = nonEmpty.every((r) => r.italic);
  if (allBold && allItalic) return fonts.boldItalic;
  if (allBold) return fonts.bold;
  if (allItalic) return fonts.italic;
  return fonts.regular;
}

/**
 * Pure CPU fallback renderer converting parsed DOCX blocks into PDF bytes via `pdf-lib`.
 */
export async function renderDocxBlocksToPdfBytesCore(
  blocks: DocxBlock[],
  options: DocxFallbackPdfOptions = {},
  signal?: AbortSignal,
): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const resolvedPageSize: 'a4' | 'letter' =
    options.pageSize === 'letter' ? 'letter' : 'a4';
  const preservePageBreaks = options.preservePageBreaks ?? true;
  const [pageWidth, pageHeight] = PAGE_DIMENSIONS[resolvedPageSize];
  const contentWidth = pageWidth - MARGIN_X * 2;

  const pdfDoc = await PDFDocument.create();
  const fonts = {
    regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
    bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    italic: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
    boldItalic: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
    mono: await pdfDoc.embedFont(StandardFonts.Courier),
  };

  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - MARGIN_TOP;
  let orderedCounter = 0;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < MARGIN_BOTTOM) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - MARGIN_TOP;
    }
  };

  const textColor = rgb(0.1, 0.13, 0.19);
  const mutedColor = rgb(0.35, 0.4, 0.48);
  const borderColor = rgb(0.78, 0.82, 0.88);
  const accentColor = rgb(0.22, 0.44, 0.85);
  const yieldIfNeeded = createYieldController(undefined, signal);

  for (const block of blocks) {
    if (block.type !== 'list-item' || !block.ordered) {
      orderedCounter = 0;
    }

    if (block.type === 'page-break') {
      if (preservePageBreaks && cursorY < pageHeight - MARGIN_TOP) {
        page = pdfDoc.addPage([pageWidth, pageHeight]);
        cursorY = pageHeight - MARGIN_TOP;
      }
      await yieldIfNeeded();
      continue;
    }

    if (block.type === 'heading') {
      const sizeMap: Record<number, number> = {
        1: 20,
        2: 16,
        3: 13.5,
        4: 12,
        5: 11,
        6: 10.5,
      };
      const fontSize = sizeMap[block.level] ?? 12;
      const lineHeight = fontSize * 1.35;
      const lines = wrapTextToLines(
        runsToPlainText(block.runs),
        fonts.bold,
        fontSize,
        contentWidth,
      );

      cursorY -= block.level === 1 ? 4 : 8;
      for (const line of lines) {
        ensureSpace(lineHeight);
        if (line) {
          page.drawText(line, {
            x: MARGIN_X,
            y: cursorY - fontSize,
            size: fontSize,
            font: fonts.bold,
            color: textColor,
          });
        }
        cursorY -= lineHeight;
      }
      cursorY -= 6;
      await yieldIfNeeded();
      continue;
    }

    if (block.type === 'paragraph') {
      const fontSize = 10.5;
      const lineHeight = 15.5;
      const font = choosePrimaryFont(block.runs, fonts);
      const lines = wrapTextToLines(
        runsToPlainText(block.runs),
        font,
        fontSize,
        contentWidth,
      );
      for (const line of lines) {
        ensureSpace(lineHeight);
        if (line) {
          page.drawText(line, {
            x: MARGIN_X,
            y: cursorY - fontSize,
            size: fontSize,
            font,
            color: textColor,
          });
        }
        cursorY -= lineHeight;
      }
      cursorY -= 7;
      await yieldIfNeeded();
      continue;
    }

    if (block.type === 'blockquote') {
      const fontSize = 10.5;
      const lineHeight = 15.5;
      const indent = 16;
      const lines = wrapTextToLines(
        runsToPlainText(block.runs),
        fonts.italic,
        fontSize,
        contentWidth - indent,
      );
      for (const line of lines) {
        ensureSpace(lineHeight);
        page.drawRectangle({
          x: MARGIN_X + 4,
          y: cursorY - lineHeight + 2,
          width: 2.5,
          height: lineHeight,
          color: accentColor,
        });
        if (line) {
          page.drawText(line, {
            x: MARGIN_X + indent,
            y: cursorY - fontSize,
            size: fontSize,
            font: fonts.italic,
            color: mutedColor,
          });
        }
        cursorY -= lineHeight;
      }
      cursorY -= 7;
      await yieldIfNeeded();
      continue;
    }

    if (block.type === 'list-item') {
      const fontSize = 10.5;
      const lineHeight = 15.5;
      const indent = 14 + block.level * 14;
      const marker = block.ordered ? `${++orderedCounter}.` : '-';
      const font = choosePrimaryFont(block.runs, fonts);
      const lines = wrapTextToLines(
        runsToPlainText(block.runs),
        font,
        fontSize,
        contentWidth - indent - 14,
      );

      lines.forEach((line, idx) => {
        ensureSpace(lineHeight);
        if (idx === 0) {
          page.drawText(marker, {
            x: MARGIN_X + indent - 10,
            y: cursorY - fontSize,
            size: fontSize,
            font: fonts.bold,
            color: textColor,
          });
        }
        if (line) {
          page.drawText(line, {
            x: MARGIN_X + indent + 4,
            y: cursorY - fontSize,
            size: fontSize,
            font,
            color: textColor,
          });
        }
        cursorY -= lineHeight;
      });
      cursorY -= 3;
      await yieldIfNeeded();
      continue;
    }

    if (block.type === 'table') {
      const fontSize = 9.5;
      const lineHeight = 13.5;
      const cellPad = 5;
      const colCount = Math.max(1, ...block.rows.map((r) => r.length));
      const colWidth = contentWidth / colCount;

      for (let rowIdx = 0; rowIdx < block.rows.length; rowIdx++) {
        const row = block.rows[rowIdx];
        const cellFont = rowIdx === 0 ? fonts.bold : fonts.regular;
        const wrappedCells = Array.from({ length: colCount }, (_, colIdx) =>
          wrapTextToLines(
            row[colIdx] ?? '',
            cellFont,
            fontSize,
            Math.max(20, colWidth - cellPad * 2),
          ),
        );
        const maxLines = Math.max(1, ...wrappedCells.map((c) => c.length));
        const rowHeight = maxLines * lineHeight + cellPad * 2;

        ensureSpace(rowHeight);

        const rowBottomY = cursorY - rowHeight;
        for (let colIdx = 0; colIdx < colCount; colIdx++) {
          const cellX = MARGIN_X + colIdx * colWidth;
          page.drawRectangle({
            x: cellX,
            y: rowBottomY,
            width: colWidth,
            height: rowHeight,
            borderColor,
            borderWidth: 0.75,
            color: rowIdx === 0 ? rgb(0.95, 0.96, 0.99) : undefined,
          });

          const cellLines = wrappedCells[colIdx];
          cellLines.forEach((line, lineIdx) => {
            if (line) {
              page.drawText(line, {
                x: cellX + cellPad,
                y: cursorY - cellPad - fontSize - lineIdx * lineHeight,
                size: fontSize,
                font: cellFont,
                color: textColor,
              });
            }
          });
        }

        cursorY = rowBottomY;
        await yieldIfNeeded();
      }
      cursorY -= 10;
    }

    await yieldIfNeeded();
  }

  const pdfBytes = await pdfDoc.save();
  return { pdfBytes, pageCount: pdfDoc.getPageCount() };
}
