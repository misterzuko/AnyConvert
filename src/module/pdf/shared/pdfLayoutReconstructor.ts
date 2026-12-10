import type {
  McidSemanticInfo,
  PdfLinkBox,
} from './pdfStructTreeMapper';
import { findMatchingLinkUrl } from './pdfStructTreeMapper';
import type {
  PdfExtractedImage,
  PdfFilledRect,
  PdfPageGraphics,
  PdfVectorLine,
} from './pdfOperatorExtractor';

export type TextAlignment = 'left' | 'center' | 'right' | 'justify';

export interface TextSpan {
  text: string;
  bold: boolean;
  italic: boolean;
  underline?: boolean;
  strike?: boolean;
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  linkUrl?: string;
}

export interface ParagraphLayoutMeta {
  alignment?: TextAlignment;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  firstLineIndentPt?: number;
  leftIndentPt?: number;
  lineSpacingMultiplier?: number;
}

export interface ExtractedTableBorderEdge {
  color?: string;
  sizePt?: number;
}

export interface ExtractedTableCell {
  blocks: ExtractedBlock[];
  colSpan?: number;
  rowSpan?: number;
  isHeader?: boolean;
  backgroundColor?: string;
  widthRatio?: number;
  borders?: {
    top?: ExtractedTableBorderEdge | null;
    right?: ExtractedTableBorderEdge | null;
    bottom?: ExtractedTableBorderEdge | null;
    left?: ExtractedTableBorderEdge | null;
  };
}

export interface ExtractedTableRow {
  cells: ExtractedTableCell[];
  isHeader?: boolean;
}

export type ExtractedBlock =
  | ({
      type: 'heading';
      level: 1 | 2 | 3;
      text: string;
      spans: TextSpan[];
    } & ParagraphLayoutMeta)
  | ({
      type: 'list-item';
      ordered: boolean;
      marker: string;
      level?: number;
      text: string;
      spans: TextSpan[];
    } & ParagraphLayoutMeta)
  | ({
      type: 'paragraph';
      text: string;
      spans: TextSpan[];
    } & ParagraphLayoutMeta)
  | {
      type: 'table';
      text: string;
      rows: ExtractedTableRow[];
      columnWidths?: number[];
      borderless?: boolean;
    }
  | {
      type: 'image';
      text: string;
      pngBytes: Uint8Array;
      widthPt: number;
      heightPt: number;
      alignment?: TextAlignment;
    };

export interface PositionedItem {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  fontFamily?: string;
  bold: boolean;
  italic: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  linkUrl?: string;
  mcidInfo?: McidSemanticInfo;
}

export interface VisualLine {
  y: number;
  minX: number;
  maxX: number;
  fontSize: number;
  text: string;
  spans: TextSpan[];
  isMostlyBold: boolean;
  mcidHeadingLevel?: 1 | 2 | 3;
  mcidListInfo?: McidSemanticInfo['listInfo'];
}

export interface PositionedBlockEntry {
  block: ExtractedBlock;
  yTop: number;
  yBottom: number;
  xLeft: number;
  xRight: number;
}

const BULLET_PREFIX_RE = /^([•●◦▪▫‣⁃\-*–—])\s+(.+)$/;
const ORDERED_PREFIX_RE = /^(\d{1,3}[.)]|[a-zA-Z][.)])\s+(.+)$/;

export function normalizeSpans(spans: TextSpan[]): TextSpan[] {
  const merged: TextSpan[] = [];
  for (const span of spans) {
    if (!span.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.bold === span.bold &&
      prev.italic === span.italic &&
      Boolean(prev.underline) === Boolean(span.underline) &&
      Boolean(prev.strike) === Boolean(span.strike) &&
      prev.color === span.color &&
      prev.fontSize === span.fontSize &&
      prev.fontFamily === span.fontFamily &&
      prev.linkUrl === span.linkUrl
    ) {
      prev.text += span.text;
    } else {
      merged.push({ ...span });
    }
  }
  return merged;
}

function stripPrefixFromSpans(spans: TextSpan[], prefixLength: number): TextSpan[] {
  let remaining = prefixLength;
  const result: TextSpan[] = [];
  for (const span of spans) {
    if (remaining <= 0) {
      result.push({ ...span });
    } else if (span.text.length <= remaining) {
      remaining -= span.text.length;
    } else {
      result.push({
        ...span,
        text: span.text.slice(remaining),
      });
      remaining = 0;
    }
  }
  return result.filter((s) => s.text.length > 0);
}

/**
 * Group positioned items within a single column or cell into visual lines.
 */
export function buildVisualLinesFromItems(
  items: readonly PositionedItem[],
): VisualLine[] {
  if (items.length === 0) return [];

  const sorted = [...items].sort((a, b) => {
    const tol = Math.max(2, Math.min(a.fontSize, b.fontSize) * 0.45);
    if (Math.abs(a.y - b.y) > tol) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const lineGroups: PositionedItem[][] = [];
  for (const item of sorted) {
    const currentLine = lineGroups[lineGroups.length - 1];
    if (!currentLine) {
      lineGroups.push([item]);
      continue;
    }
    const lineRef = currentLine[0];
    const tolerance = Math.max(2, Math.max(lineRef.fontSize, item.fontSize) * 0.5);
    if (Math.abs(lineRef.y - item.y) <= tolerance) {
      currentLine.push(item);
    } else {
      lineGroups.push([item]);
    }
  }

  const visualLines: VisualLine[] = [];

  for (const group of lineGroups) {
    group.sort((a, b) => a.x - b.x);

    const rawSpans: TextSpan[] = [];
    let fontSizeSum = 0;
    let totalChars = 0;
    let boldChars = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let mcidHeadingLevel: 1 | 2 | 3 | undefined;
    let mcidListInfo: McidSemanticInfo['listInfo'] | undefined;

    for (let i = 0; i < group.length; i++) {
      const item = group[i];
      const prev = i > 0 ? group[i - 1] : null;
      if (item.x < minX) minX = item.x;
      if (item.x + item.width > maxX) maxX = item.x + item.width;
      if (!mcidHeadingLevel && item.mcidInfo?.headingLevel) {
        mcidHeadingLevel = item.mcidInfo.headingLevel;
      }
      if (!mcidListInfo && item.mcidInfo?.listInfo) {
        mcidListInfo = item.mcidInfo.listInfo;
      }

      let prefixSpace = '';
      if (prev) {
        const prevRight = prev.x + prev.width;
        const gap = item.x - prevRight;
        const spaceThreshold = Math.max(1.2, item.fontSize * 0.18);
        const prevEndsSpace = /\s$/.test(prev.str);
        const currStartsSpace = /^\s/.test(item.str);
        if (gap > spaceThreshold && !prevEndsSpace && !currStartsSpace) {
          prefixSpace = ' ';
        }
      }

      const chunk = `${prefixSpace}${item.str}`;
      const nonSpaceLen = item.str.replace(/\s+/g, '').length;
      if (nonSpaceLen > 0) {
        fontSizeSum += item.fontSize * nonSpaceLen;
        totalChars += nonSpaceLen;
        if (item.bold) {
          boldChars += nonSpaceLen;
        }
      }

      rawSpans.push({
        text: chunk,
        bold: item.bold,
        italic: item.italic,
        underline: item.underline || undefined,
        strike: item.strike || undefined,
        fontSize: Math.round(item.fontSize * 10) / 10,
        fontFamily: item.fontFamily,
        color: item.color,
        linkUrl: item.linkUrl,
      });
    }

    const spans = normalizeSpans(rawSpans);
    const joinedText = spans
      .map((s) => s.text)
      .join('')
      .replace(/[ \t]+/g, ' ')
      .trim();

    if (!joinedText) continue;

    if (spans.length > 0) {
      spans[0].text = spans[0].text.replace(/^\s+/, '');
      spans[spans.length - 1].text = spans[spans.length - 1].text.replace(
        /\s+$/,
        '',
      );
    }
    const cleanSpans = spans.filter((s) => s.text.length > 0);
    const avgY = group.reduce((sum, item) => sum + item.y, 0) / group.length;
    const avgFontSize = totalChars > 0 ? fontSizeSum / totalChars : group[0].fontSize;

    visualLines.push({
      y: avgY,
      minX: Number.isFinite(minX) ? minX : 0,
      maxX: Number.isFinite(maxX) ? maxX : 0,
      fontSize: avgFontSize,
      text: joinedText,
      spans: cleanSpans,
      isMostlyBold: totalChars > 0 && boldChars / totalChars >= 0.75,
      mcidHeadingLevel,
      mcidListInfo,
    });
  }

  return visualLines;
}

function appendLineContent(
  target: { text: string; spans: TextSpan[] },
  line: VisualLine,
): void {
  const endsWithHyphen = /[A-Za-z0-9]-$/.test(target.text);
  if (endsWithHyphen && /^[a-z]/.test(line.text)) {
    target.text = `${target.text.slice(0, -1)}${line.text}`;
    const lastSpan = target.spans[target.spans.length - 1];
    if (lastSpan && lastSpan.text.endsWith('-')) {
      lastSpan.text = lastSpan.text.slice(0, -1);
    }
    target.spans = normalizeSpans([...target.spans, ...line.spans]);
  } else {
    target.text = `${target.text} ${line.text}`;
    target.spans = normalizeSpans([
      ...target.spans,
      { text: ' ', bold: false, italic: false },
      ...line.spans,
    ]);
  }
}

function inferLineAlignment(
  line: VisualLine,
  regionLeft: number,
  regionRight: number,
): TextAlignment {
  const regionWidth = regionRight - regionLeft;
  if (regionWidth < 80) return 'left';

  const leftPad = line.minX - regionLeft;
  const rightPad = regionRight - line.maxX;
  const lineWidth = line.maxX - line.minX;

  if (lineWidth >= regionWidth * 0.88 && leftPad <= 14 && rightPad <= 14) {
    return 'justify';
  }
  if (
    leftPad > 18 &&
    rightPad > 18 &&
    Math.abs(leftPad - rightPad) <= Math.max(14, regionWidth * 0.06)
  ) {
    return 'center';
  }
  if (rightPad <= 14 && leftPad > Math.max(36, regionWidth * 0.25)) {
    return 'right';
  }
  return 'left';
}

export interface BuildBlocksOptions {
  insideTableCell?: boolean;
  regionLeft?: number;
  regionRight?: number;
}

/**
 * Convert visual lines inside a single column or cell into rich semantic blocks.
 */
export function buildRichBlocksFromLines(
  lines: readonly VisualLine[],
  bodyFontSize: number,
  options: BuildBlocksOptions = {},
): PositionedBlockEntry[] {
  if (lines.length === 0) return [];

  const insideTableCell = options.insideTableCell ?? false;
  const computedLeft =
    options.regionLeft ?? Math.min(...lines.map((l) => l.minX));
  const computedRight =
    options.regionRight ?? Math.max(...lines.map((l) => l.maxX));
  const regionWidth = Math.max(1, computedRight - computedLeft);

  const entries: PositionedBlockEntry[] = [];

  let activeBlock:
    | {
        kind: 'paragraph';
        text: string;
        spans: TextSpan[];
        firstY: number;
        lastY: number;
        firstMinX: number;
        minX: number;
        maxX: number;
        lastMaxX: number;
        lastFontSize: number;
        alignment: TextAlignment;
        lineGaps: number[];
        spaceBeforePt?: number;
      }
    | {
        kind: 'heading';
        level: 1 | 2 | 3;
        text: string;
        spans: TextSpan[];
        firstY: number;
        lastY: number;
        minX: number;
        maxX: number;
        lastFontSize: number;
        alignment: TextAlignment;
        spaceBeforePt?: number;
      }
    | {
        kind: 'list-item';
        ordered: boolean;
        marker: string;
        level: number;
        text: string;
        spans: TextSpan[];
        firstY: number;
        lastY: number;
        minX: number;
        maxX: number;
        lastFontSize: number;
        spaceBeforePt?: number;
      }
    | null = null;

  let prevFlushedBottomY: number | null = null;

  const flushActive = (nextLineY?: number) => {
    if (!activeBlock) return;
    const spaceAfterPt =
      nextLineY !== undefined
        ? Math.max(
            0,
            Math.round(
              (activeBlock.lastY - nextLineY - activeBlock.lastFontSize * 1.15) *
                10,
            ) / 10,
          )
        : undefined;

    if (activeBlock.kind === 'heading') {
      entries.push({
        block: {
          type: 'heading',
          level: activeBlock.level,
          text: activeBlock.text,
          spans: activeBlock.spans,
          alignment:
            activeBlock.alignment !== 'left' ? activeBlock.alignment : undefined,
          spaceBeforePt: activeBlock.spaceBeforePt,
          spaceAfterPt: spaceAfterPt && spaceAfterPt > 2 ? spaceAfterPt : undefined,
        },
        yTop: activeBlock.firstY + activeBlock.lastFontSize,
        yBottom: activeBlock.lastY,
        xLeft: activeBlock.minX,
        xRight: activeBlock.maxX,
      });
    } else if (activeBlock.kind === 'list-item') {
      entries.push({
        block: {
          type: 'list-item',
          ordered: activeBlock.ordered,
          marker: activeBlock.marker,
          level: activeBlock.level,
          text: activeBlock.text,
          spans: activeBlock.spans,
          spaceBeforePt: activeBlock.spaceBeforePt,
        },
        yTop: activeBlock.firstY + activeBlock.lastFontSize,
        yBottom: activeBlock.lastY,
        xLeft: activeBlock.minX,
        xRight: activeBlock.maxX,
      });
    } else {
      const avgGap =
        activeBlock.lineGaps.length > 0
          ? activeBlock.lineGaps.reduce((s, g) => s + g, 0) /
            activeBlock.lineGaps.length
          : 0;
      const lineSpacingMultiplier =
        avgGap > 0 && activeBlock.lastFontSize > 0
          ? Math.max(
              1,
              Math.min(
                2,
                Math.round((avgGap / activeBlock.lastFontSize) * 100) / 100,
              ),
            )
          : undefined;
      const bodyLeftIndent = Math.max(0, activeBlock.minX - computedLeft);
      const firstLineDelta = activeBlock.firstMinX - activeBlock.minX;

      entries.push({
        block: {
          type: 'paragraph',
          text: activeBlock.text,
          spans: activeBlock.spans,
          alignment:
            activeBlock.alignment !== 'left' ? activeBlock.alignment : undefined,
          spaceBeforePt: activeBlock.spaceBeforePt,
          spaceAfterPt:
            spaceAfterPt && spaceAfterPt > 2
              ? Math.min(36, spaceAfterPt)
              : undefined,
          leftIndentPt:
            bodyLeftIndent > 10 ? Math.round(bodyLeftIndent) : undefined,
          firstLineIndentPt:
            firstLineDelta > 8 && firstLineDelta < 72
              ? Math.round(firstLineDelta)
              : undefined,
          lineSpacingMultiplier,
        },
        yTop: activeBlock.firstY + activeBlock.lastFontSize,
        yBottom: activeBlock.lastY,
        xLeft: activeBlock.minX,
        xRight: activeBlock.maxX,
      });
    }

    prevFlushedBottomY = activeBlock.lastY;
    activeBlock = null;
  };

  for (const line of lines) {
    const bulletMatch = line.text.match(BULLET_PREFIX_RE);
    const orderedMatch = !bulletMatch ? line.text.match(ORDERED_PREFIX_RE) : null;
    const lineAlign = inferLineAlignment(line, computedLeft, computedRight);
    const gapFromPrev =
      prevFlushedBottomY !== null
        ? Math.max(0, prevFlushedBottomY - line.y - line.fontSize * 1.2)
        : 0;
    const spaceBefore =
      gapFromPrev > 4 ? Math.min(36, Math.round(gapFromPrev * 10) / 10) : undefined;

    if (bulletMatch || orderedMatch) {
      flushActive(line.y);
      const ordered = Boolean(orderedMatch);
      const marker = (bulletMatch ? bulletMatch[1] : orderedMatch![1]).trim();
      const content = (bulletMatch ? bulletMatch[2] : orderedMatch![2]).trim();
      const prefixLen = line.text.length - content.length;
      const rawLevel =
        line.mcidListInfo?.level ??
        Math.max(0, Math.min(4, Math.floor((line.minX - computedLeft) / 18)));

      activeBlock = {
        kind: 'list-item',
        ordered,
        marker,
        level: rawLevel,
        text: content,
        spans: stripPrefixFromSpans(line.spans, prefixLen),
        firstY: line.y,
        lastY: line.y,
        minX: line.minX,
        maxX: line.maxX,
        lastFontSize: line.fontSize,
        spaceBeforePt: spaceBefore,
      };
      continue;
    }

    // Heading detection (suppressed inside table cells unless MCID-tagged)
    let headingLevel: 1 | 2 | 3 | undefined = line.mcidHeadingLevel;
    if (!headingLevel && !insideTableCell) {
      const sizeRatio = bodyFontSize > 0 ? line.fontSize / bodyFontSize : 1;
      const isShortLine = line.text.length <= 130 && !/[.;,]$/.test(line.text);
      if (isShortLine && sizeRatio >= 1.48) {
        headingLevel = 1;
      } else if (isShortLine && sizeRatio >= 1.22) {
        headingLevel = 2;
      } else if (
        isShortLine &&
        line.text.length <= 90 &&
        (sizeRatio >= 1.12 || (line.isMostlyBold && sizeRatio >= 1.02))
      ) {
        headingLevel = 3;
      }
    }

    if (headingLevel) {
      if (
        activeBlock &&
        activeBlock.kind === 'heading' &&
        activeBlock.level === headingLevel &&
        Math.abs(activeBlock.lastY - line.y) <= line.fontSize * 1.55
      ) {
        appendLineContent(activeBlock, line);
        activeBlock.lastY = line.y;
        activeBlock.minX = Math.min(activeBlock.minX, line.minX);
        activeBlock.maxX = Math.max(activeBlock.maxX, line.maxX);
        continue;
      }

      flushActive(line.y);
      activeBlock = {
        kind: 'heading',
        level: headingLevel,
        text: line.text,
        spans: line.spans.map((s) => ({ ...s })),
        firstY: line.y,
        lastY: line.y,
        minX: line.minX,
        maxX: line.maxX,
        lastFontSize: line.fontSize,
        alignment: lineAlign,
        spaceBeforePt: spaceBefore,
      };
      continue;
    }

    // Wrapped continuation of an open list item
    if (activeBlock && activeBlock.kind === 'list-item') {
      const vGap = Math.abs(activeBlock.lastY - line.y);
      const maxGap = Math.max(activeBlock.lastFontSize, line.fontSize) * 1.65;
      const isIndentedContinuation = line.minX >= activeBlock.minX - 2;
      if (vGap <= maxGap && isIndentedContinuation) {
        appendLineContent(activeBlock, line);
        activeBlock.lastY = line.y;
        activeBlock.maxX = Math.max(activeBlock.maxX, line.maxX);
        activeBlock.lastFontSize = line.fontSize;
        continue;
      }
      flushActive(line.y);
    }

    // Paragraph continuation check
    if (activeBlock && activeBlock.kind === 'paragraph') {
      const vGap = Math.abs(activeBlock.lastY - line.y);
      const maxLineGap = Math.max(activeBlock.lastFontSize, line.fontSize) * 1.7;
      const hasFirstLineIndent = line.minX - activeBlock.minX > 10;
      const prevWasShortSentenceEnd =
        activeBlock.lastMaxX < computedRight - Math.max(50, regionWidth * 0.25) &&
        /[.!?:"')]$/.test(activeBlock.text);
      const alignmentChanged =
        activeBlock.alignment !== lineAlign &&
        !(activeBlock.alignment === 'justify' && lineAlign === 'left');

      if (
        vGap <= maxLineGap &&
        !hasFirstLineIndent &&
        !prevWasShortSentenceEnd &&
        !alignmentChanged
      ) {
        appendLineContent(activeBlock, line);
        activeBlock.lineGaps.push(vGap);
        activeBlock.lastY = line.y;
        activeBlock.lastMaxX = line.maxX;
        activeBlock.minX = Math.min(activeBlock.minX, line.minX);
        activeBlock.maxX = Math.max(activeBlock.maxX, line.maxX);
        activeBlock.lastFontSize = line.fontSize;
        continue;
      }
      flushActive(line.y);
    }

    flushActive(line.y);
    activeBlock = {
      kind: 'paragraph',
      text: line.text,
      spans: line.spans.map((s) => ({ ...s })),
      firstY: line.y,
      lastY: line.y,
      firstMinX: line.minX,
      minX: line.minX,
      maxX: line.maxX,
      lastMaxX: line.maxX,
      lastFontSize: line.fontSize,
      alignment: lineAlign,
      lineGaps: [],
      spaceBeforePt: spaceBefore,
    };
  }

  flushActive();
  return entries;
}

function snapCoordinate(values: number[], val: number, tolerance = 2.0): number {
  for (const existing of values) {
    if (Math.abs(existing - val) <= tolerance) {
      return existing;
    }
  }
  values.push(val);
  return val;
}

interface SegmentedLine {
  axis: 'h' | 'v';
  coord: number; // y for h, x for v
  start: number; // x1 for h, y1 for v
  end: number;   // x2 for h, y2 for v
  color: string;
  lineWidth: number;
}

/**
 * Separate short horizontal underline/strikethrough lines from grid border lines
 * and propagate link URLs and fill colors onto text items.
 */
function enrichItemsAndFilterDecorations(
  items: PositionedItem[],
  graphics: PdfPageGraphics,
  links: readonly PdfLinkBox[],
): PdfVectorLine[] {
  // Attach text colors and link annotations
  for (const item of items) {
    if (!item.linkUrl && links.length > 0) {
      item.linkUrl = findMatchingLinkUrl(
        {
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.fontSize,
        },
        links,
      );
    }
    if (!item.color && graphics.textColors.length > 0) {
      const tol = Math.max(4, item.fontSize * 0.9);
      let bestColor: string | undefined;
      let bestDist = Infinity;
      for (const sample of graphics.textColors) {
        const dy = Math.abs(sample.y - item.y);
        const dx = Math.abs(sample.x - item.x);
        if (dy <= tol && dx <= Math.max(20, item.width + 10)) {
          const dist = dy * 2 + dx;
          if (dist < bestDist) {
            bestDist = dist;
            bestColor = sample.color;
          }
        }
      }
      if (bestColor && bestColor !== '000000') {
        item.color = bestColor;
      }
    }
  }

  // Detect short horizontal underline/strike strokes not connected to vertical lines
  const vertLines = graphics.lines.filter(
    (l) => Math.abs(l.x1 - l.x2) <= 0.9 && Math.abs(l.y2 - l.y1) >= 6,
  );
  const remainingLines: PdfVectorLine[] = [];

  for (const line of graphics.lines) {
    const isHoriz =
      Math.abs(line.y1 - line.y2) <= 0.9 && Math.abs(line.x2 - line.x1) >= 4;
    if (!isHoriz) {
      remainingLines.push(line);
      continue;
    }

    const lxMin = Math.min(line.x1, line.x2);
    const lxMax = Math.max(line.x1, line.x2);
    const ly = (line.y1 + line.y2) / 2;

    const touchesVertical = vertLines.some((v) => {
      const vx = (v.x1 + v.x2) / 2;
      const vyMin = Math.min(v.y1, v.y2);
      const vyMax = Math.max(v.y1, v.y2);
      const nearY = ly >= vyMin - 2.5 && ly <= vyMax + 2.5;
      const nearEnd = Math.abs(vx - lxMin) <= 3 || Math.abs(vx - lxMax) <= 3;
      return nearY && nearEnd;
    });

    if (touchesVertical) {
      remainingLines.push(line);
      continue;
    }

    let matchedText = false;
    for (const item of items) {
      const ixMin = item.x - 1.5;
      const ixMax = item.x + Math.max(4, item.width) + 1.5;
      const overlap = Math.min(lxMax, ixMax) - Math.max(lxMin, ixMin);
      if (overlap < Math.min(4, item.width * 0.5)) continue;

      const isUnderline =
        ly >= item.y - item.fontSize * 0.35 && ly <= item.y + 0.5;
      const isStrike =
        ly > item.y + item.fontSize * 0.18 &&
        ly <= item.y + item.fontSize * 0.55;

      if (isUnderline) {
        item.underline = true;
        matchedText = true;
      } else if (isStrike) {
        item.strike = true;
        matchedText = true;
      }
    }

    if (!matchedText) {
      remainingLines.push(line);
    }
  }

  return remainingLines;
}

function summarizeTableText(rows: readonly ExtractedTableRow[]): string {
  return rows
    .map((r) =>
      r.cells
        .map((c) => c.blocks.map((b) => b.text).join(' ').trim())
        .join(' '),
    )
    .join('\n')
    .trim();
}

function findBackgroundColorForRect(
  xMin: number,
  yMin: number,
  xMax: number,
  yMax: number,
  filledRects: readonly PdfFilledRect[],
): string | undefined {
  const cx = (xMin + xMax) / 2;
  const cy = (yMin + yMax) / 2;
  for (let i = filledRects.length - 1; i >= 0; i--) {
    const r = filledRects[i];
    if (cx >= r.xMin - 1 && cx <= r.xMax + 1 && cy >= r.yMin - 1 && cy <= r.yMax + 1) {
      return r.color;
    }
  }
  return undefined;
}

function buildSegmentedTableGrid(
  lines: readonly PdfVectorLine[],
  pageWidthPt: number,
  pageHeightPt: number,
): Array<{
  xCoords: number[];
  yCoords: number[];
  hSegments: SegmentedLine[];
  vSegments: SegmentedLine[];
}> {
  const hCoords: number[] = [];
  const vCoords: number[] = [];
  const hSegs: SegmentedLine[] = [];
  const vSegs: SegmentedLine[] = [];

  for (const line of lines) {
    if (Math.abs(line.y1 - line.y2) <= 0.9) {
      const start = Math.min(line.x1, line.x2);
      const end = Math.max(line.x1, line.x2);
      if (end - start < 10) continue;
      const y = snapCoordinate(hCoords, (line.y1 + line.y2) / 2);
      hSegs.push({
        axis: 'h',
        coord: y,
        start,
        end,
        color: line.color,
        lineWidth: line.lineWidth,
      });
    } else if (Math.abs(line.x1 - line.x2) <= 0.9) {
      const start = Math.min(line.y1, line.y2);
      const end = Math.max(line.y1, line.y2);
      if (end - start < 8) continue;
      const x = snapCoordinate(vCoords, (line.x1 + line.x2) / 2);
      vSegs.push({
        axis: 'v',
        coord: x,
        start,
        end,
        color: line.color,
        lineWidth: line.lineWidth,
      });
    }
  }

  if (hSegs.length < 2 || vSegs.length < 2) return [];

  // Cluster connected intersecting H and V segments
  const allSegs = [...hSegs, ...vSegs];
  const visited = new Array<boolean>(allSegs.length).fill(false);
  const grids: Array<{
    xCoords: number[];
    yCoords: number[];
    hSegments: SegmentedLine[];
    vSegments: SegmentedLine[];
  }> = [];

  const intersects = (a: SegmentedLine, b: SegmentedLine): boolean => {
    if (a.axis === b.axis) {
      return (
        Math.abs(a.coord - b.coord) <= 2.5 &&
        Math.min(a.end, b.end) >= Math.max(a.start, b.start) - 3
      );
    }
    const h = a.axis === 'h' ? a : b;
    const v = a.axis === 'v' ? a : b;
    return (
      v.coord >= h.start - 3 &&
      v.coord <= h.end + 3 &&
      h.coord >= v.start - 3 &&
      h.coord <= v.end + 3
    );
  };

  for (let i = 0; i < allSegs.length; i++) {
    if (visited[i]) continue;
    const queue = [i];
    visited[i] = true;
    const compH: SegmentedLine[] = [];
    const compV: SegmentedLine[] = [];

    while (queue.length > 0) {
      const idx = queue.shift()!;
      const curr = allSegs[idx];
      if (curr.axis === 'h') compH.push(curr);
      else compV.push(curr);

      for (let j = 0; j < allSegs.length; j++) {
        if (!visited[j] && intersects(curr, allSegs[j])) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }

    const xs = Array.from(new Set(compV.map((s) => s.coord))).sort((a, b) => a - b);
    const ys = Array.from(new Set(compH.map((s) => s.coord))).sort((a, b) => b - a);
    if (xs.length < 2 || ys.length < 2) continue;

    const numCols = xs.length - 1;
    const numRows = ys.length - 1;
    // Skip simple 1x1 frames or full-page borders
    if (numRows * numCols < 2) continue;

    const gridW = xs[xs.length - 1] - xs[0];
    const gridH = ys[0] - ys[ys.length - 1];
    if (
      pageWidthPt > 0 &&
      pageHeightPt > 0 &&
      gridW >= pageWidthPt * 0.94 &&
      gridH >= pageHeightPt * 0.94 &&
      numRows <= 1 &&
      numCols <= 1
    ) {
      continue;
    }

    grids.push({
      xCoords: xs,
      yCoords: ys,
      hSegments: compH,
      vSegments: compV,
    });
  }

  return grids;
}

function findEdgeSegment(
  segs: readonly SegmentedLine[],
  coord: number,
  spanStart: number,
  spanEnd: number,
): ExtractedTableBorderEdge | null {
  const targetLen = Math.max(1, spanEnd - spanStart);
  for (const s of segs) {
    if (Math.abs(s.coord - coord) > 2.2) continue;
    const overlap = Math.min(s.end, spanEnd) - Math.max(s.start, spanStart);
    if (overlap >= targetLen * 0.55) {
      return { color: s.color, sizePt: s.lineWidth };
    }
  }
  return null;
}

function extractTaggedTables(
  items: PositionedItem[],
  filledRects: readonly PdfFilledRect[],
  allLines: readonly PdfVectorLine[],
  bodyFontSize: number,
): { tables: PositionedBlockEntry[]; consumedItems: Set<PositionedItem> } {
  const byTable = new Map<number, PositionedItem[]>();
  for (const item of items) {
    const tc = item.mcidInfo?.tableCell;
    if (tc) {
      const arr = byTable.get(tc.tableId) ?? [];
      arr.push(item);
      byTable.set(tc.tableId, arr);
    }
  }

  const tables: PositionedBlockEntry[] = [];
  const consumedItems = new Set<PositionedItem>();

  for (const tableItems of byTable.values()) {
    if (tableItems.length === 0) continue;

    // Group items by (rowIndex, colIndex)
    const rowsMap = new Map<
      number,
      Map<
        number,
        {
          items: PositionedItem[];
          isHeader: boolean;
          colSpan: number;
          rowSpan: number;
        }
      >
    >();

    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;

    for (const item of tableItems) {
      consumedItems.add(item);
      if (item.x < xMin) xMin = item.x;
      if (item.x + item.width > xMax) xMax = item.x + item.width;
      if (item.y < yMin) yMin = item.y;
      if (item.y + item.fontSize > yMax) yMax = item.y + item.fontSize;

      const tc = item.mcidInfo!.tableCell!;
      let colMap = rowsMap.get(tc.rowIndex);
      if (!colMap) {
        colMap = new Map();
        rowsMap.set(tc.rowIndex, colMap);
      }
      let cell = colMap.get(tc.colIndex);
      if (!cell) {
        cell = {
          items: [],
          isHeader: tc.isHeader,
          colSpan: tc.colSpan,
          rowSpan: tc.rowSpan,
        };
        colMap.set(tc.colIndex, cell);
      }
      cell.items.push(item);
    }

    const sortedRowIdxs = Array.from(rowsMap.keys()).sort((a, b) => a - b);
    const rows: ExtractedTableRow[] = [];
    for (const rIdx of sortedRowIdxs) {
      const colMap = rowsMap.get(rIdx)!;
      const sortedCols = Array.from(colMap.keys()).sort((a, b) => a - b);
      const cells: ExtractedTableCell[] = sortedCols.map((cIdx) => {
        const cellData = colMap.get(cIdx)!;
        const lines = buildVisualLinesFromItems(cellData.items);
        const blocks = buildRichBlocksFromLines(lines, bodyFontSize, {
          insideTableCell: true,
        }).map((b) => b.block);
        const cxMin = Math.min(...cellData.items.map((i) => i.x));
        const cxMax = Math.max(...cellData.items.map((i) => i.x + i.width));
        const cyMin = Math.min(...cellData.items.map((i) => i.y));
        const cyMax = Math.max(...cellData.items.map((i) => i.y + i.fontSize));
        return {
          blocks:
            blocks.length > 0
              ? blocks
              : [{ type: 'paragraph', text: '', spans: [] }],
          colSpan: cellData.colSpan > 1 ? cellData.colSpan : undefined,
          rowSpan: cellData.rowSpan > 1 ? cellData.rowSpan : undefined,
          isHeader: cellData.isHeader || undefined,
          backgroundColor: findBackgroundColorForRect(
            cxMin,
            cyMin,
            cxMax,
            cyMax,
            filledRects,
          ),
        };
      });
      if (cells.length > 0) {
        rows.push({
          cells,
          isHeader: cells.every((c) => c.isHeader),
        });
      }
    }

    if (rows.length > 0) {
      const hasBorderNearTable = allLines.some((l) => {
        const lxMin = Math.min(l.x1, l.x2);
        const lxMax = Math.max(l.x1, l.x2);
        const lyMin = Math.min(l.y1, l.y2);
        const lyMax = Math.max(l.y1, l.y2);
        return (
          lxMax >= xMin - 8 &&
          lxMin <= xMax + 8 &&
          lyMax >= yMin - 8 &&
          lyMin <= yMax + 8
        );
      });
      tables.push({
        block: {
          type: 'table',
          text: summarizeTableText(rows),
          rows,
          borderless: !hasBorderNearTable || undefined,
        },
        yTop: yMax,
        yBottom: yMin,
        xLeft: xMin,
        xRight: xMax,
      });
    }
  }

  return { tables, consumedItems };
}

function extractBorderedTables(
  items: readonly PositionedItem[],
  lines: readonly PdfVectorLine[],
  filledRects: readonly PdfFilledRect[],
  pageWidthPt: number,
  pageHeightPt: number,
  bodyFontSize: number,
  consumedItems: Set<PositionedItem>,
): PositionedBlockEntry[] {
  const grids = buildSegmentedTableGrid(lines, pageWidthPt, pageHeightPt);
  const tables: PositionedBlockEntry[] = [];

  for (const grid of grids) {
    const { xCoords, yCoords, hSegments, vSegments } = grid;
    const numRows = yCoords.length - 1;
    const numCols = xCoords.length - 1;
    const totalW = Math.max(1, xCoords[numCols] - xCoords[0]);
    const columnWidths = Array.from({ length: numCols }, (_, c) =>
      Math.max(0.02, (xCoords[c + 1] - xCoords[c]) / totalW),
    );

    const visited: boolean[][] = Array.from({ length: numRows }, () =>
      new Array<boolean>(numCols).fill(false),
    );
    const rows: ExtractedTableRow[] = [];

    for (let r = 0; r < numRows; r++) {
      const cells: ExtractedTableCell[] = [];
      for (let c = 0; c < numCols; c++) {
        if (visited[r][c]) continue;

        // Horizontal merge: missing internal vertical border between cols
        let colSpan = 1;
        while (c + colSpan < numCols && !visited[r][c + colSpan]) {
          const splitX = xCoords[c + colSpan];
          const hasDivider = findEdgeSegment(
            vSegments,
            splitX,
            yCoords[r + 1],
            yCoords[r],
          );
          if (hasDivider) break;
          colSpan++;
        }

        // Vertical merge: missing internal horizontal border across full colSpan
        let rowSpan = 1;
        while (r + rowSpan < numRows) {
          const splitY = yCoords[r + rowSpan];
          let allClear = true;
          for (let cc = c; cc < c + colSpan; cc++) {
            if (visited[r + rowSpan][cc]) {
              allClear = false;
              break;
            }
            const hasDivider = findEdgeSegment(
              hSegments,
              splitY,
              xCoords[cc],
              xCoords[cc + 1],
            );
            if (hasDivider) {
              allClear = false;
              break;
            }
          }
          if (!allClear) break;
          rowSpan++;
        }

        for (let rr = r; rr < r + rowSpan; rr++) {
          for (let cc = c; cc < c + colSpan; cc++) {
            visited[rr][cc] = true;
          }
        }

        const cellLeft = xCoords[c];
        const cellRight = xCoords[c + colSpan];
        const cellTop = yCoords[r];
        const cellBottom = yCoords[r + rowSpan];

        const cellItems = items.filter((item) => {
          if (consumedItems.has(item)) return false;
          const cx = item.x + Math.max(1, item.width) / 2;
          const cy = item.y + item.fontSize * 0.35;
          return (
            cx >= cellLeft - 2.5 &&
            cx <= cellRight + 2.5 &&
            cy >= cellBottom - 2.5 &&
            cy <= cellTop + 2.5
          );
        });

        for (const ci of cellItems) {
          consumedItems.add(ci);
        }

        const cellLines = buildVisualLinesFromItems(cellItems);
        const cellBlocks = buildRichBlocksFromLines(cellLines, bodyFontSize, {
          insideTableCell: true,
          regionLeft: cellLeft,
          regionRight: cellRight,
        }).map((b) => b.block);

        const topEdge = findEdgeSegment(hSegments, cellTop, cellLeft, cellRight);
        const bottomEdge = findEdgeSegment(
          hSegments,
          cellBottom,
          cellLeft,
          cellRight,
        );
        const leftEdge = findEdgeSegment(vSegments, cellLeft, cellBottom, cellTop);
        const rightEdge = findEdgeSegment(
          vSegments,
          cellRight,
          cellBottom,
          cellTop,
        );

        const bg = findBackgroundColorForRect(
          cellLeft,
          cellBottom,
          cellRight,
          cellTop,
          filledRects,
        );
        const widthRatio = columnWidths
          .slice(c, c + colSpan)
          .reduce((s, w) => s + w, 0);

        cells.push({
          blocks:
            cellBlocks.length > 0
              ? cellBlocks
              : [{ type: 'paragraph', text: '', spans: [] }],
          colSpan: colSpan > 1 ? colSpan : undefined,
          rowSpan: rowSpan > 1 ? rowSpan : undefined,
          backgroundColor: bg,
          widthRatio,
          borders: {
            top: topEdge,
            bottom: bottomEdge,
            left: leftEdge,
            right: rightEdge,
          },
        });
      }

      if (cells.length > 0) {
        const isRowHeader =
          r === 0 &&
          (cells.some((cell) => Boolean(cell.backgroundColor)) ||
            cells.every((cell) =>
              cell.blocks.every(
                (b) =>
                  'spans' in b &&
                  b.spans.length > 0 &&
                  b.spans.every((s) => s.bold),
              ),
            ));
        if (isRowHeader) {
          for (const cell of cells) cell.isHeader = true;
        }
        rows.push({ cells, isHeader: isRowHeader || undefined });
      }
    }

    if (rows.length > 0) {
      tables.push({
        block: {
          type: 'table',
          text: summarizeTableText(rows),
          rows,
          columnWidths,
        },
        yTop: yCoords[0],
        yBottom: yCoords[numRows],
        xLeft: xCoords[0],
        xRight: xCoords[numCols],
      });
    }
  }

  return tables;
}

interface RowSegment {
  xMin: number;
  xMax: number;
  items: PositionedItem[];
  text: string;
}

/**
 * Detect borderless/stream tables where consecutive rows share >= 2 aligned
 * horizontal columns separated by clear gaps, avoiding 2-column prose articles.
 */
function extractStreamTables(
  items: readonly PositionedItem[],
  bodyFontSize: number,
  consumedItems: Set<PositionedItem>,
): PositionedBlockEntry[] {
  const available = items.filter((item) => !consumedItems.has(item));
  if (available.length < 4) return [];

  const sorted = [...available].sort((a, b) => {
    const tol = Math.max(2, Math.min(a.fontSize, b.fontSize) * 0.45);
    if (Math.abs(a.y - b.y) > tol) return b.y - a.y;
    return a.x - b.x;
  });

  // Group into Y-bands
  const bands: Array<{ y: number; fontSize: number; segments: RowSegment[] }> = [];
  const rawRows: PositionedItem[][] = [];
  for (const item of sorted) {
    const row = rawRows[rawRows.length - 1];
    if (!row) {
      rawRows.push([item]);
      continue;
    }
    const tol = Math.max(2, Math.max(row[0].fontSize, item.fontSize) * 0.45);
    if (Math.abs(row[0].y - item.y) <= tol) {
      row.push(item);
    } else {
      rawRows.push([item]);
    }
  }

  for (const row of rawRows) {
    row.sort((a, b) => a.x - b.x);
    const segments: RowSegment[] = [];
    let current: PositionedItem[] = [];
    for (const item of row) {
      const prev = current[current.length - 1];
      if (!prev) {
        current.push(item);
        continue;
      }
      const gap = item.x - (prev.x + prev.width);
      const colGapThreshold = Math.max(14, item.fontSize * 1.45);
      if (gap > colGapThreshold) {
        const text = current.map((i) => i.str).join(' ').trim();
        segments.push({
          xMin: current[0].x,
          xMax: Math.max(...current.map((i) => i.x + i.width)),
          items: current,
          text,
        });
        current = [item];
      } else {
        current.push(item);
      }
    }
    if (current.length > 0) {
      const text = current.map((i) => i.str).join(' ').trim();
      segments.push({
        xMin: current[0].x,
        xMax: Math.max(...current.map((i) => i.x + i.width)),
        items: current,
        text,
      });
    }
    const avgY = row.reduce((s, r) => s + r.y, 0) / row.length;
    const avgFs = row.reduce((s, r) => s + r.fontSize, 0) / row.length;
    bands.push({ y: avgY, fontSize: avgFs, segments });
  }

  const tables: PositionedBlockEntry[] = [];
  let i = 0;

  while (i < bands.length) {
    if (bands[i].segments.length < 2) {
      i++;
      continue;
    }

    // Collect contiguous multi-segment bands
    let j = i;
    const colIntervals: Array<{ xMin: number; xMax: number }> = bands[i].segments.map(
      (s) => ({ xMin: s.xMin, xMax: s.xMax }),
    );

    while (j + 1 < bands.length) {
      const next = bands[j + 1];
      const vGap = Math.abs(bands[j].y - next.y);
      if (next.segments.length < 2 || vGap > bands[j].fontSize * 3.0) {
        break;
      }
      // Check each segment in `next` aligns with at least one existing column
      const aligns = next.segments.every((seg) =>
        colIntervals.some(
          (col) =>
            Math.min(seg.xMax, col.xMax) >= Math.max(seg.xMin, col.xMin) - 8,
        ),
      );
      if (!aligns) break;

      for (const seg of next.segments) {
        const match = colIntervals.find(
          (col) =>
            Math.min(seg.xMax, col.xMax) >= Math.max(seg.xMin, col.xMin) - 8,
        );
        if (match) {
          match.xMin = Math.min(match.xMin, seg.xMin);
          match.xMax = Math.max(match.xMax, seg.xMax);
        }
      }
      j++;
    }

    const rowCount = j - i + 1;
    const colCount = colIntervals.length;

    if (rowCount >= 2 && colCount >= 2) {
      const slice = bands.slice(i, j + 1);
      // Guard against 2-column prose articles: require concise cells or numeric values if colCount === 2
      let looksLikeStreamTable = colCount >= 3;
      if (colCount === 2) {
        const allSegs = slice.flatMap((b) => b.segments);
        const avgLen =
          allSegs.reduce((s, seg) => s + seg.text.length, 0) /
          Math.max(1, allSegs.length);
        const hasNumericColumn = slice.some((b) =>
          b.segments.some((seg) => /\d/.test(seg.text) && seg.text.length <= 24),
        );
        const leftWordsAvg =
          slice.reduce(
            (s, b) =>
              s + (b.segments[0]?.text.split(/\s+/).filter(Boolean).length ?? 0),
            0,
          ) / rowCount;
        const rightWordsAvg =
          slice.reduce(
            (s, b) =>
              s + (b.segments[1]?.text.split(/\s+/).filter(Boolean).length ?? 0),
            0,
          ) / rowCount;
        const looksLikeTwoColProse = leftWordsAvg >= 4 && rightWordsAvg >= 4;
        looksLikeStreamTable =
          !looksLikeTwoColProse &&
          avgLen <= 44 &&
          (hasNumericColumn || Math.min(leftWordsAvg, rightWordsAvg) <= 2.5);
      }

      if (looksLikeStreamTable) {
        colIntervals.sort((a, b) => a.xMin - b.xMin);
        const xMin = Math.min(...colIntervals.map((c) => c.xMin));
        const xMax = Math.max(...colIntervals.map((c) => c.xMax));
        const totalW = Math.max(1, xMax - xMin);
        const columnWidths = colIntervals.map((col, idx) => {
          const nextStart =
            idx + 1 < colIntervals.length ? colIntervals[idx + 1].xMin : xMax;
          return Math.max(0.04, (nextStart - col.xMin) / totalW);
        });
        const normSum = columnWidths.reduce((s, w) => s + w, 0);
        const normWidths = columnWidths.map((w) => w / normSum);

        const rows: ExtractedTableRow[] = [];
        for (let r = 0; r < slice.length; r++) {
          const band = slice[r];
          const cells: ExtractedTableCell[] = colIntervals.map((col) => {
            const matchedSegs = band.segments.filter(
              (seg) =>
                Math.min(seg.xMax, col.xMax) >= Math.max(seg.xMin, col.xMin) - 8,
            );
            const cellItems = matchedSegs.flatMap((s) => s.items);
            for (const ci of cellItems) consumedItems.add(ci);
            const cellLines = buildVisualLinesFromItems(cellItems);
            const cellBlocks = buildRichBlocksFromLines(cellLines, bodyFontSize, {
              insideTableCell: true,
              regionLeft: col.xMin,
              regionRight: col.xMax,
            }).map((b) => b.block);

            return {
              blocks:
                cellBlocks.length > 0
                  ? cellBlocks
                  : [{ type: 'paragraph', text: '', spans: [] }],
              isHeader: r === 0 || undefined,
            };
          });
          rows.push({ cells, isHeader: r === 0 || undefined });
        }

        tables.push({
          block: {
            type: 'table',
            text: summarizeTableText(rows),
            rows,
            columnWidths: normWidths,
            borderless: true,
          },
          yTop: slice[0].y + slice[0].fontSize,
          yBottom: slice[slice.length - 1].y,
          xLeft: xMin,
          xRight: xMax,
        });
        i = j + 1;
        continue;
      }
    }

    i = j + 1;
  }

  return tables;
}

/**
 * Segment remaining prose items by vertical X-whitespace gutters (multi-column layouts).
 * Returns column item buckets ordered left-to-right.
 */
function splitByMultiColumnGutters(
  items: readonly PositionedItem[],
  pageWidthPt: number,
): PositionedItem[][] {
  if (items.length < 6 || pageWidthPt < 200) {
    return items.length > 0 ? [[...items]] : [];
  }

  const minX = Math.min(...items.map((i) => i.x));
  const maxX = Math.max(...items.map((i) => i.x + i.width));
  const totalSpan = maxX - minX;
  if (totalSpan < 220) return [[...items]];

  // Build coarse 2pt X-occupancy buckets in the central 25%..75% band
  const bucketSize = 2;
  const searchStart = minX + totalSpan * 0.25;
  const searchEnd = minX + totalSpan * 0.75;
  const bucketCount = Math.ceil((searchEnd - searchStart) / bucketSize);
  if (bucketCount <= 8) return [[...items]];

  const occupied = new Uint8Array(bucketCount);
  for (const item of items) {
    const iLeft = item.x;
    const iRight = item.x + item.width;
    if (iRight < searchStart || iLeft > searchEnd) continue;
    const bStart = Math.max(0, Math.floor((iLeft - searchStart) / bucketSize));
    const bEnd = Math.min(
      bucketCount - 1,
      Math.floor((iRight - searchStart) / bucketSize),
    );
    for (let b = bStart; b <= bEnd; b++) {
      occupied[b] = 1;
    }
  }

  // Find widest empty vertical gutter >= 14pt
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  for (let b = 0; b < bucketCount; b++) {
    if (occupied[b] === 0) {
      if (curStart === -1) curStart = b;
      const len = b - curStart + 1;
      if (len > bestLen) {
        bestLen = len;
        bestStart = curStart;
      }
    } else {
      curStart = -1;
    }
  }

  if (bestLen * bucketSize < 14 || bestStart === -1) {
    return [[...items]];
  }

  const splitX = searchStart + (bestStart + bestLen / 2) * bucketSize;
  const leftItems = items.filter((item) => item.x + item.width / 2 < splitX);
  const rightItems = items.filter((item) => item.x + item.width / 2 >= splitX);

  // Confirm both columns have meaningful multi-line content at overlapping Y
  const leftYs = new Set(leftItems.map((i) => Math.round(i.y / 6)));
  const rightYs = new Set(rightItems.map((i) => Math.round(i.y / 6)));
  if (leftYs.size < 3 || rightYs.size < 3) {
    return [[...items]];
  }

  return [
    ...splitByMultiColumnGutters(leftItems, splitX - minX),
    ...splitByMultiColumnGutters(rightItems, maxX - splitX),
  ];
}

function reconstructProseBands(
  proseItems: readonly PositionedItem[],
  tables: readonly PositionedBlockEntry[],
  images: readonly PdfExtractedImage[],
  pageWidthPt: number,
  bodyFontSize: number,
): ExtractedBlock[] {
  // Split prose into Y-regions bounded by full-width tables so column layouts
  // above/below a table don't merge with each other.
  const sortedTables = [...tables].sort((a, b) => b.yTop - a.yTop);
  const yBreaks = sortedTables.map((t) => ({ yTop: t.yTop, yBottom: t.yBottom }));

  const resultEntries: PositionedBlockEntry[] = [...tables];

  for (const img of images) {
    const imgW = img.xMax - img.xMin;
    const imgH = img.yMax - img.yMin;
    const imgCenter = (img.xMin + img.xMax) / 2;
    const align: TextAlignment =
      pageWidthPt > 0 && Math.abs(imgCenter - pageWidthPt / 2) <= 24
        ? 'center'
        : 'left';
    resultEntries.push({
      block: {
        type: 'image',
        text: '',
        pngBytes: img.pngBytes,
        widthPt: Math.round(imgW * 10) / 10,
        heightPt: Math.round(imgH * 10) / 10,
        alignment: align,
      },
      yTop: img.yMax,
      yBottom: img.yMin,
      xLeft: img.xMin,
      xRight: img.xMax,
    });
  }

  // Group proseItems into bands between table yTop/yBottom dividers
  const bandRanges: Array<{ upperY: number; lowerY: number }> = [];
  let cursorUpper = Infinity;
  for (const br of yBreaks) {
    bandRanges.push({ upperY: cursorUpper, lowerY: br.yTop });
    cursorUpper = br.yBottom;
  }
  bandRanges.push({ upperY: cursorUpper, lowerY: -Infinity });

  for (const range of bandRanges) {
    const bandItems = proseItems.filter(
      (item) => item.y <= range.upperY + 2 && item.y >= range.lowerY - 2,
    );
    if (bandItems.length === 0) continue;

    const columnBuckets = splitByMultiColumnGutters(bandItems, pageWidthPt);
    for (let colIdx = 0; colIdx < columnBuckets.length; colIdx++) {
      const colItems = columnBuckets[colIdx];
      const colLeft = Math.min(...colItems.map((i) => i.x));
      const colRight = Math.max(...colItems.map((i) => i.x + i.width));
      const lines = buildVisualLinesFromItems(colItems);
      const colEntries = buildRichBlocksFromLines(lines, bodyFontSize, {
        insideTableCell: false,
        regionLeft: colLeft,
        regionRight: colRight,
      });

      // Keep column order intact relative to the vertical band
      for (let idx = 0; idx < colEntries.length; idx++) {
        const entry = colEntries[idx];
        // Slightly bias yTop in multi-column bands so left column blocks stay
        // together before right column blocks when sorted within the band
        const bandOrderAdjust =
          columnBuckets.length > 1
            ? (range.upperY === Infinity ? 100000 : range.upperY) -
              colIdx * 10000 -
              idx * 0.01
            : entry.yTop;
        resultEntries.push({
          ...entry,
          yTop: columnBuckets.length > 1 ? bandOrderAdjust : entry.yTop,
        });
      }
    }
  }

  resultEntries.sort((a, b) => b.yTop - a.yTop);
  return resultEntries.map((e) => e.block);
}

export interface ReconstructedPageOutput {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  marginsPt: { top: number; right: number; bottom: number; left: number };
  blocks: ExtractedBlock[];
}

export function reconstructPageLayout(
  pageNumber: number,
  pageWidthPt: number,
  pageHeightPt: number,
  rawItems: PositionedItem[],
  graphics: PdfPageGraphics,
  links: readonly PdfLinkBox[],
  bodyFontSize: number,
): ReconstructedPageOutput {
  const items = rawItems.map((i) => ({ ...i }));
  const borderLines = enrichItemsAndFilterDecorations(items, graphics, links);

  // 1. Tagged tables
  const tagged = extractTaggedTables(
    items,
    graphics.filledRects,
    borderLines,
    bodyFontSize,
  );
  const consumed = tagged.consumedItems;

  // 2. Vector-bordered tables
  const borderedTables = extractBorderedTables(
    items,
    borderLines,
    graphics.filledRects,
    pageWidthPt,
    pageHeightPt,
    bodyFontSize,
    consumed,
  );

  // 3. Stream / borderless tables
  const streamTables = extractStreamTables(items, bodyFontSize, consumed);

  const allTables = [...tagged.tables, ...borderedTables, ...streamTables];

  // Filter out raster images that sit entirely inside an already-captured table cell
  const standaloneImages = graphics.images.filter((img) => {
    const cx = (img.xMin + img.xMax) / 2;
    const cy = (img.yMin + img.yMax) / 2;
    return !allTables.some(
      (t) => cx >= t.xLeft && cx <= t.xRight && cy >= t.yBottom && cy <= t.yTop,
    );
  });

  const proseItems = items.filter((item) => !consumed.has(item));
  const blocks = reconstructProseBands(
    proseItems,
    allTables,
    standaloneImages,
    pageWidthPt,
    bodyFontSize,
  );

  // Infer page margins from content extremes
  const allXMin = items.length > 0 ? Math.min(...items.map((i) => i.x)) : 54;
  const allXMax =
    items.length > 0
      ? Math.max(...items.map((i) => i.x + i.width))
      : Math.max(54, pageWidthPt - 54);
  const allYMax =
    items.length > 0
      ? Math.max(...items.map((i) => i.y + i.fontSize))
      : Math.max(54, pageHeightPt - 54);
  const allYMin = items.length > 0 ? Math.min(...items.map((i) => i.y)) : 54;

  const clampMargin = (m: number, maxDim: number) =>
    Math.max(24, Math.min(Math.round(maxDim * 0.2), Math.round(m)));

  return {
    pageNumber,
    widthPt: pageWidthPt,
    heightPt: pageHeightPt,
    marginsPt: {
      left: clampMargin(allXMin, pageWidthPt),
      right: clampMargin(pageWidthPt - allXMax, pageWidthPt),
      top: clampMargin(pageHeightPt - allYMax, pageHeightPt),
      bottom: clampMargin(allYMin, pageHeightPt),
    },
    blocks,
  };
}

function normalizeHeaderFooterSignature(text: string): string {
  return text
    .trim()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Detect repeating header/footer blocks across multi-page PDFs (at top/bottom edge)
 * and hoist them into document-level headerBlocks/footerBlocks.
 */
export function extractRepeatingHeadersAndFooters(
  pages: ReconstructedPageOutput[],
): {
  headerBlocks: ExtractedBlock[];
  footerBlocks: ExtractedBlock[];
} {
  if (pages.length < 2) {
    return { headerBlocks: [], footerBlocks: [] };
  }

  const threshold = Math.max(2, Math.ceil(pages.length * 0.5));
  const headerCounts = new Map<string, { count: number; block: ExtractedBlock }>();
  const footerCounts = new Map<string, { count: number; block: ExtractedBlock }>();

  for (const page of pages) {
    if (page.blocks.length < 2) continue;
    const first = page.blocks[0];
    if (
      first &&
      first.type !== 'table' &&
      first.type !== 'image' &&
      first.text.trim().length > 0 &&
      first.text.trim().length <= 120
    ) {
      const sig = normalizeHeaderFooterSignature(first.text);
      const entry = headerCounts.get(sig);
      if (entry) entry.count++;
      else headerCounts.set(sig, { count: 1, block: first });
    }

    const last = page.blocks[page.blocks.length - 1];
    if (
      last &&
      last !== first &&
      last.type !== 'table' &&
      last.type !== 'image' &&
      last.text.trim().length > 0 &&
      last.text.trim().length <= 120
    ) {
      const sig = normalizeHeaderFooterSignature(last.text);
      const entry = footerCounts.get(sig);
      if (entry) entry.count++;
      else footerCounts.set(sig, { count: 1, block: last });
    }
  }

  const headerBlocks: ExtractedBlock[] = [];
  const footerBlocks: ExtractedBlock[] = [];
  const repeatingHeaderSigs = new Set<string>();
  const repeatingFooterSigs = new Set<string>();

  for (const [sig, entry] of headerCounts.entries()) {
    if (entry.count >= threshold) {
      repeatingHeaderSigs.add(sig);
      headerBlocks.push(entry.block);
    }
  }
  for (const [sig, entry] of footerCounts.entries()) {
    if (entry.count >= threshold) {
      repeatingFooterSigs.add(sig);
      footerBlocks.push(entry.block);
    }
  }

  for (const page of pages) {
    if (page.blocks.length > 0 && repeatingHeaderSigs.size > 0) {
      const first = page.blocks[0];
      if (
        first.type !== 'table' &&
        first.type !== 'image' &&
        repeatingHeaderSigs.has(normalizeHeaderFooterSignature(first.text))
      ) {
        page.blocks.shift();
      }
    }
    if (page.blocks.length > 0 && repeatingFooterSigs.size > 0) {
      const last = page.blocks[page.blocks.length - 1];
      if (
        last.type !== 'table' &&
        last.type !== 'image' &&
        repeatingFooterSigs.has(normalizeHeaderFooterSignature(last.text))
      ) {
        page.blocks.pop();
      }
    }
  }

  return { headerBlocks, footerBlocks };
}
