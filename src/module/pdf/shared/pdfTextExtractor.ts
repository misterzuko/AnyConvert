import type {
  PDFDocumentProxy,
  TextItem,
} from 'pdfjs-dist/types/src/display/api';
import type { ProgressCallback } from '../../types';
import { createYieldController } from '../../shared/yieldToMain';

export interface TextSpan {
  text: string;
  bold: boolean;
  italic: boolean;
}

export type ExtractedBlock =
  | {
      type: 'heading';
      level: 1 | 2 | 3;
      text: string;
      spans: TextSpan[];
    }
  | {
      type: 'list-item';
      ordered: boolean;
      marker: string;
      text: string;
      spans: TextSpan[];
    }
  | {
      type: 'paragraph';
      text: string;
      spans: TextSpan[];
    };

export interface ExtractedPage {
  pageNumber: number;
  blocks: ExtractedBlock[];
}

export interface ExtractedPdfDocument {
  pages: ExtractedPage[];
  pageCount: number;
  wordCount: number;
  blockCount: number;
  hasText: boolean;
}

interface PositionedItem {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  bold: boolean;
  italic: boolean;
}

interface VisualLine {
  y: number;
  fontSize: number;
  text: string;
  spans: TextSpan[];
  isMostlyBold: boolean;
}

const BULLET_PREFIX_RE = /^([•●◦▪▫‣⁃\-*–—])\s+(.+)$/;
const ORDERED_PREFIX_RE = /^(\d{1,3}[.)])\s+(.+)$/;

function isTextItem(item: unknown): item is TextItem {
  return (
    typeof item === 'object' &&
    item !== null &&
    'str' in item &&
    typeof (item as TextItem).str === 'string'
  );
}

function detectFontStyle(fontName: string): { bold: boolean; italic: boolean } {
  const lower = fontName.toLowerCase();
  const bold =
    lower.includes('bold') ||
    lower.includes('black') ||
    lower.includes('heavy') ||
    lower.includes('semibold') ||
    lower.includes('demi') ||
    /[-_]bd\b/.test(lower);
  const italic =
    lower.includes('italic') ||
    lower.includes('oblique') ||
    /[-_]it\b/.test(lower);
  return { bold, italic };
}

function normalizeSpans(spans: TextSpan[]): TextSpan[] {
  const merged: TextSpan[] = [];
  for (const span of spans) {
    if (!span.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.bold === span.bold && prev.italic === span.italic) {
      prev.text += span.text;
    } else {
      merged.push({ ...span });
    }
  }
  return merged;
}

function buildVisualLines(items: readonly PositionedItem[]): VisualLine[] {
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

    for (let i = 0; i < group.length; i++) {
      const item = group[i];
      const prev = i > 0 ? group[i - 1] : null;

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
      });
    }

    const spans = normalizeSpans(rawSpans);
    const joinedText = spans
      .map((s) => s.text)
      .join('')
      .replace(/[ \t]+/g, ' ')
      .trim();

    if (!joinedText) continue;

    // Trim leading/trailing whitespace on boundary spans to match joinedText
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
      fontSize: avgFontSize,
      text: joinedText,
      spans: cleanSpans,
      isMostlyBold: totalChars > 0 && boldChars / totalChars >= 0.75,
    });
  }

  return visualLines;
}

function computeMedianFontSize(allPagesLines: readonly VisualLine[][]): number {
  const sizes: number[] = [];
  for (const lines of allPagesLines) {
    for (const line of lines) {
      if (line.text.length >= 3) {
        sizes.push(Math.round(line.fontSize * 10) / 10);
      }
    }
  }
  if (sizes.length === 0) return 12;
  sizes.sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length / 2)];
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

function appendSpanInPlace(spans: TextSpan[], next: TextSpan): void {
  if (!next.text) return;
  const last = spans[spans.length - 1];
  if (last && last.bold === next.bold && last.italic === next.italic) {
    last.text += next.text;
  } else {
    spans.push({ text: next.text, bold: next.bold, italic: next.italic });
  }
}

function appendLineToParagraph(
  target: { text: string; spans: TextSpan[] },
  line: VisualLine,
): void {
  const endsWithHyphen = /[A-Za-z0-9]-$/.test(target.text);
  if (endsWithHyphen && /^[a-z]/.test(line.text)) {
    target.text = `${target.text.slice(0, -1)}${line.text}`;
    const lastSpan = target.spans[target.spans.length - 1];
    if (lastSpan && lastSpan.text.endsWith('-')) {
      lastSpan.text = lastSpan.text.slice(0, -1);
      if (lastSpan.text.length === 0) {
        target.spans.pop();
      }
    }
    for (let i = 0; i < line.spans.length; i++) {
      appendSpanInPlace(target.spans, line.spans[i]);
    }
  } else {
    target.text = `${target.text} ${line.text}`;
    appendSpanInPlace(target.spans, { text: ' ', bold: false, italic: false });
    for (let i = 0; i < line.spans.length; i++) {
      appendSpanInPlace(target.spans, line.spans[i]);
    }
  }
}

/**
 * Convert visual lines of a page into semantic blocks (headings, list items, paragraphs).
 */
export function buildBlocksFromLines(
  lines: readonly VisualLine[],
  bodyFontSize: number,
): ExtractedBlock[] {
  const blocks: ExtractedBlock[] = [];
  let currentParagraph: {
    type: 'paragraph';
    text: string;
    spans: TextSpan[];
    lastY: number;
    lastFontSize: number;
  } | null = null;

  const flushParagraph = () => {
    if (currentParagraph) {
      blocks.push({
        type: 'paragraph',
        text: currentParagraph.text,
        spans: currentParagraph.spans,
      });
      currentParagraph = null;
    }
  };

  for (const line of lines) {
    const bulletMatch = line.text.match(BULLET_PREFIX_RE);
    if (bulletMatch) {
      flushParagraph();
      const marker = bulletMatch[1];
      const content = bulletMatch[2].trim();
      const prefixLen = line.text.length - content.length;
      blocks.push({
        type: 'list-item',
        ordered: false,
        marker,
        text: content,
        spans: stripPrefixFromSpans(line.spans, prefixLen),
      });
      continue;
    }

    const orderedMatch = line.text.match(ORDERED_PREFIX_RE);
    if (orderedMatch) {
      flushParagraph();
      const marker = orderedMatch[1];
      const content = orderedMatch[2].trim();
      const prefixLen = line.text.length - content.length;
      blocks.push({
        type: 'list-item',
        ordered: true,
        marker,
        text: content,
        spans: stripPrefixFromSpans(line.spans, prefixLen),
      });
      continue;
    }

    const sizeRatio = bodyFontSize > 0 ? line.fontSize / bodyFontSize : 1;
    const isShortLine = line.text.length <= 130 && !/[.;,]$/.test(line.text);

    if (isShortLine && sizeRatio >= 1.48) {
      flushParagraph();
      blocks.push({
        type: 'heading',
        level: 1,
        text: line.text,
        spans: line.spans,
      });
      continue;
    }

    if (isShortLine && sizeRatio >= 1.22) {
      flushParagraph();
      blocks.push({
        type: 'heading',
        level: 2,
        text: line.text,
        spans: line.spans,
      });
      continue;
    }

    if (
      isShortLine &&
      line.text.length <= 90 &&
      (sizeRatio >= 1.12 || (line.isMostlyBold && sizeRatio >= 1.02))
    ) {
      flushParagraph();
      blocks.push({
        type: 'heading',
        level: 3,
        text: line.text,
        spans: line.spans,
      });
      continue;
    }

    if (currentParagraph) {
      const verticalGap = Math.abs(currentParagraph.lastY - line.y);
      const maxLineGap = Math.max(currentParagraph.lastFontSize, line.fontSize) * 1.7;
      if (verticalGap <= maxLineGap) {
        appendLineToParagraph(currentParagraph, line);
        currentParagraph.lastY = line.y;
        currentParagraph.lastFontSize = line.fontSize;
        continue;
      }
      flushParagraph();
    }

    currentParagraph = {
      type: 'paragraph',
      text: line.text,
      spans: line.spans.map((s) => ({ ...s })),
      lastY: line.y,
      lastFontSize: line.fontSize,
    };
  }

  flushParagraph();
  return blocks;
}

function countWordsFast(text: string): number {
  let count = 0;
  let inWord = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    const isSpace = c === 32 || c === 9 || c === 10 || c === 13 || c === 160;
    if (isSpace) {
      inWord = false;
    } else if (!inWord) {
      inWord = true;
      count++;
    }
  }
  return count;
}

/**
 * Extract structured pages and semantic blocks from a loaded PDF document.
 */
export async function extractPdfDocument(
  pdfDoc: PDFDocumentProxy,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ExtractedPdfDocument> {
  const totalPages = pdfDoc.numPages;
  const perPageLines: VisualLine[][] = [];
  const yieldIfNeeded = createYieldController(undefined, signal);

  // Bounded sliding-window prefetch overlaps PDF.js worker getPage/getTextContent
  // IPC with main-thread visual line reconstruction while bounding memory.
  const PREFETCH_WINDOW = 4;
  type PageTextTask = Promise<
    Awaited<ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['getTextContent']>>
  >;
  const inFlight = new Map<number, PageTextTask>();

  const schedulePageFetch = (pageNum: number) => {
    if (pageNum > totalPages || inFlight.has(pageNum)) return;
    const task = pdfDoc.getPage(pageNum).then(async (page) => {
      try {
        return await page.getTextContent();
      } finally {
        page.cleanup();
      }
    });
    // Attach noop catch so aborted prefetches never trigger unhandled rejections
    task.catch(() => undefined);
    inFlight.set(pageNum, task);
  };

  for (let p = 1; p <= Math.min(totalPages, PREFETCH_WINDOW); p++) {
    schedulePageFetch(p);
  }

  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
    onProgress?.({
      phase: 'processing',
      current: pageNumber,
      total: totalPages,
      percent: Math.round(((pageNumber - 1) / totalPages) * 80) + 10,
    });

    schedulePageFetch(pageNumber + PREFETCH_WINDOW - 1);
    const textContent = await inFlight.get(pageNumber)!;
    inFlight.delete(pageNumber);

    const styles = textContent.styles ?? {};
    const fontStyleCache = new Map<string, { bold: boolean; italic: boolean }>();
    const positionedItems: PositionedItem[] = [];

    for (let i = 0; i < textContent.items.length; i++) {
      const rawItem = textContent.items[i];
      if (!isTextItem(rawItem) || !rawItem.str) continue;

      const transform = rawItem.transform;
      const x = Number(transform?.[4] ?? 0);
      const y = Number(transform?.[5] ?? 0);
      const fontSize =
        Math.hypot(Number(transform?.[0] ?? 0), Number(transform?.[1] ?? 0)) ||
        Math.abs(Number(rawItem.height ?? 12)) ||
        12;

      const fontKey = rawItem.fontName ?? '';
      let style = fontStyleCache.get(fontKey);
      if (!style) {
        const styleEntry = styles[fontKey];
        const fontDescriptor = `${fontKey} ${styleEntry?.fontFamily ?? ''}`;
        style = detectFontStyle(fontDescriptor);
        fontStyleCache.set(fontKey, style);
      }

      positionedItems.push({
        str: rawItem.str,
        x,
        y,
        width: Math.abs(Number(rawItem.width ?? 0)),
        fontSize,
        bold: style.bold,
        italic: style.italic,
      });
    }

    perPageLines.push(buildVisualLines(positionedItems));

    onProgress?.({
      phase: 'processing',
      current: pageNumber,
      total: totalPages,
      percent: Math.round((pageNumber / totalPages) * 80) + 10,
    });

    await yieldIfNeeded();
  }

  const bodyFontSize = computeMedianFontSize(perPageLines);
  const pages: ExtractedPage[] = [];
  let wordCount = 0;
  let blockCount = 0;

  for (let i = 0; i < perPageLines.length; i++) {
    const blocks = buildBlocksFromLines(perPageLines[i], bodyFontSize);
    for (let b = 0; b < blocks.length; b++) {
      blockCount += 1;
      wordCount += countWordsFast(blocks[b].text);
    }
    pages.push({
      pageNumber: i + 1,
      blocks,
    });
    await yieldIfNeeded();
  }

  return {
    pages,
    pageCount: totalPages,
    wordCount,
    blockCount,
    hasText: wordCount > 0,
  };
}
