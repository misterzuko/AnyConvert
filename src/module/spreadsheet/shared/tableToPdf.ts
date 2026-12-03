import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { createYieldController, throwIfAborted } from '../../shared/yieldToMain';
import type { ProgressCallback } from '../../types';

export type TablePdfPageSize = 'a4' | 'letter';
export type TablePdfOrientation = 'auto' | 'portrait' | 'landscape';

export interface TableSheetInput {
  title?: string;
  rows: string[][];
}

export interface TableToPdfOptions {
  pageSize?: TablePdfPageSize;
  orientation?: TablePdfOrientation;
  showGridlines?: boolean;
  showSheetTitles?: boolean;
}

const PAGE_DIMENSIONS: Record<TablePdfPageSize, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const MARGIN_X = 32;
const MARGIN_Y = 36;
const CELL_PAD_X = 5;
const CELL_PAD_Y = 4;

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/\t/g, '  ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?');
}

function wrapCellText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const safe = sanitizeWinAnsi(text);
  if (!safe) return [''];
  const result: string[] = [];

  for (const rawLine of safe.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      result.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          result.push(current);
          current = '';
        }
        if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) result.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) result.push(current);
  }

  return result.length > 0 ? result : [''];
}

function computeColumnWidths(
  rows: string[][],
  font: PDFFont,
  boldFont: PDFFont,
  fontSize: number,
  printableWidth: number,
): number[] {
  const colCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (colCount === 0) return [];

  const sampleRows = rows.slice(0, 60);
  const rawWidths = new Array<number>(colCount).fill(36);

  for (let c = 0; c < colCount; c++) {
    let maxW = 36;
    for (let r = 0; r < sampleRows.length; r++) {
      const cell = sanitizeWinAnsi(sampleRows[r]?.[c] ?? '');
      const f = r === 0 ? boldFont : font;
      const measured = f.widthOfTextAtSize(cell.slice(0, 48), fontSize) + CELL_PAD_X * 2 + 4;
      if (measured > maxW) maxW = measured;
    }
    rawWidths[c] = Math.min(200, Math.max(32, maxW));
  }

  const totalRaw = rawWidths.reduce((sum, w) => sum + w, 0);
  if (totalRaw <= 0) {
    return new Array<number>(colCount).fill(printableWidth / colCount);
  }

  const scale = printableWidth / totalRaw;
  const scaled = rawWidths.map((w) => Math.max(22, w * scale));
  const scaledSum = scaled.reduce((sum, w) => sum + w, 0);
  // Adjust slight rounding or minimum-clamping drift so table fits printableWidth exactly
  const normFactor = printableWidth / scaledSum;
  return scaled.map((w) => w * normFactor);
}

function resolvePageDimensions(
  sheets: readonly TableSheetInput[],
  pageSize: TablePdfPageSize,
  orientation: TablePdfOrientation,
): [number, number] {
  const [portraitW, portraitH] = PAGE_DIMENSIONS[pageSize];
  if (orientation === 'portrait') return [portraitW, portraitH];
  if (orientation === 'landscape') return [portraitH, portraitW];

  const maxCols = sheets.reduce(
    (max, sheet) =>
      Math.max(
        max,
        sheet.rows.reduce((m, row) => Math.max(m, row.length), 0),
      ),
    0,
  );
  return maxCols > 5 ? [portraitH, portraitW] : [portraitW, portraitH];
}

/**
 * Render one or more tabular sheets into a paginated PDF document via `pdf-lib`.
 */
export async function renderTablesToPdfBytes(
  sheets: readonly TableSheetInput[],
  options: TableToPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const pageSize: TablePdfPageSize = options.pageSize ?? 'a4';
  const orientation: TablePdfOrientation = options.orientation ?? 'auto';
  const showGridlines = options.showGridlines ?? true;
  const showSheetTitles = options.showSheetTitles ?? sheets.length > 1;

  const [pageWidth, pageHeight] = resolvePageDimensions(
    sheets,
    pageSize,
    orientation,
  );
  const printableWidth = pageWidth - MARGIN_X * 2;

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const headerBg = rgb(0.91, 0.94, 0.99);
  const stripeBg = rgb(0.98, 0.99, 1);
  const borderColor = rgb(0.8, 0.84, 0.9);
  const textColor = rgb(0.1, 0.13, 0.19);
  const titleColor = rgb(0.12, 0.25, 0.55);

  const totalRows = Math.max(
    1,
    sheets.reduce((sum, s) => sum + s.rows.length, 0),
  );
  let processedRows = 0;
  const yieldIfNeeded = createYieldController(undefined, signal);

  let page: PDFPage | null = null;
  let cursorY = pageHeight - MARGIN_Y;

  const startNewPage = () => {
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    cursorY = pageHeight - MARGIN_Y;
    return page;
  };

  for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
    const sheet = sheets[sIdx];
    if (sheet.rows.length === 0) continue;

    if (!page || sIdx > 0) {
      startNewPage();
    }

    const colCount = sheet.rows.reduce((max, r) => Math.max(max, r.length), 0);
    const fontSize = colCount > 12 ? 7 : colCount > 8 ? 8 : 9;
    const lineHeight = fontSize * 1.3;
    const colWidths = computeColumnWidths(
      sheet.rows,
      font,
      boldFont,
      fontSize,
      printableWidth,
    );

    if (showSheetTitles && sheet.title) {
      const titleFontSize = 12;
      const titleText = sanitizeWinAnsi(sheet.title);
      page!.drawText(titleText, {
        x: MARGIN_X,
        y: cursorY - titleFontSize,
        size: titleFontSize,
        font: boldFont,
        color: titleColor,
      });
      cursorY -= titleFontSize + 12;
    }

    const drawRow = (
      rowCells: readonly string[],
      isHeader: boolean,
      isStriped: boolean,
    ): boolean => {
      const cellLines = colWidths.map((width, colIdx) => {
        const innerW = Math.max(10, width - CELL_PAD_X * 2);
        return wrapCellText(
          rowCells[colIdx] ?? '',
          isHeader ? boldFont : font,
          fontSize,
          innerW,
        );
      });
      const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
      const rowHeight = maxLines * lineHeight + CELL_PAD_Y * 2;

      if (cursorY - rowHeight < MARGIN_Y) {
        return false;
      }

      const rowBottomY = cursorY - rowHeight;

      if (isHeader) {
        page!.drawRectangle({
          x: MARGIN_X,
          y: rowBottomY,
          width: printableWidth,
          height: rowHeight,
          color: headerBg,
        });
      } else if (isStriped) {
        page!.drawRectangle({
          x: MARGIN_X,
          y: rowBottomY,
          width: printableWidth,
          height: rowHeight,
          color: stripeBg,
        });
      }

      let x = MARGIN_X;
      for (let c = 0; c < colWidths.length; c++) {
        const w = colWidths[c];
        const lines = cellLines[c];
        const cellFont = isHeader ? boldFont : font;

        for (let l = 0; l < lines.length; l++) {
          const line = lines[l];
          if (line) {
            page!.drawText(line, {
              x: x + CELL_PAD_X,
              y: cursorY - CELL_PAD_Y - fontSize - l * lineHeight + 1.5,
              size: fontSize,
              font: cellFont,
              color: textColor,
            });
          }
        }

        if (showGridlines) {
          page!.drawRectangle({
            x,
            y: rowBottomY,
            width: w,
            height: rowHeight,
            borderColor,
            borderWidth: isHeader ? 0.8 : 0.45,
          });
        }
        x += w;
      }

      cursorY = rowBottomY;
      return true;
    };

    const headerRow = sheet.rows[0] ?? [];
    drawRow(headerRow, true, false);
    processedRows++;

    for (let r = 1; r < sheet.rows.length; r++) {
      throwIfAborted(signal);
      const row = sheet.rows[r];
      const drawn = drawRow(row, false, r % 2 === 0);
      if (!drawn) {
        startNewPage();
        drawRow(headerRow, true, false);
        drawRow(row, false, r % 2 === 0);
      }

      processedRows++;
      if (processedRows % 25 === 0) {
        onProgress?.({
          phase: 'processing',
          current: processedRows,
          total: totalRows,
          percent: Math.round(25 + (processedRows / totalRows) * 65),
        });
        await yieldIfNeeded();
      }
    }
  }

  onProgress?.({
    phase: 'finalizing',
    current: totalRows,
    total: totalRows,
    percent: 95,
  });

  const pdfBytes = await pdfDoc.save();
  return {
    pdfBytes,
    pageCount: pdfDoc.getPageCount(),
  };
}
