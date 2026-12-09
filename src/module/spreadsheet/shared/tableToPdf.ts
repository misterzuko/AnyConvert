import {
  lineTo,
  moveTo,
  PDFDocument,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setLineWidth,
  setStrokingColor,
  StandardFonts,
  stroke,
  type PDFFont,
  type PDFOperator,
  type PDFPage,
} from 'pdf-lib';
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

const NEEDS_SANITIZE_RE = /[\t\u00A0\u2013\u2014\u2018\u2019\u201C\u201D\u2026]|[^\x20-\x7E\n]/;

function sanitizeWinAnsi(text: string): string {
  if (!text || !NEEDS_SANITIZE_RE.test(text)) {
    return text;
  }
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

/**
 * Precompute single-character widths for WinAnsi codes (0..255) at `fontSize`
 * so text wrapping runs in O(N) typed-array additions instead of O(W²)
 * `font.widthOfTextAtSize` glyph allocations.
 */
function buildWinAnsiWidthTable(font: PDFFont, fontSize: number): Float32Array {
  const table = new Float32Array(256);
  const fallbackWidth = font.widthOfTextAtSize('?', fontSize);
  table.fill(fallbackWidth);
  for (let code = 32; code <= 126; code++) {
    table[code] = font.widthOfTextAtSize(String.fromCharCode(code), fontSize);
  }
  for (let code = 160; code <= 255; code++) {
    table[code] = font.widthOfTextAtSize(String.fromCharCode(code), fontSize);
  }
  return table;
}

function measureFast(text: string, widthTable: Float32Array): number {
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    w += code < 256 ? widthTable[code] : widthTable[63];
  }
  return w;
}

function wrapCellText(
  text: string,
  widthTable: Float32Array,
  maxWidth: number,
): string[] {
  const safe = sanitizeWinAnsi(text);
  if (!safe) return [''];

  // Fast path: single-line text that fits within maxWidth without wrapping
  if (safe.indexOf('\n') === -1) {
    const trimmed = safe.trim();
    if (!trimmed) return [''];
    if (measureFast(trimmed, widthTable) <= maxWidth) {
      return [trimmed];
    }
  }

  const spaceWidth = widthTable[32];
  const result: string[] = [];
  const rawLines = safe.split('\n');

  for (let li = 0; li < rawLines.length; li++) {
    const trimmed = rawLines[li].trim();
    if (!trimmed) {
      result.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = '';
    let currentWidth = 0;

    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const wordWidth = measureFast(word, widthTable);
      const nextWidth = current ? currentWidth + spaceWidth + wordWidth : wordWidth;

      if (nextWidth <= maxWidth) {
        current = current ? `${current} ${word}` : word;
        currentWidth = nextWidth;
      } else {
        if (current) {
          result.push(current);
          current = '';
          currentWidth = 0;
        }
        if (wordWidth > maxWidth) {
          let chunk = '';
          let chunkWidth = 0;
          for (let ci = 0; ci < word.length; ci++) {
            const code = word.charCodeAt(ci);
            const chWidth = code < 256 ? widthTable[code] : widthTable[63];
            if (chunkWidth + chWidth <= maxWidth) {
              chunk += word[ci];
              chunkWidth += chWidth;
            } else {
              if (chunk) result.push(chunk);
              chunk = word[ci];
              chunkWidth = chWidth;
            }
          }
          current = chunk;
          currentWidth = chunkWidth;
        } else {
          current = word;
          currentWidth = wordWidth;
        }
      }
    }
    if (current) result.push(current);
  }

  return result.length > 0 ? result : [''];
}

function computeColumnWidths(
  rows: string[][],
  regularWidths: Float32Array,
  boldWidths: Float32Array,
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
      const table = r === 0 ? boldWidths : regularWidths;
      const measured = measureFast(cell.slice(0, 48), table) + CELL_PAD_X * 2 + 4;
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

interface MeasuredRow {
  cellLines: string[][];
  rowHeight: number;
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

  // Cache WinAnsi width tables per fontSize (at most 3 sizes: 7, 8, 9)
  const regularTableCache = new Map<number, Float32Array>();
  const boldTableCache = new Map<number, Float32Array>();
  const getWidthTables = (size: number) => {
    let reg = regularTableCache.get(size);
    let bold = boldTableCache.get(size);
    if (!reg) {
      reg = buildWinAnsiWidthTable(font, size);
      regularTableCache.set(size, reg);
    }
    if (!bold) {
      bold = buildWinAnsiWidthTable(boldFont, size);
      boldTableCache.set(size, bold);
    }
    return { reg, bold };
  };

  const totalRows = Math.max(
    1,
    sheets.reduce((sum, s) => sum + s.rows.length, 0),
  );
  let processedRows = 0;
  const yieldIfNeeded = createYieldController(undefined, signal);

  let page: PDFPage | null = null;
  let cursorY = pageHeight - MARGIN_Y;

  // Track page-level gridline coordinates so borders are drawn in a single
  // batched PDF stroke path per page instead of rows*cols drawRectangle calls.
  let activeColWidths: number[] = [];
  let gridTopY: number | null = null;
  let gridRowBottomYs: number[] = [];
  let gridHeaderBottomY: number | null = null;

  const flushPageGridlines = () => {
    if (
      !showGridlines ||
      !page ||
      gridTopY === null ||
      gridRowBottomYs.length === 0 ||
      activeColWidths.length === 0
    ) {
      gridTopY = null;
      gridRowBottomYs = [];
      gridHeaderBottomY = null;
      return;
    }

    const bottomY = gridRowBottomYs[gridRowBottomYs.length - 1];
    const rightX = MARGIN_X + printableWidth;
    const ops: PDFOperator[] = [
      pushGraphicsState(),
      setStrokingColor(borderColor),
      setLineWidth(0.45),
      // Top horizontal border
      moveTo(MARGIN_X, gridTopY),
      lineTo(rightX, gridTopY),
    ];

    for (let i = 0; i < gridRowBottomYs.length; i++) {
      const y = gridRowBottomYs[i];
      ops.push(moveTo(MARGIN_X, y), lineTo(rightX, y));
    }

    let x = MARGIN_X;
    ops.push(moveTo(x, gridTopY), lineTo(x, bottomY));
    for (let c = 0; c < activeColWidths.length; c++) {
      x += activeColWidths[c];
      ops.push(moveTo(x, gridTopY), lineTo(x, bottomY));
    }
    ops.push(stroke());

    if (gridHeaderBottomY !== null) {
      ops.push(
        setLineWidth(0.8),
        moveTo(MARGIN_X, gridHeaderBottomY),
        lineTo(rightX, gridHeaderBottomY),
        stroke(),
      );
    }

    ops.push(popGraphicsState());
    page.pushOperators(...ops);

    gridTopY = null;
    gridRowBottomYs = [];
    gridHeaderBottomY = null;
  };

  const startNewPage = () => {
    flushPageGridlines();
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
    const { reg: regularWidths, bold: boldWidths } = getWidthTables(fontSize);
    const colWidths = computeColumnWidths(
      sheet.rows,
      regularWidths,
      boldWidths,
      printableWidth,
    );
    activeColWidths = colWidths;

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

    const innerWidths = colWidths.map((w) => Math.max(10, w - CELL_PAD_X * 2));

    const measureRow = (
      rowCells: readonly string[],
      isHeader: boolean,
    ): MeasuredRow => {
      const table = isHeader ? boldWidths : regularWidths;
      const cellLines = new Array<string[]>(colWidths.length);
      let maxLines = 1;
      for (let c = 0; c < colWidths.length; c++) {
        const lines = wrapCellText(rowCells[c] ?? '', table, innerWidths[c]);
        cellLines[c] = lines;
        if (lines.length > maxLines) maxLines = lines.length;
      }
      return {
        cellLines,
        rowHeight: maxLines * lineHeight + CELL_PAD_Y * 2,
      };
    };

    const drawMeasuredRow = (
      measured: MeasuredRow,
      isHeader: boolean,
      isStriped: boolean,
    ): boolean => {
      const { cellLines, rowHeight } = measured;
      if (cursorY - rowHeight < MARGIN_Y) {
        return false;
      }

      const rowBottomY = cursorY - rowHeight;

      if (gridTopY === null) {
        gridTopY = cursorY;
      }
      gridRowBottomYs.push(rowBottomY);
      if (isHeader) {
        gridHeaderBottomY = rowBottomY;
      }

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

      const cellFont = isHeader ? boldFont : font;
      let x = MARGIN_X;
      for (let c = 0; c < colWidths.length; c++) {
        const lines = cellLines[c];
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
        x += colWidths[c];
      }

      cursorY = rowBottomY;
      return true;
    };

    // Measure header row ONCE per sheet and reuse across all page breaks
    const headerRow = sheet.rows[0] ?? [];
    const measuredHeader = measureRow(headerRow, true);
    drawMeasuredRow(measuredHeader, true, false);
    processedRows++;

    for (let r = 1; r < sheet.rows.length; r++) {
      throwIfAborted(signal);
      const row = sheet.rows[r];
      const isStriped = r % 2 === 0;
      const measured = measureRow(row, false);
      const drawn = drawMeasuredRow(measured, false, isStriped);
      if (!drawn) {
        startNewPage();
        drawMeasuredRow(measuredHeader, true, false);
        drawMeasuredRow(measured, false, isStriped);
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

    flushPageGridlines();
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
