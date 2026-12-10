import html2canvas from 'html2canvas-pro';
import {
  degrees,
  PDFDocument,
  PDFString,
  rgb,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { createYieldController, throwIfAborted } from '../../shared/yieldToMain';
import type { ProgressCallback } from '../../types';
import {
  getCssAliasFamilyForGroup,
  getMetricFontFileName,
  hasUnsupportedGlyphs,
  makeEncodableText,
  PdfFontResolver,
  resolveMetricFontGroup,
  toFontVariant,
  type MetricFontGroup,
} from './docxFontRegistry';

export type VectorPageSize = 'auto' | 'a4' | 'letter';

const TARGET_DIMENSIONS: Record<'a4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const SAFE_LINK_RE = /^(https?:|mailto:|tel:)/i;

const ALIAS_GROUPS: Array<{ aliases: string[]; group: MetricFontGroup }> = [
  { aliases: ['Carlito', 'Calibri', 'Calibri Light'], group: 'carlito' },
  {
    aliases: ['Caladea', 'Cambria', 'Cambria Math', 'Georgia'],
    group: 'caladea',
  },
  {
    aliases: [
      'Liberation Sans',
      'Arial',
      'Helvetica',
      'Segoe UI',
      'Segoe UI Semibold',
      'Segoe UI Light',
      'Aptos',
      'Aptos Display',
      'Tahoma',
      'Verdana',
      'Trebuchet MS',
      'Roboto',
      'Open Sans',
      'Lato',
      'Inter',
      'Noto Sans',
      'DejaVu Sans',
    ],
    group: 'sans',
  },
  {
    aliases: [
      'Liberation Serif',
      'Times New Roman',
      'Times',
      'Garamond',
      'Palatino',
      'Palatino Linotype',
      'Book Antiqua',
      'Century Schoolbook',
    ],
    group: 'serif',
  },
  {
    aliases: [
      'Liberation Mono',
      'Courier New',
      'Consolas',
      'Courier',
      'Lucida Console',
      'DejaVu Sans Mono',
      'Fira Code',
      'Source Code Pro',
    ],
    group: 'mono',
  },
];

const SYNCHRONIZED_ALIAS_SET = new Set(
  ALIAS_GROUPS.flatMap((g) => g.aliases.map((a) => a.toLowerCase())),
);

const NON_LATIN_OR_SYMBOL_RE =
  /[\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u3000-\u9FFF\uAC00-\uD7AF\uF000-\uF8FF]/;

/**
 * Generate local `@font-face` rules so `docx-preview` DOM measurements use the
 * exact same metric-compatible `.ttf` binaries that `pdf-lib` embeds.
 */
export function buildSynchronizedFontFaceCss(): string {
  if (
    typeof window === 'undefined' ||
    !window.location ||
    !/^https?:/i.test(window.location.protocol)
  ) {
    return '';
  }

  const rules: string[] = [];
  const styles: Array<{ bold: boolean; italic: boolean; weight: string; style: string }> =
    [
      { bold: false, italic: false, weight: '400', style: 'normal' },
      { bold: true, italic: false, weight: '700', style: 'normal' },
      { bold: false, italic: true, weight: '400', style: 'italic' },
      { bold: true, italic: true, weight: '700', style: 'italic' },
    ];

  for (const { aliases, group } of ALIAS_GROUPS) {
    for (const st of styles) {
      const file = getMetricFontFileName(
        group,
        toFontVariant(st.bold, st.italic),
      );
      for (const family of aliases) {
        rules.push(
          `@font-face { font-family: "${family}"; src: url("/fonts/${file}") format("truetype"); font-weight: ${st.weight}; font-style: ${st.style}; font-display: block; }`,
        );
      }
    }
  }

  return rules.join('\n');
}

/**
 * Extract embedded `.odttf` fonts that `docx-preview` already deobfuscated into
 * `blob:`/`data:` `@font-face` rules inside `styleContainer`.
 */
export async function extractDocxEmbeddedFonts(
  styleContainer: HTMLElement,
): Promise<Record<string, Uint8Array>> {
  const fonts: Record<string, Uint8Array> = {};
  if (typeof fetch !== 'function') return fonts;

  const styleTags = Array.from(styleContainer.querySelectorAll('style'));
  const faceRe = /@font-face\s*\{([^}]+)\}/gi;
  const familyRe = /font-family\s*:\s*['"]?([^;'"]+)['"]?/i;
  const srcRe = /src\s*:\s*url\((['"]?)([^)'"]+)\1\)/i;
  const weightRe = /font-weight\s*:\s*([^;]+)/i;
  const styleRe = /font-style\s*:\s*([^;]+)/i;

  for (const tag of styleTags) {
    const css = tag.textContent ?? '';
    let match: RegExpExecArray | null;
    while ((match = faceRe.exec(css))) {
      const body = match[1];
      const familyMatch = familyRe.exec(body);
      const srcMatch = srcRe.exec(body);
      if (!familyMatch || !srcMatch) continue;

      const family = familyMatch[1].trim().toLowerCase();
      if (SYNCHRONIZED_ALIAS_SET.has(family)) continue;
      const url = srcMatch[2].trim();
      if (!url.startsWith('blob:') && !url.startsWith('data:')) continue;

      const weight = (weightRe.exec(body)?.[1] ?? '').toLowerCase();
      const fStyle = (styleRe.exec(body)?.[1] ?? '').toLowerCase();
      const bold = weight.includes('bold') || parseInt(weight, 10) >= 600;
      const italic = fStyle.includes('italic');
      const variant = toFontVariant(bold, italic);

      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length > 0) {
          fonts[`${family}::${variant}`] = bytes;
        }
      } catch {
        // Ignore broken embedded font URL
      }
    }
  }

  return fonts;
}

function pickMatchedFontFamily(
  fontFamilyCss: string,
  embeddedFamilies?: Set<string>,
): { isFirstMatched: boolean; resolvedFamily: string } {
  const candidates = fontFamilyCss
    .split(',')
    .map((s) => s.replace(/['"]/g, '').trim())
    .filter(Boolean);
  for (let i = 0; i < candidates.length; i++) {
    const lower = candidates[i].toLowerCase();
    if (SYNCHRONIZED_ALIAS_SET.has(lower) || embeddedFamilies?.has(lower)) {
      return { isFirstMatched: i === 0, resolvedFamily: candidates[i] };
    }
  }
  return {
    isFirstMatched: false,
    resolvedFamily: getCssAliasFamilyForGroup(
      resolveMetricFontGroup(fontFamilyCss),
    ),
  };
}

/**
 * Lock unembedded non-standard Office/OS fonts inside `bodyContainer` to the exact
 * synchronized metric-compatible font family so DOM line-break measurements and
 * `pdf-lib` text widths cannot diverge and cause overlapping spans.
 */
export function synchronizeVectorDomFonts(
  bodyContainer: HTMLElement,
  embeddedFonts: Record<string, Uint8Array>,
): void {
  if (typeof window === 'undefined') return;
  const embeddedFamilies = new Set(
    Object.keys(embeddedFonts).map((k) => k.split('::')[0].toLowerCase()),
  );

  const elements = Array.from(bodyContainer.querySelectorAll<HTMLElement>('*'));
  for (const el of elements) {
    const tag = el.tagName.toUpperCase();
    if (tag === 'STYLE' || tag === 'SCRIPT' || el.closest('svg, math')) continue;

    // Only touch elements that actually own text nodes directly
    let directText = '';
    for (let i = 0; i < el.childNodes.length; i++) {
      if (el.childNodes[i].nodeType === Node.TEXT_NODE) {
        directText += el.childNodes[i].textContent ?? '';
      }
    }
    if (!directText.trim() || NON_LATIN_OR_SYMBOL_RE.test(directText)) continue;

    const cs = window.getComputedStyle(el);
    if (!cs.fontFamily?.trim()) continue;
    const { isFirstMatched, resolvedFamily } = pickMatchedFontFamily(
      cs.fontFamily,
      embeddedFamilies,
    );
    if (isFirstMatched) continue;

    el.style.fontFamily = `"${resolvedFamily}"`;
  }
}

interface ParsedRgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseCssRgba(raw: string | null | undefined): ParsedRgba | null {
  if (!raw) return null;
  const m =
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/i.exec(
      raw.trim(),
    );
  if (!m) return null;
  const r = Number(m[1]) / 255;
  const g = Number(m[2]) / 255;
  const b = Number(m[3]) / 255;
  const a = m[4] !== undefined ? Number(m[4]) : 1;
  if (a <= 0.01) return null;
  return { r, g, b, a };
}

function isNearWhite(c: ParsedRgba): boolean {
  return c.r >= 0.985 && c.g >= 0.985 && c.b >= 0.985;
}

function isElementVisible(el: Element): boolean {
  let curr: Element | null = el;
  while (curr) {
    const cs = window.getComputedStyle(curr);
    if (
      cs.display === 'none' ||
      cs.visibility === 'hidden' ||
      parseFloat(cs.opacity) <= 0.01
    ) {
      return false;
    }
    if (curr.tagName.toUpperCase() === 'SECTION') break;
    curr = curr.parentElement;
  }
  return true;
}

interface LineFragment {
  text: string;
  rect: DOMRect;
}

function filterVisibleRects(rects: DOMRectList | DOMRect[]): DOMRect[] {
  const out: DOMRect[] = [];
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (r.width > 0.2 && r.height > 0.2) {
      out.push(r);
    }
  }
  return out;
}

function unionDomRects(rects: readonly DOMRect[]): DOMRect {
  let left = rects[0].left;
  let top = rects[0].top;
  let right = rects[0].right;
  let bottom = rects[0].bottom;
  for (let i = 1; i < rects.length; i++) {
    const r = rects[i];
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  return new DOMRect(left, top, right - left, bottom - top);
}

function clusterVisualLines(
  rects: readonly DOMRect[],
  vertical: boolean,
): DOMRect[][] {
  if (rects.length === 0) return [];
  const clusters: Array<{ center: number; maxSpan: number; items: DOMRect[] }> = [];

  for (const r of rects) {
    const center = vertical ? r.left + r.width / 2 : r.top + r.height / 2;
    const span = vertical ? r.width : r.height;
    let matched = clusters.find(
      (c) => Math.abs(c.center - center) <= Math.max(2.5, Math.max(c.maxSpan, span) * 0.45),
    );
    if (!matched) {
      matched = { center, maxSpan: span, items: [r] };
      clusters.push(matched);
    } else {
      matched.items.push(r);
      if (span > matched.maxSpan) matched.maxSpan = span;
    }
  }

  return clusters.map((c) => c.items);
}

/**
 * Split a DOM `Text` node into per-visual-line fragments using `Range.getClientRects()`,
 * taking an `O(1)` fast path when the text node sits on a single line and binary
 * searching line boundaries only when it wraps.
 */
function extractTextNodeLineFragments(
  textNode: Text,
  cs: CSSStyleDeclaration,
): LineFragment[] {
  const raw = textNode.data;
  if (!raw || !/\S/.test(raw)) return [];

  const wm = (cs.writingMode || '').toLowerCase();
  const isVertical = wm.startsWith('vertical') || wm.startsWith('sideways');
  const preserveWs = (cs.whiteSpace || '').startsWith('pre');

  const range = document.createRange();
  range.selectNodeContents(textNode);
  const fullRects = filterVisibleRects(range.getClientRects());
  if (fullRects.length === 0) return [];

  const buildChunkFragment = (
    segStart: number,
    segEnd: number,
    segRects: DOMRect[],
  ): LineFragment | null => {
    const rawSlice = raw.slice(segStart, segEnd);
    if (!/\S/.test(rawSlice) || segRects.length === 0) return null;
    if (!preserveWs) {
      const leadMatch = /^\s+/.exec(rawSlice);
      if (leadMatch) {
        const nonWsStart = segStart + leadMatch[0].length;
        range.setStart(textNode, nonWsStart);
        range.setEnd(textNode, segEnd);
        const nonWsRects = filterVisibleRects(range.getClientRects());
        if (nonWsRects.length === 0) return null;
        const fullRect = unionDomRects(segRects);
        const trimmedRect = unionDomRects(nonWsRects);
        // Trim only if CSS collapsed the leading whitespace (or after a line wrap)
        if (segStart > 0 || Math.abs(trimmedRect.left - fullRect.left) <= 0.3) {
          return { text: raw.slice(nonWsStart, segEnd), rect: trimmedRect };
        }
        return { text: rawSlice, rect: fullRect };
      }
    }
    return { text: rawSlice, rect: unionDomRects(segRects) };
  };

  const fullLines = clusterVisualLines(fullRects, isVertical);
  if (fullLines.length <= 1) {
    const single = buildChunkFragment(0, raw.length, fullRects);
    return single ? [single] : [];
  }

  // Binary search split offsets where visual line count exceeds 1
  const fragments: LineFragment[] = [];
  let start = 0;
  const total = raw.length;

  while (start < total) {
    if (start > 0 && !preserveWs) {
      while (start < total && /\s/.test(raw[start])) {
        start++;
      }
      if (start >= total) break;
    }

    let lo = start + 1;
    let hi = total;
    let bestEnd = start + 1;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      range.setStart(textNode, start);
      range.setEnd(textNode, mid);
      const rects = filterVisibleRects(range.getClientRects());
      const lines = clusterVisualLines(rects, isVertical);
      if (lines.length <= 1) {
        bestEnd = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    range.setStart(textNode, start);
    range.setEnd(textNode, bestEnd);
    const segRects = filterVisibleRects(range.getClientRects());
    const frag = buildChunkFragment(start, bestEnd, segRects);
    if (frag) {
      fragments.push(frag);
    }
    start = bestEnd;
  }

  return fragments;
}

async function embedDomImage(
  pdfDoc: PDFDocument,
  imgEl: HTMLImageElement,
  cache: Map<string, PDFImage>,
): Promise<PDFImage | null> {
  const src = imgEl.currentSrc || imgEl.src;
  if (!src) return null;
  const cached = cache.get(src);
  if (cached) return cached;

  try {
    const res = await fetch(src);
    if (res.ok) {
      const bytes = new Uint8Array(await res.arrayBuffer());
      const mime = (res.headers.get('content-type') ?? '').toLowerCase();
      let embedded: PDFImage | null = null;
      if (
        mime.includes('png') ||
        (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e)
      ) {
        embedded = await pdfDoc.embedPng(bytes);
      } else if (
        mime.includes('jpeg') ||
        mime.includes('jpg') ||
        (bytes[0] === 0xff && bytes[1] === 0xd8)
      ) {
        embedded = await pdfDoc.embedJpg(bytes);
      }
      if (embedded) {
        cache.set(src, embedded);
        return embedded;
      }
    }
  } catch {
    // Fallback to canvas re-encoding below
  }

  try {
    const w = imgEl.naturalWidth || Math.round(imgEl.getBoundingClientRect().width);
    const h = imgEl.naturalHeight || Math.round(imgEl.getBoundingClientRect().height);
    if (w <= 0 || h <= 0) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(imgEl, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (!blob) return null;
    const pngBytes = new Uint8Array(await readBlobAsArrayBuffer(blob));
    const embedded = await pdfDoc.embedPng(pngBytes);
    cache.set(src, embedded);
    return embedded;
  } catch {
    return null;
  }
}

function addPdfLinkAnnotation(
  pdfDoc: PDFDocument,
  page: PDFPage,
  xMin: number,
  yMin: number,
  xMax: number,
  yMax: number,
  url: string,
): void {
  if (!SAFE_LINK_RE.test(url)) return;
  const annot = pdfDoc.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [xMin, yMin, xMax, yMax],
    Border: [0, 0, 0],
    A: {
      Type: 'Action',
      S: 'URI',
      URI: PDFString.of(url),
    },
  });
  page.node.addAnnot(pdfDoc.context.register(annot));
}

function getBorderDashArray(style: string, widthPt: number): number[] | undefined {
  if (style === 'dashed') return [Math.max(2, widthPt * 3), Math.max(1.5, widthPt * 2)];
  if (style === 'dotted') return [Math.max(0.8, widthPt), Math.max(1.2, widthPt * 1.5)];
  return undefined;
}

/**
 * Render an array of already-paginated `<section class="docx">` page elements
 * into a native, searchable vector PDF via `pdf-lib` + `@pdf-lib/fontkit`.
 */
export async function renderPaginatedDomPagesToVectorPdf(
  paginatedSections: readonly HTMLElement[],
  options: {
    pageSize: VectorPageSize;
    embeddedFonts?: Record<string, Uint8Array>;
  },
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontResolver = new PdfFontResolver(pdfDoc, options.embeddedFonts);
  const embeddedFamilySet = new Set(
    Object.keys(options.embeddedFonts ?? {}).map((k) =>
      k.split('::')[0].toLowerCase(),
    ),
  );
  const imageCache = new Map<string, PDFImage>();
  const yieldIfNeeded = createYieldController(undefined, signal);
  const totalPages = Math.max(1, paginatedSections.length);

  for (let idx = 0; idx < paginatedSections.length; idx++) {
    throwIfAborted(signal);
    const pageEl = paginatedSections[idx];
    onProgress?.({
      phase: 'processing',
      current: idx + 1,
      total: totalPages,
      percent: Math.round(35 + ((idx + 0.5) / totalPages) * 55),
    });

    const pageRect = pageEl.getBoundingClientRect();
    const widthPx = pageRect.width || pageEl.offsetWidth || 794;
    const heightPx = pageRect.height || pageEl.offsetHeight || 1123;
    const sourceWidthPt = widthPx * 0.75;
    const sourceHeightPt = heightPx * 0.75;
    const isLandscape = sourceWidthPt > sourceHeightPt;

    let pdfWidthPt = sourceWidthPt;
    let pdfHeightPt = sourceHeightPt;
    if (options.pageSize !== 'auto') {
      const [baseW, baseH] = TARGET_DIMENSIONS[options.pageSize];
      pdfWidthPt = isLandscape ? baseH : baseW;
      pdfHeightPt = isLandscape ? baseW : baseH;
    }

    const fitRatio =
      options.pageSize === 'auto'
        ? 1
        : Math.min(pdfWidthPt / sourceWidthPt, pdfHeightPt / sourceHeightPt);
    const drawW = sourceWidthPt * fitRatio;
    const drawH = sourceHeightPt * fitRatio;
    const offsetX = (pdfWidthPt - drawW) / 2;
    const offsetY = (pdfHeightPt - drawH) / 2;
    const pxToPt = 0.75 * fitRatio;

    const toPdfX = (domX: number) => offsetX + (domX - pageRect.left) * pxToPt;
    const toPdfYTop = (domY: number) =>
      offsetY + drawH - (domY - pageRect.top) * pxToPt;

    const pdfPage = pdfDoc.addPage([pdfWidthPt, pdfHeightPt]);
    pdfPage.drawRectangle({
      x: 0,
      y: 0,
      width: pdfWidthPt,
      height: pdfHeightPt,
      color: rgb(1, 1, 1),
    });

    // Pass 1: Vector backgrounds & borders
    const elements = Array.from(pageEl.querySelectorAll('*'));
    for (const el of elements) {
      const tag = el.tagName.toUpperCase();
      if (tag === 'STYLE' || tag === 'SCRIPT' || el.closest('svg, math')) {
        continue;
      }
      if (!isElementVisible(el)) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const cs = window.getComputedStyle(el);
      const x = toPdfX(rect.left);
      const w = rect.width * pxToPt;
      const h = rect.height * pxToPt;
      const yBottom = toPdfYTop(rect.bottom);
      const yTop = toPdfYTop(rect.top);

      const bg = parseCssRgba(cs.backgroundColor);
      if (bg && !isNearWhite(bg)) {
        pdfPage.drawRectangle({
          x,
          y: yBottom,
          width: w,
          height: h,
          color: rgb(bg.r, bg.g, bg.b),
          opacity: bg.a < 1 ? bg.a : undefined,
        });
      }

      const drawEdge = (
        widthStr: string,
        styleStr: string,
        colorStr: string,
        x1: number,
        y1: number,
        x2: number,
        y2: number,
      ) => {
        const bwPx = parseFloat(widthStr) || 0;
        if (bwPx <= 0.05 || styleStr === 'none' || styleStr === 'hidden') return;
        const c = parseCssRgba(colorStr);
        if (!c) return;
        const thickness = Math.max(0.4, bwPx * pxToPt);
        pdfPage.drawLine({
          start: { x: x1, y: y1 },
          end: { x: x2, y: y2 },
          thickness,
          color: rgb(c.r, c.g, c.b),
          opacity: c.a < 1 ? c.a : undefined,
          dashArray: getBorderDashArray(styleStr, thickness),
        });
      };

      drawEdge(cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor, x, yTop, x + w, yTop);
      drawEdge(
        cs.borderRightWidth,
        cs.borderRightStyle,
        cs.borderRightColor,
        x + w,
        yTop,
        x + w,
        yBottom,
      );
      drawEdge(
        cs.borderBottomWidth,
        cs.borderBottomStyle,
        cs.borderBottomColor,
        x,
        yBottom,
        x + w,
        yBottom,
      );
      drawEdge(cs.borderLeftWidth, cs.borderLeftStyle, cs.borderLeftColor, x, yTop, x, yBottom);
    }

    // Pass 2: Raster images & localized SVG/MathML captures
    const images = Array.from(pageEl.querySelectorAll('img'));
    for (const imgEl of images) {
      if (!isElementVisible(imgEl)) continue;
      const rect = imgEl.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      const embedded = await embedDomImage(pdfDoc, imgEl, imageCache);
      if (!embedded) continue;
      pdfPage.drawImage(embedded, {
        x: toPdfX(rect.left),
        y: toPdfYTop(rect.bottom),
        width: rect.width * pxToPt,
        height: rect.height * pxToPt,
      });
    }

    const vectorComplexEls = Array.from(
      pageEl.querySelectorAll<HTMLElement>('svg, math'),
    ).filter((el) => !el.parentElement?.closest('svg, math'));
    for (const vEl of vectorComplexEls) {
      if (!isElementVisible(vEl)) continue;
      const rect = vEl.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      try {
        const snapCanvas = await html2canvas(vEl, {
          scale: 2,
          backgroundColor: null,
          logging: false,
        });
        const blob = await new Promise<Blob | null>((res) =>
          snapCanvas.toBlob(res, 'image/png'),
        );
        snapCanvas.width = 0;
        snapCanvas.height = 0;
        if (!blob) continue;
        const pngBytes = new Uint8Array(await readBlobAsArrayBuffer(blob));
        const embedded = await pdfDoc.embedPng(pngBytes);
        pdfPage.drawImage(embedded, {
          x: toPdfX(rect.left),
          y: toPdfYTop(rect.bottom),
          width: rect.width * pxToPt,
          height: rect.height * pxToPt,
        });
      } catch {
        // Ignore isolated SVG/Math rasterization failures
      }
    }

    const getElementRotationDegrees = (el: Element): number => {
      let curr: Element | null = el;
      while (curr && curr !== pageEl) {
        const style = window.getComputedStyle(curr);
        const transform = style.transform;
        if (transform && transform !== 'none') {
          const m = /^matrix\(\s*([^,]+),\s*([^,]+)/.exec(transform);
          if (m) {
            const a = parseFloat(m[1]);
            const b = parseFloat(m[2]);
            if (Number.isFinite(a) && Number.isFinite(b)) {
              const deg = Math.round((-Math.atan2(b, a) * 180) / Math.PI);
              if (Math.abs(deg) >= 5) return deg;
            }
          }
        }
        const wm = (style.writingMode || '').toLowerCase();
        if (wm === 'vertical-rl' || wm === 'tb-rl') return -90;
        if (wm === 'sideways-lr') return 90;
        if (wm === 'vertical-lr' || wm === 'sideways-rl') return -90;
        curr = curr.parentElement;
      }
      return 0;
    };

    const isRectOutOfBounds = (r: DOMRect, el: Element): boolean => {
      if (
        r.right < pageRect.left - 2 ||
        r.left > pageRect.right + 2 ||
        r.bottom < pageRect.top - 2 ||
        r.top > pageRect.bottom + 2
      ) {
        return true;
      }
      let curr: Element | null = el.parentElement;
      while (curr && curr !== pageEl) {
        const ov = window.getComputedStyle(curr);
        const clips =
          ov.overflow === 'hidden' ||
          ov.overflow === 'clip' ||
          ov.overflowX === 'hidden' ||
          ov.overflowY === 'hidden';
        if (clips) {
          const ar = curr.getBoundingClientRect();
          if (
            ar.width > 1 &&
            ar.height > 1 &&
            (r.right < ar.left - 2 ||
              r.left > ar.right + 2 ||
              r.bottom < ar.top - 2 ||
              r.top > ar.bottom + 2)
          ) {
            return true;
          }
        }
        curr = curr.parentElement;
      }
      return false;
    };

    const renderUnsupportedFragmentViaCanvas = async (
      text: string,
      cs: CSSStyleDeclaration,
      rect: DOMRect,
    ): Promise<PDFImage | null> => {
      if (typeof document === 'undefined') return null;
      const scale = 3;
      const cw = Math.max(4, Math.ceil(rect.width * scale) + 8);
      const ch = Math.max(4, Math.ceil(rect.height * scale) + 4);
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.scale(scale, scale);
      ctx.font =
        cs.font ||
        `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      ctx.fillStyle = cs.color || '#000000';
      ctx.textBaseline = 'bottom';
      ctx.fillText(text, 0, rect.height);
      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, 'image/png'),
      );
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) return null;
      const pngBytes = new Uint8Array(await readBlobAsArrayBuffer(blob));
      return pdfDoc.embedPng(pngBytes);
    };

    // Pass 3: Selectable vector text & clickable hyperlinks
    const walker = document.createTreeWalker(pageEl, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const textNode = node as Text;
      const parentEl = textNode.parentElement;
      if (!parentEl) continue;
      const tag = parentEl.tagName.toUpperCase();
      if (tag === 'STYLE' || tag === 'SCRIPT' || parentEl.closest('svg, math')) {
        continue;
      }
      if (!isElementVisible(parentEl)) continue;

      const cs = window.getComputedStyle(parentEl);
      const frags = extractTextNodeLineFragments(textNode, cs);
      if (frags.length === 0) continue;

      const fontSizePx = parseFloat(cs.fontSize) || 14;
      const fontSizePt = Math.max(4, fontSizePx * pxToPt);
      const bold =
        parseInt(cs.fontWeight, 10) >= 600 ||
        cs.fontWeight.toLowerCase() === 'bold';
      const italic =
        cs.fontStyle.toLowerCase() === 'italic' ||
        cs.fontStyle.toLowerCase() === 'oblique';
      const { resolvedFamily: primaryFamily } = cs.fontFamily?.trim()
        ? pickMatchedFontFamily(cs.fontFamily, embeddedFamilySet)
        : { resolvedFamily: 'Carlito' };
      const parsedColor = parseCssRgba(cs.color);
      const textColor = parsedColor
        ? rgb(parsedColor.r, parsedColor.g, parsedColor.b)
        : rgb(0, 0, 0);

      const fontEntry = await fontResolver.resolveFont(
        primaryFamily,
        bold,
        italic,
      );

      const rotationDeg = getElementRotationDegrees(parentEl);
      const deco = cs.textDecorationLine || '';
      const hasUnderline = deco.includes('underline');
      const hasStrike = deco.includes('line-through');
      const linkAnchor = parentEl.closest('a[href]') as HTMLAnchorElement | null;
      const href = linkAnchor?.getAttribute('href') ?? '';
      const isJustified = (cs.textAlign || '').toLowerCase() === 'justify';

      for (const frag of frags) {
        if (isRectOutOfBounds(frag.rect, parentEl)) continue;

        const normalizedText = frag.text.replace(/\s+/g, ' ');
        if (!normalizedText.trim()) continue;

        const x = toPdfX(frag.rect.left);
        const yBottom = toPdfYTop(frag.rect.bottom);
        const yTop = toPdfYTop(frag.rect.top);
        const w = frag.rect.width * pxToPt;
        const h = frag.rect.height * pxToPt;

        if (rotationDeg === 0 && hasUnsupportedGlyphs(fontEntry, normalizedText)) {
          try {
            const img = await renderUnsupportedFragmentViaCanvas(
              normalizedText,
              cs,
              frag.rect,
            );
            if (img) {
              pdfPage.drawImage(img, {
                x,
                y: yBottom,
                width: w + (8 / 3) * pxToPt,
                height: h + (4 / 3) * pxToPt,
              });
              if (href && SAFE_LINK_RE.test(href)) {
                addPdfLinkAnnotation(pdfDoc, pdfPage, x, yBottom, x + w, yTop, href);
              }
              continue;
            }
          } catch {
            // Fall through to clean text fallback
          }
        }

        const cleanText = makeEncodableText(fontEntry, normalizedText);
        if (!cleanText.trim()) continue;

        const baselineY =
          yBottom + Math.max(fontSizePt * 0.18, (h - fontSizePt * 0.78) * 0.45);

        if (rotationDeg !== 0) {
          const anchorX =
            rotationDeg > 0 ? toPdfX(frag.rect.right) - fontSizePt * 0.25 : x + fontSizePt * 0.25;
          const anchorY = rotationDeg > 0 ? yBottom : yTop;
          pdfPage.drawText(cleanText, {
            x: anchorX,
            y: anchorY,
            size: fontSizePt,
            font: fontEntry.font,
            color: textColor,
            rotate: degrees(rotationDeg),
          });
          continue;
        }

        const naturalW = fontEntry.font.widthOfTextAtSize(cleanText, fontSizePt);
        let drewJustified = false;
        if (
          isJustified &&
          cleanText.includes(' ') &&
          w > naturalW + 3 &&
          w < naturalW * 2.2
        ) {
          const words = cleanText.trim().split(/\s+/);
          if (words.length >= 2) {
            const wordsW = words.reduce(
              (acc, wd) => acc + fontEntry.font.widthOfTextAtSize(wd, fontSizePt),
              0,
            );
            const gapW = (w - wordsW) / (words.length - 1);
            if (gapW > 0) {
              let curX = x;
              for (const wd of words) {
                pdfPage.drawText(wd, {
                  x: curX,
                  y: baselineY,
                  size: fontSizePt,
                  font: fontEntry.font,
                  color: textColor,
                });
                curX += fontEntry.font.widthOfTextAtSize(wd, fontSizePt) + gapW;
              }
              drewJustified = true;
            }
          }
        }

        if (!drewJustified) {
          pdfPage.drawText(cleanText, {
            x,
            y: baselineY,
            size: fontSizePt,
            font: fontEntry.font,
            color: textColor,
          });
        }

        if (hasUnderline) {
          pdfPage.drawLine({
            start: { x, y: baselineY - 1.2 },
            end: { x: x + w, y: baselineY - 1.2 },
            thickness: Math.max(0.45, fontSizePt * 0.06),
            color: textColor,
          });
        }
        if (hasStrike) {
          pdfPage.drawLine({
            start: { x, y: baselineY + fontSizePt * 0.3 },
            end: { x: x + w, y: baselineY + fontSizePt * 0.3 },
            thickness: Math.max(0.45, fontSizePt * 0.06),
            color: textColor,
          });
        }
        if (href && SAFE_LINK_RE.test(href)) {
          addPdfLinkAnnotation(pdfDoc, pdfPage, x, yBottom, x + w, yTop, href);
        }
      }
    }

    await yieldIfNeeded();
  }

  return pdfDoc.save();
}
