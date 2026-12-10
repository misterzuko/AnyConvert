import { PDFDocument, rgb, type PDFPage } from 'pdf-lib';
import { createYieldController } from '../../shared/yieldToMain';
import type {
  DocxAlignment,
  DocxBlock,
  DocxPageSetup,
  DocxRun,
  DocxTableRow,
} from '../shared/docxParser';
import {
  makeEncodableText,
  PdfFontResolver,
  type EmbeddedFontEntry,
} from './docxFontRegistry';

export type DocxPdfPageSize = 'auto' | 'a4' | 'letter';
export type DocxPdfQuality = 'standard' | 'high' | 'lossless';
export type DocxPdfOutputMode = 'vector' | 'visual';

export interface DocxFallbackPdfOptions {
  pageSize?: DocxPdfPageSize;
  preservePageBreaks?: boolean;
  pageSetup?: DocxPageSetup;
  preloadedFonts?: Record<string, Uint8Array>;
}

const PAGE_DIMENSIONS: Record<'a4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

interface StyledToken {
  text: string;
  isSpace: boolean;
  isNewline: boolean;
  entry: EmbeddedFontEntry;
  fontSize: number;
  color: ReturnType<typeof rgb>;
  underline: boolean;
  strike: boolean;
  width: number;
}

interface WrappedStyledLine {
  tokens: StyledToken[];
  width: number;
  maxFontSize: number;
}

function hexToPdfRgb(hex: string | undefined, fallback: ReturnType<typeof rgb>) {
  if (!hex || !/^[0-9A-Fa-f]{6}$/.test(hex)) return fallback;
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

async function wrapRunsToStyledLines(
  runs: readonly DocxRun[],
  resolver: PdfFontResolver,
  defaultFontSize: number,
  maxWidth: number,
  defaultColor: ReturnType<typeof rgb>,
  forceBold = false,
  forceItalic = false,
): Promise<WrappedStyledLine[]> {
  const tokens: StyledToken[] = [];

  for (const run of runs) {
    if (!run.text) continue;
    const isCode = Boolean(run.code);
    const fontFamily = isCode ? 'Courier New' : run.fontFamily;
    const entry = await resolver.resolveFont(
      fontFamily,
      forceBold || run.bold,
      forceItalic || run.italic,
    );
    const fontSize = run.fontSizePt && run.fontSizePt > 4 ? run.fontSizePt : defaultFontSize;
    const color = run.linkUrl
      ? rgb(0.15, 0.39, 0.92)
      : hexToPdfRgb(run.color, defaultColor);

    const safe = makeEncodableText(entry, run.text);
    const parts = safe.split(/(\n|[ \t]+)/);

    for (const part of parts) {
      if (!part) continue;
      if (part === '\n') {
        tokens.push({
          text: '',
          isSpace: false,
          isNewline: true,
          entry,
          fontSize,
          color,
          underline: false,
          strike: false,
          width: 0,
        });
        continue;
      }

      const isSpace = /^[ \t]+$/.test(part);
      const normalizedPart = isSpace ? ' ' : part;
      const width = entry.font.widthOfTextAtSize(normalizedPart, fontSize);
      tokens.push({
        text: normalizedPart,
        isSpace,
        isNewline: false,
        entry,
        fontSize,
        color,
        underline: Boolean(run.underline || run.linkUrl),
        strike: Boolean(run.strike),
        width,
      });
    }
  }

  const lines: WrappedStyledLine[] = [];
  let current: StyledToken[] = [];
  let currentWidth = 0;

  const flushLine = () => {
    while (current.length > 0 && current[current.length - 1].isSpace) {
      currentWidth -= current.pop()!.width;
    }
    const maxFontSize =
      current.length > 0
        ? Math.max(...current.map((t) => t.fontSize))
        : defaultFontSize;
    lines.push({
      tokens: current,
      width: Math.max(0, currentWidth),
      maxFontSize,
    });
    current = [];
    currentWidth = 0;
  };

  for (const token of tokens) {
    if (token.isNewline) {
      flushLine();
      continue;
    }

    if (token.isSpace && current.length === 0) {
      continue;
    }

    if (currentWidth + token.width <= maxWidth) {
      current.push(token);
      currentWidth += token.width;
      continue;
    }

    if (token.isSpace) {
      flushLine();
      continue;
    }

    if (current.length > 0) {
      flushLine();
    }

    // Break an oversized single word across characters
    if (token.width > maxWidth && maxWidth > 12) {
      let chunk = '';
      for (const ch of token.text) {
        const cand = chunk + ch;
        const w = token.entry.font.widthOfTextAtSize(cand, token.fontSize);
        if (w <= maxWidth) {
          chunk = cand;
        } else {
          if (chunk) {
            const cw = token.entry.font.widthOfTextAtSize(chunk, token.fontSize);
            lines.push({
              tokens: [{ ...token, text: chunk, width: cw }],
              width: cw,
              maxFontSize: token.fontSize,
            });
          }
          chunk = ch;
        }
      }
      if (chunk) {
        const cw = token.entry.font.widthOfTextAtSize(chunk, token.fontSize);
        current = [{ ...token, text: chunk, width: cw }];
        currentWidth = cw;
      }
    } else {
      current = [token];
      currentWidth = token.width;
    }
  }

  if (current.length > 0 || lines.length === 0) {
    flushLine();
  }

  return lines;
}

function drawStyledLine(
  page: PDFPage,
  line: WrappedStyledLine,
  boxX: number,
  boxWidth: number,
  baselineY: number,
  alignment?: DocxAlignment,
): void {
  let cursorX = boxX;
  if (alignment === 'center') {
    cursorX = boxX + Math.max(0, (boxWidth - line.width) / 2);
  } else if (alignment === 'right') {
    cursorX = boxX + Math.max(0, boxWidth - line.width);
  }

  for (const tok of line.tokens) {
    if (tok.text && (!tok.isSpace || tok.underline || tok.strike)) {
      if (!tok.isSpace) {
        page.drawText(tok.text, {
          x: cursorX,
          y: baselineY,
          size: tok.fontSize,
          font: tok.entry.font,
          color: tok.color,
        });
      }
      if (tok.underline) {
        page.drawLine({
          start: { x: cursorX, y: baselineY - 1.5 },
          end: { x: cursorX + tok.width, y: baselineY - 1.5 },
          thickness: Math.max(0.5, tok.fontSize * 0.06),
          color: tok.color,
        });
      }
      if (tok.strike) {
        page.drawLine({
          start: { x: cursorX, y: baselineY + tok.fontSize * 0.3 },
          end: { x: cursorX + tok.width, y: baselineY + tok.fontSize * 0.3 },
          thickness: Math.max(0.5, tok.fontSize * 0.06),
          color: tok.color,
        });
      }
    }
    cursorX += tok.width;
  }
}

function computeTableColWidths(
  block: Extract<DocxBlock, { type: 'table' }>,
  contentWidth: number,
): number[] {
  if (block.colWidthsPt && block.colWidthsPt.length > 0) {
    const sum = block.colWidthsPt.reduce((s, w) => s + w, 0) || 1;
    const scale = contentWidth / sum;
    return block.colWidthsPt.map((w) => Math.max(24, w * scale));
  }

  const colCount = Math.max(1, ...block.rows.map((r) => r.length));
  const rawWeights = new Array<number>(colCount).fill(32);
  for (const row of block.rows.slice(0, 40)) {
    for (let c = 0; c < colCount; c++) {
      const text = (row[c] ?? '').trim();
      const weight = Math.min(180, Math.max(32, text.length * 5.2 + 18));
      if (weight > rawWeights[c]) rawWeights[c] = weight;
    }
  }
  const total = rawWeights.reduce((s, w) => s + w, 0) || contentWidth;
  return rawWeights.map((w) => (w / total) * contentWidth);
}

/**
 * Pure CPU fallback renderer converting parsed DOCX blocks into PDF bytes via
 * `pdf-lib` + `@pdf-lib/fontkit` (Unicode support, mixed runs, proportional tables).
 */
export async function renderDocxBlocksToPdfBytesCore(
  blocks: DocxBlock[],
  options: DocxFallbackPdfOptions = {},
  signal?: AbortSignal,
): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  const preservePageBreaks = options.preservePageBreaks ?? true;

  let pageWidth: number;
  let pageHeight: number;
  let marginLeft = 54;
  let marginRight = 54;
  let marginTop = 56;
  let marginBottom = 56;

  if (options.pageSize === 'letter') {
    [pageWidth, pageHeight] = PAGE_DIMENSIONS.letter;
  } else if (options.pageSize === 'a4') {
    [pageWidth, pageHeight] = PAGE_DIMENSIONS.a4;
  } else if (options.pageSetup) {
    pageWidth = options.pageSetup.widthPt;
    pageHeight = options.pageSetup.heightPt;
    marginLeft = Math.max(24, Math.min(110, options.pageSetup.marginsPt.left));
    marginRight = Math.max(24, Math.min(110, options.pageSetup.marginsPt.right));
    marginTop = Math.max(24, Math.min(110, options.pageSetup.marginsPt.top));
    marginBottom = Math.max(24, Math.min(110, options.pageSetup.marginsPt.bottom));
  } else {
    [pageWidth, pageHeight] = PAGE_DIMENSIONS.a4;
  }

  const contentWidth = Math.max(120, pageWidth - marginLeft - marginRight);

  const pdfDoc = await PDFDocument.create();
  const resolver = new PdfFontResolver(pdfDoc, options.preloadedFonts);

  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - marginTop;
  let orderedCounter = 0;

  const ensureSpace = (neededHeight: number): boolean => {
    if (cursorY - neededHeight < marginBottom) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - marginTop;
      return true;
    }
    return false;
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
      if (preservePageBreaks && cursorY < pageHeight - marginTop) {
        page = pdfDoc.addPage([pageWidth, pageHeight]);
        cursorY = pageHeight - marginTop;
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
      const baseSize = sizeMap[block.level] ?? 12;
      const lines = await wrapRunsToStyledLines(
        block.runs,
        resolver,
        baseSize,
        contentWidth,
        textColor,
        true,
      );

      cursorY -= block.spaceBeforePt ?? (block.level === 1 ? 4 : 8);
      for (const line of lines) {
        const lh = line.maxFontSize * 1.35;
        ensureSpace(lh);
        drawStyledLine(
          page,
          line,
          marginLeft,
          contentWidth,
          cursorY - line.maxFontSize,
          block.alignment,
        );
        cursorY -= lh;
      }
      cursorY -= block.spaceAfterPt ?? 6;
      await yieldIfNeeded();
      continue;
    }

    if (block.type === 'paragraph') {
      const baseSize = 10.5;
      const leftIndent = Math.min(contentWidth * 0.4, block.leftIndentPt ?? 0);
      const availW = Math.max(40, contentWidth - leftIndent);
      const lines = await wrapRunsToStyledLines(
        block.runs,
        resolver,
        baseSize,
        availW,
        textColor,
      );

      cursorY -= block.spaceBeforePt ?? 0;
      const lineMult = block.lineSpacingMultiplier
        ? Math.max(1.15, Math.min(2, block.lineSpacingMultiplier * 1.25))
        : 1.45;

      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx];
        const firstIndent = idx === 0 ? (block.firstLineIndentPt ?? 0) : 0;
        const lh = line.maxFontSize * lineMult;
        ensureSpace(lh);
        drawStyledLine(
          page,
          line,
          marginLeft + leftIndent + firstIndent,
          availW - firstIndent,
          cursorY - line.maxFontSize,
          block.alignment,
        );
        cursorY -= lh;
      }
      cursorY -= block.spaceAfterPt ?? 7;
      await yieldIfNeeded();
      continue;
    }

    if (block.type === 'blockquote') {
      const baseSize = 10.5;
      const indent = 16;
      const lines = await wrapRunsToStyledLines(
        block.runs,
        resolver,
        baseSize,
        contentWidth - indent,
        mutedColor,
        false,
        true,
      );
      for (const line of lines) {
        const lh = line.maxFontSize * 1.45;
        ensureSpace(lh);
        page.drawRectangle({
          x: marginLeft + 4,
          y: cursorY - lh + 2,
          width: 2.5,
          height: lh,
          color: accentColor,
        });
        drawStyledLine(
          page,
          line,
          marginLeft + indent,
          contentWidth - indent,
          cursorY - line.maxFontSize,
          block.alignment,
        );
        cursorY -= lh;
      }
      cursorY -= 7;
      await yieldIfNeeded();
      continue;
    }

    if (block.type === 'list-item') {
      const baseSize = 10.5;
      const indent = 14 + block.level * 14;
      const marker = block.ordered ? `${++orderedCounter}.` : '•';
      const markerEntry = await resolver.resolveFont(undefined, true, false);
      const safeMarker = makeEncodableText(markerEntry, marker);
      const availW = Math.max(40, contentWidth - indent - 14);
      const lines = await wrapRunsToStyledLines(
        block.runs,
        resolver,
        baseSize,
        availW,
        textColor,
      );

      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx];
        const lh = line.maxFontSize * 1.45;
        ensureSpace(lh);
        if (idx === 0) {
          page.drawText(safeMarker, {
            x: marginLeft + indent - 10,
            y: cursorY - line.maxFontSize,
            size: baseSize,
            font: markerEntry.font,
            color: textColor,
          });
        }
        drawStyledLine(
          page,
          line,
          marginLeft + indent + 4,
          availW,
          cursorY - line.maxFontSize,
          block.alignment,
        );
        cursorY -= lh;
      }
      cursorY -= 3;
      await yieldIfNeeded();
      continue;
    }

    if (block.type === 'table') {
      const fontSize = 9.5;
      const cellPad = 5;
      const colWidths = computeTableColWidths(block, contentWidth);

      const structuredRows: DocxTableRow[] =
        block.structuredRows && block.structuredRows.length > 0
          ? block.structuredRows
          : block.rows.map((r, rIdx) => ({
              isHeader: rIdx === 0,
              cells: r.map((text) => ({
                paragraphs: [{ runs: [{ text }] }],
                isHeader: rIdx === 0,
              })),
            }));

      const headerRows = structuredRows.filter((r) => r.isHeader);

      const renderStructuredRow = async (
        row: DocxTableRow,
        rowIdx: number,
        allowPageRepeat: boolean,
      ) => {
        const cellEntries: Array<{
          x: number;
          w: number;
          bgHex?: string;
          skipDraw: boolean;
          wrappedParas: WrappedStyledLine[][];
          totalHeight: number;
        }> = [];

        let colIdx = 0;
        for (const cell of row.cells) {
          const span = Math.max(1, cell.colSpan ?? 1);
          const cellW = colWidths
            .slice(colIdx, colIdx + span)
            .reduce((s, w) => s + w, 0) || colWidths[colIdx] || 40;
          const cellX =
            marginLeft + colWidths.slice(0, colIdx).reduce((s, w) => s + w, 0);

          const innerW = Math.max(16, cellW - cellPad * 2);
          const wrappedParas: WrappedStyledLine[][] = [];
          let contentH = 0;

          if (!cell.vMergedContinuation) {
            for (const para of cell.paragraphs) {
              const lines = await wrapRunsToStyledLines(
                para.runs,
                resolver,
                fontSize,
                innerW,
                textColor,
                Boolean(row.isHeader || cell.isHeader),
              );
              wrappedParas.push(lines);
              for (const line of lines) {
                contentH += line.maxFontSize * 1.35;
              }
            }
          }

          const totalH = Math.max(fontSize * 1.35 + cellPad * 2, contentH + cellPad * 2);
          cellEntries.push({
            x: cellX,
            w: cellW,
            bgHex: cell.backgroundColor,
            skipDraw: Boolean(cell.vMergedContinuation),
            wrappedParas,
            totalHeight: totalH,
          });
          colIdx += span;
        }

        const rowHeight = Math.max(
          fontSize * 1.35 + cellPad * 2,
          ...cellEntries.map((c) => c.totalHeight),
        );

        const brokePage = ensureSpace(rowHeight);
        if (brokePage && allowPageRepeat && !row.isHeader && headerRows.length > 0) {
          for (let hIdx = 0; hIdx < headerRows.length; hIdx++) {
            await renderStructuredRow(headerRows[hIdx], hIdx, false);
          }
        }

        const rowBottomY = cursorY - rowHeight;
        for (const entry of cellEntries) {
          const fillColor = entry.bgHex
            ? hexToPdfRgb(entry.bgHex, rgb(0.95, 0.96, 0.99))
            : row.isHeader || rowIdx === 0
              ? rgb(0.95, 0.96, 0.99)
              : undefined;

          page.drawRectangle({
            x: entry.x,
            y: rowBottomY,
            width: entry.w,
            height: rowHeight,
            borderColor,
            borderWidth: 0.75,
            color: fillColor,
          });

          if (!entry.skipDraw) {
            let lineCursorY = cursorY - cellPad;
            for (const paraLines of entry.wrappedParas) {
              for (const line of paraLines) {
                const lh = line.maxFontSize * 1.35;
                drawStyledLine(
                  page,
                  line,
                  entry.x + cellPad,
                  Math.max(12, entry.w - cellPad * 2),
                  lineCursorY - line.maxFontSize,
                );
                lineCursorY -= lh;
              }
            }
          }
        }

        cursorY = rowBottomY;
      };

      for (let rowIdx = 0; rowIdx < structuredRows.length; rowIdx++) {
        await renderStructuredRow(structuredRows[rowIdx], rowIdx, true);
        await yieldIfNeeded();
      }
      cursorY -= 10;
    }

    await yieldIfNeeded();
  }

  const pdfBytes = await pdfDoc.save();
  return { pdfBytes, pageCount: pdfDoc.getPageCount() };
}
