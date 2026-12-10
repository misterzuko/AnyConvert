import { parseAsync, renderDocument } from 'docx-preview';
import html2canvas from 'html2canvas-pro';
import { PDFDocument, rgb } from 'pdf-lib';
import {
  compressZlib,
  drawFlateImageOnPdfPage,
} from '../../shared/bufferUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { createYieldController, throwIfAborted } from '../../shared/yieldToMain';
import type { ProgressCallback } from '../../types';
import { parseDocxBuffer } from '../shared/docxParser';
import {
  annotateDocxTableHeaders,
  materializeListMarkers,
  paginateSectionElement,
  type WordDocumentLike,
} from './domPaginator';
import {
  buildSynchronizedFontFaceCss,
  extractDocxEmbeddedFonts,
  renderPaginatedDomPagesToVectorPdf,
  synchronizeVectorDomFonts,
} from './domToVectorPdf';
import type { DocxPdfOutputMode } from './docxFallbackPdfCore';

export type DocxPdfPageSize = 'auto' | 'a4' | 'letter';
export type DocxPdfQuality = 'standard' | 'high' | 'lossless';

export interface VisualDocxPdfOptions {
  /** Output engine: 'vector' (default selectable text) or 'visual' (raster snapshot). */
  outputMode?: DocxPdfOutputMode;
  /** Target page size ('auto' matches exact DOCX page dimensions). Default 'auto'. */
  pageSize?: DocxPdfPageSize;
  /** Visual render quality preset. Default 'high' (~288 DPI). */
  quality?: DocxPdfQuality;
  /** Respect explicit Word page breaks (default true). */
  preservePageBreaks?: boolean;
  /** Optional preloaded font buffers keyed by family/file name. */
  preloadedFonts?: Record<string, Uint8Array>;
}

export interface VisualDocxPdfResult {
  pdfBytes: Uint8Array;
  pageCount: number;
  wordCount: number;
  blockCount: number;
}

const QUALITY_SETTINGS: Record<
  DocxPdfQuality,
  { scale: number; mime: 'image/jpeg' | 'image/png'; jpegQuality?: number }
> = {
  standard: { scale: 2, mime: 'image/jpeg', jpegQuality: 0.92 },
  high: { scale: 3, mime: 'image/jpeg', jpegQuality: 0.96 },
  lossless: { scale: 3, mime: 'image/png' },
};

const TARGET_DIMENSIONS: Record<'a4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const SANDBOX_OVERRIDE_CSS = `
.docx-visual-host {
  color: #000000;
  background: #ffffff;
  font-synthesis: weight style;
  -webkit-font-smoothing: antialiased;
}
.docx-visual-host img {
  display: inline-block;
  max-width: none;
}
.docx-visual-host svg {
  display: inline-block;
}
.docx-visual-host table {
  border-collapse: collapse;
}
.docx-visual-host .docx-wrapper {
  background: #ffffff !important;
  padding: 0 !important;
  margin: 0 !important;
  box-shadow: none !important;
  align-items: flex-start !important;
}
.docx-visual-host section.docx {
  background: #ffffff !important;
  box-shadow: none !important;
  margin: 0 !important;
}
.docx-visual-host p.docx-marker-materialized::before {
  content: none !important;
}
`;

async function waitForAssets(container: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      void container.offsetHeight;
      await document.fonts.ready;
      const inFlight = Array.from(document.fonts).filter(
        (f) => f.status === 'loading',
      );
      if (inFlight.length > 0) {
        await Promise.allSettled(inFlight.map((f) => f.loaded));
      }
    } catch {
      // Ignore font readiness errors
    }
  }

  const images = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    images.map(async (img) => {
      if (img.complete && img.naturalWidth > 0) return;
      if (typeof img.decode === 'function') {
        await img.decode().catch(() => undefined);
        return;
      }
      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });
    }),
  );
}

async function canvasToBytes(
  canvas: HTMLCanvasElement,
  mime: 'image/jpeg' | 'image/png',
  quality?: number,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) {
          reject(new Error('Failed to encode rendered DOCX page'));
          return;
        }
        resolve(b);
      },
      mime,
      quality,
    );
  });
  return new Uint8Array(await readBlobAsArrayBuffer(blob));
}

function countWordsInText(text: string): number {
  let count = 0;
  let inWord = false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const isSpace =
      code === 32 || code === 9 || code === 10 || code === 13 || code === 160;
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
 * Scan upward from `idealY` to `minY` to find a horizontal pixel row that is
 * completely white (between lines of text), preventing mid-glyph page cuts.
 */
function findCleanWhitespaceCutY(
  ctx: CanvasRenderingContext2D,
  width: number,
  idealY: number,
  minY: number,
): number {
  const clampedIdeal = Math.floor(idealY);
  const clampedMin = Math.max(1, Math.floor(minY));
  if (clampedIdeal <= clampedMin || width <= 0) return clampedIdeal;

  const bandHeight = clampedIdeal - clampedMin + 1;
  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(0, clampedMin, width, bandHeight);
  } catch {
    return clampedIdeal;
  }

  const data = imageData.data;
  const rowStride = width * 4;

  // Search from bottom (idealY) upward for a pure white horizontal gap
  for (let row = bandHeight - 1; row >= 1; row--) {
    let isWhite = true;
    const offset = row * rowStride;
    // Sample every 2nd pixel horizontally for speed on high-DPI canvases
    for (let x = 0; x < rowStride; x += 8) {
      const r = data[offset + x];
      const g = data[offset + x + 1];
      const b = data[offset + x + 2];
      const a = data[offset + x + 3];
      if (a > 10 && (r < 248 || g < 248 || b < 248)) {
        isWhite = false;
        break;
      }
    }
    if (isWhite) {
      return clampedMin + row;
    }
  }

  return clampedIdeal;
}

/**
 * Check whether a vertical region of `canvas` contains any visible ink.
 * Scans in bounded 256px horizontal strips so normal non-blank pages exit on
 * the very first strip (~1–2 MB readback instead of O(P²) full-section readbacks).
 */
function regionHasVisibleContent(
  ctx: CanvasRenderingContext2D,
  width: number,
  startY: number,
  endY: number,
): boolean {
  const yStart = Math.floor(startY);
  const yEnd = Math.floor(endY);
  if (yEnd - yStart <= 2 || width <= 0) return false;

  const STRIP_HEIGHT = 256;
  for (let y = yStart; y < yEnd; y += STRIP_HEIGHT) {
    const h = Math.min(STRIP_HEIGHT, yEnd - y);
    let imageData: ImageData;
    try {
      imageData = ctx.getImageData(0, y, width, h);
    } catch {
      return true;
    }

    const data = imageData.data;
    for (let i = 0; i < data.length; i += 16) {
      const a = data[i + 3];
      if (a > 12 && (data[i] < 246 || data[i + 1] < 246 || data[i + 2] < 246)) {
        return true;
      }
    }
  }
  return false;
}

interface PaginationContext {
  pageW: number;
  targetPageH: number;
  sectionCtx: CanvasRenderingContext2D | null;
  topMarginScaled: number;
  bottomMarginScaled: number;
}

function createPaginationContext(
  sectionCanvas: HTMLCanvasElement,
  nominalPageHeightPx: number,
  padTopPx: number,
  padBottomPx: number,
  scale: number,
): PaginationContext {
  const targetPageH = Math.max(1, Math.round(nominalPageHeightPx * scale));
  return {
    pageW: sectionCanvas.width,
    targetPageH,
    sectionCtx: sectionCanvas.getContext('2d', { willReadFrequently: true }),
    topMarginScaled: Math.min(
      Math.round(targetPageH * 0.2),
      Math.max(0, Math.round(padTopPx * scale)),
    ),
    bottomMarginScaled: Math.min(
      Math.round(targetPageH * 0.2),
      Math.max(0, Math.round(padBottomPx * scale)),
    ),
  };
}

function sliceNextCanvasPage(
  sectionCanvas: HTMLCanvasElement,
  ctx: PaginationContext,
  srcY: number,
  isFirstSlice: boolean,
  reusableCanvas?: HTMLCanvasElement,
): { pageCanvas: HTMLCanvasElement; nextY: number } | null {
  const { pageW, targetPageH, sectionCtx, topMarginScaled, bottomMarginScaled } =
    ctx;

  if (
    sectionCtx &&
    !regionHasVisibleContent(sectionCtx, pageW, srcY, sectionCanvas.height)
  ) {
    return null;
  }

  const destTop = isFirstSlice ? 0 : topMarginScaled;
  const maxSliceHeight = Math.max(
    Math.round(targetPageH * 0.45),
    targetPageH - destTop - bottomMarginScaled,
  );

  let nextY = Math.min(sectionCanvas.height, srcY + maxSliceHeight);
  if (nextY < sectionCanvas.height && sectionCtx) {
    const minSearchY = srcY + Math.round(maxSliceHeight * 0.65);
    nextY = findCleanWhitespaceCutY(sectionCtx, pageW, nextY, minSearchY);
  }

  const sliceH = Math.max(1, nextY - srcY);
  const pageCanvas = reusableCanvas ?? document.createElement('canvas');
  if (pageCanvas.width !== pageW) pageCanvas.width = pageW;
  if (pageCanvas.height !== targetPageH) pageCanvas.height = targetPageH;

  const pageCtx = pageCanvas.getContext('2d', { alpha: false });
  if (pageCtx) {
    pageCtx.fillStyle = '#ffffff';
    pageCtx.fillRect(0, 0, pageW, targetPageH);
    pageCtx.drawImage(
      sectionCanvas,
      0,
      srcY,
      pageW,
      sliceH,
      0,
      destTop,
      pageW,
      sliceH,
    );
  }

  return { pageCanvas, nextY };
}

/**
 * Slice a rendered section canvas into 1 or more page-sized canvases while
 * preserving top/bottom margins and avoiding mid-line text cuts.
 */
export function paginateSectionCanvas(
  sectionCanvas: HTMLCanvasElement,
  nominalPageHeightPx: number,
  padTopPx: number,
  padBottomPx: number,
  scale: number,
): HTMLCanvasElement[] {
  const ctx = createPaginationContext(
    sectionCanvas,
    nominalPageHeightPx,
    padTopPx,
    padBottomPx,
    scale,
  );

  // Single-page section (within 4% tolerance of nominal page height)
  if (sectionCanvas.height <= Math.round(ctx.targetPageH * 1.04)) {
    return [sectionCanvas];
  }

  const pages: HTMLCanvasElement[] = [];
  let srcY = 0;
  let isFirstSlice = true;

  while (srcY < sectionCanvas.height) {
    const sliced = sliceNextCanvasPage(sectionCanvas, ctx, srcY, isFirstSlice);
    if (!sliced) break;
    pages.push(sliced.pageCanvas);
    srcY = sliced.nextY;
    isFirstSlice = false;
  }

  return pages.length > 0 ? pages : [sectionCanvas];
}

async function embedRenderedCanvasToPdfPage(
  pdfDoc: PDFDocument,
  pageCanvas: HTMLCanvasElement,
  qualityCfg: { scale: number; mime: 'image/jpeg' | 'image/png'; jpegQuality?: number },
  pdfWidthPt: number,
  pdfHeightPt: number,
  sourceWidthPt: number,
  sourceHeightPt: number,
  pageSize: DocxPdfPageSize,
): Promise<void> {
  const page = pdfDoc.addPage([pdfWidthPt, pdfHeightPt]);

  let rect: { x: number; y: number; width: number; height: number };
  if (pageSize === 'auto') {
    rect = { x: 0, y: 0, width: pdfWidthPt, height: pdfHeightPt };
  } else {
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pdfWidthPt,
      height: pdfHeightPt,
      color: rgb(1, 1, 1),
    });
    const fitRatio = Math.min(
      pdfWidthPt / sourceWidthPt,
      pdfHeightPt / sourceHeightPt,
    );
    const drawW = sourceWidthPt * fitRatio;
    const drawH = sourceHeightPt * fitRatio;
    rect = {
      x: (pdfWidthPt - drawW) / 2,
      y: (pdfHeightPt - drawH) / 2,
      width: drawW,
      height: drawH,
    };
  }

  // Lossless mode: bypass canvas PNG encode -> pure-JS UPNG decode -> pako deflate
  // by compressing opaque RGB directly with native zlib into a /FlateDecode XObject.
  if (qualityCfg.mime === 'image/png') {
    try {
      const ctx = pageCanvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        const w = pageCanvas.width;
        const h = pageCanvas.height;
        const rgba = ctx.getImageData(0, 0, w, h).data;
        const totalPixels = w * h;
        const rgbBytes = new Uint8Array(totalPixels * 3);
        for (let i = 0, j = 0; i < totalPixels * 4; i += 4, j += 3) {
          rgbBytes[j] = rgba[i];
          rgbBytes[j + 1] = rgba[i + 1];
          rgbBytes[j + 2] = rgba[i + 2];
        }
        const compressed = await compressZlib(rgbBytes);
        drawFlateImageOnPdfPage(
          pdfDoc,
          page,
          compressed,
          w,
          h,
          'DeviceRGB',
          rect,
        );
        return;
      }
    } catch {
      // Fallback to PNG encode + pdfDoc.embedPng below
    }
  }

  const imgBytes = await canvasToBytes(
    pageCanvas,
    qualityCfg.mime,
    qualityCfg.jpegQuality,
  );
  const embeddedImage =
    qualityCfg.mime === 'image/png'
      ? await pdfDoc.embedPng(imgBytes)
      : await pdfDoc.embedJpg(imgBytes);
  page.drawImage(embeddedImage, rect);
}

/**
 * Visually render a DOCX buffer into high-resolution PDF bytes using
 * `docx-preview` + `html2canvas-pro` + `pdf-lib`.
 *
 * Returns `null` if the current environment lacks a real CSS layout engine
 * (e.g. headless jsdom tests), allowing callers to fall back cleanly.
 */
export async function renderDocxVisuallyToPdfBytes(
  docxBuffer: ArrayBuffer,
  options: VisualDocxPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<VisualDocxPdfResult | null> {
  if (typeof document === 'undefined' || !document.body) {
    return null;
  }
  throwIfAborted(signal);

  const outputMode = options.outputMode ?? 'vector';
  const pageSize = options.pageSize ?? 'auto';
  const quality = options.quality ?? 'high';
  const preservePageBreaks = options.preservePageBreaks ?? true;
  const qualityCfg = QUALITY_SETTINGS[quality];

  const host = document.createElement('div');
  host.className = 'docx-visual-host';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = [
    'position: fixed',
    'left: -12000px',
    'top: 0',
    'z-index: -9999',
    'pointer-events: none',
    'background: #ffffff',
    'color: #000000',
    'overflow: visible',
  ].join(';');

  const styleContainer = document.createElement('div');
  const bodyContainer = document.createElement('div');
  host.appendChild(styleContainer);
  host.appendChild(bodyContainer);
  document.body.appendChild(host);

  try {
    onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 25 });

    const docxRenderOptions = {
      className: 'docx',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: preservePageBreaks,
      ignoreLastRenderedPageBreak: !preservePageBreaks,
      experimental: true,
      useBase64URL: false,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
    };

    const wordDoc = await parseAsync(docxBuffer, docxRenderOptions);
    throwIfAborted(signal);
    const renderedNodes = await renderDocument(wordDoc, docxRenderOptions);
    throwIfAborted(signal);

    for (const node of renderedNodes) {
      if (node.nodeName === 'STYLE') {
        styleContainer.appendChild(node);
      } else {
        bodyContainer.appendChild(node);
      }
    }

    const overrideStyle = document.createElement('style');
    const syncFontCss = buildSynchronizedFontFaceCss();
    const vectorCss =
      outputMode === 'vector'
        ? '.docx-visual-host .docx, .docx-visual-host .docx * { hyphens: none !important; font-kerning: none !important; font-variant-ligatures: none !important; font-feature-settings: "kern" 0, "liga" 0, "clig" 0, "calt" 0, "dlig" 0, "rlig" 0 !important; }'
        : '';
    overrideStyle.textContent = `${SANDBOX_OVERRIDE_CSS}\n${vectorCss}\n${syncFontCss}`;
    styleContainer.appendChild(overrideStyle);

    const embeddedDocxFonts =
      outputMode === 'vector'
        ? await extractDocxEmbeddedFonts(styleContainer)
        : {};
    if (outputMode === 'vector') {
      synchronizeVectorDomFonts(bodyContainer, embeddedDocxFonts);
    }

    let fallbackHeaderFlags: boolean[][] | undefined;
    try {
      const parsedForHeaders = await parseDocxBuffer(docxBuffer);
      fallbackHeaderFlags = parsedForHeaders.blocks
        .filter((b): b is Extract<typeof b, { type: 'table' }> => b.type === 'table')
        .map((b) =>
          (b.structuredRows ?? []).map((row) => Boolean(row.isHeader)),
        );
    } catch {
      fallbackHeaderFlags = undefined;
    }

    annotateDocxTableHeaders(
      bodyContainer,
      wordDoc as WordDocumentLike,
      fallbackHeaderFlags,
    );
    materializeListMarkers(bodyContainer, wordDoc as WordDocumentLike, 'docx');

    await waitForAssets(bodyContainer);
    throwIfAborted(signal);

    const sections = Array.from(
      bodyContainer.querySelectorAll<HTMLElement>('section.docx'),
    );
    const rawTargets = sections.length > 0 ? sections : [bodyContainer];

    // Detect headless environment without real layout dimensions (e.g. jsdom)
    const firstWidth = rawTargets[0]?.offsetWidth ?? 0;
    const firstHeight = rawTargets[0]?.offsetHeight ?? 0;
    if (firstWidth <= 0 || firstHeight <= 0) {
      return null;
    }

    const wordCount = countWordsInText(bodyContainer.textContent ?? '');
    const blockCount =
      bodyContainer.querySelectorAll('p, table, h1, h2, h3, h4, h5, h6, li')
        .length || rawTargets.length;

    // DOM-aware block & <tr> pagination before rendering vector or visual pages
    const paginatedPages: HTMLElement[] = [];
    for (const sec of rawTargets) {
      if (sec.tagName.toUpperCase() === 'SECTION') {
        const split = paginateSectionElement(sec);
        paginatedPages.push(...split);
      } else {
        paginatedPages.push(sec);
      }
    }

    // Mount paginated pages inside wrapper so computed styles & rects stay live
    const wrapper = bodyContainer.querySelector<HTMLElement>('.docx-wrapper');
    if (wrapper && sections.length > 0 && paginatedPages.length !== sections.length) {
      wrapper.innerHTML = '';
      for (const pageSec of paginatedPages) {
        wrapper.appendChild(pageSec);
      }
    }

    if (outputMode === 'vector') {
      const mergedFonts = {
        ...embeddedDocxFonts,
        ...(options.preloadedFonts ?? {}),
      };
      const pdfBytes = await renderPaginatedDomPagesToVectorPdf(
        paginatedPages,
        { pageSize, embeddedFonts: mergedFonts },
        onProgress,
        signal,
      );
      return {
        pdfBytes,
        pageCount: paginatedPages.length,
        wordCount,
        blockCount,
      };
    }

    const pdfDoc = await PDFDocument.create();
    const totalSections = paginatedPages.length;
    const yieldIfNeeded = createYieldController(undefined, signal);
    const reusablePageCanvas = document.createElement('canvas');

    try {
      for (let idx = 0; idx < totalSections; idx++) {
        throwIfAborted(signal);
        const section = paginatedPages[idx];
        onProgress?.({
          phase: 'processing',
          current: idx + 1,
          total: totalSections,
          percent: Math.round(35 + ((idx + 0.5) / totalSections) * 55),
        });
        await yieldIfNeeded();

        const computed = window.getComputedStyle(section);
        const widthPx = section.offsetWidth;
        const fullHeightPx = Math.max(section.offsetHeight, section.scrollHeight);
        const nominalHeightPx =
          parseFloat(computed.minHeight) ||
          parseFloat(computed.height) ||
          Math.round(widthPx * (841.89 / 595.28));
        const padTopPx = parseFloat(computed.paddingTop) || 48;
        const padBottomPx = parseFloat(computed.paddingBottom) || 48;

        // Prevent html2canvas from cloning the entire app DOM, Tailwind CSS,
        // and all N-1 sibling DOCX sections on every section capture (O(N^2)).
        const sectionCanvas = await html2canvas(section, {
          scale: qualityCfg.scale,
          backgroundColor: '#ffffff',
          useCORS: true,
          allowTaint: true,
          logging: false,
          width: widthPx,
          height: fullHeightPx,
          windowWidth: Math.max(widthPx + 80, 1280),
          ignoreElements: (el) => {
            if (el === host || el === styleContainer || el === bodyContainer || el === section) {
              return false;
            }
            if (el.parentElement === document.body) {
              return true;
            }
            if (
              (el.tagName === 'STYLE' ||
                (el.tagName === 'LINK' &&
                  (el as HTMLLinkElement).rel === 'stylesheet')) &&
              !styleContainer.contains(el)
            ) {
              return true;
            }
            if (
              el.tagName === 'SECTION' &&
              el.classList.contains('docx') &&
              el !== section
            ) {
              return true;
            }
            return false;
          },
        });

        await yieldIfNeeded();

        const sourceWidthPt = widthPx * 0.75;
        const sourceHeightPt = nominalHeightPx * 0.75;
        const isLandscape = sourceWidthPt > sourceHeightPt;

        let pdfWidthPt = sourceWidthPt;
        let pdfHeightPt = sourceHeightPt;
        if (pageSize !== 'auto') {
          const [baseW, baseH] = TARGET_DIMENSIONS[pageSize];
          pdfWidthPt = isLandscape ? baseH : baseW;
          pdfHeightPt = isLandscape ? baseW : baseH;
        }

        const pagCtx = createPaginationContext(
          sectionCanvas,
          nominalHeightPx,
          padTopPx,
          padBottomPx,
          qualityCfg.scale,
        );

        if (sectionCanvas.height <= Math.round(pagCtx.targetPageH * 1.04)) {
          await embedRenderedCanvasToPdfPage(
            pdfDoc,
            sectionCanvas,
            qualityCfg,
            pdfWidthPt,
            pdfHeightPt,
            sourceWidthPt,
            sourceHeightPt,
            pageSize,
          );
          await yieldIfNeeded();
        } else {
          let srcY = 0;
          let isFirstSlice = true;
          let emittedAny = false;

          while (srcY < sectionCanvas.height) {
            throwIfAborted(signal);
            const sliced = sliceNextCanvasPage(
              sectionCanvas,
              pagCtx,
              srcY,
              isFirstSlice,
              reusablePageCanvas,
            );
            if (!sliced) break;
            emittedAny = true;

            await embedRenderedCanvasToPdfPage(
              pdfDoc,
              sliced.pageCanvas,
              qualityCfg,
              pdfWidthPt,
              pdfHeightPt,
              sourceWidthPt,
              sourceHeightPt,
              pageSize,
            );

            srcY = sliced.nextY;
            isFirstSlice = false;
            await yieldIfNeeded();
          }

          if (!emittedAny) {
            await embedRenderedCanvasToPdfPage(
              pdfDoc,
              sectionCanvas,
              qualityCfg,
              pdfWidthPt,
              pdfHeightPt,
              sourceWidthPt,
              sourceHeightPt,
              pageSize,
            );
          }
        }

        sectionCanvas.width = 0;
        sectionCanvas.height = 0;
      }
    } finally {
      reusablePageCanvas.width = 0;
      reusablePageCanvas.height = 0;
    }

    const pdfBytes = await pdfDoc.save();
    return {
      pdfBytes,
      pageCount: pdfDoc.getPageCount(),
      wordCount,
      blockCount,
    };
  } finally {
    if (typeof URL.revokeObjectURL === 'function') {
      for (const img of bodyContainer.querySelectorAll('img[src^="blob:"]')) {
        URL.revokeObjectURL((img as HTMLImageElement).src);
      }
    }
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}
