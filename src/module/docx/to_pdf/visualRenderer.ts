import { renderAsync } from 'docx-preview';
import html2canvas from 'html2canvas-pro';
import { PDFDocument, rgb } from 'pdf-lib';
import { createYieldController, throwIfAborted } from '../../shared/yieldToMain';
import type { ProgressCallback } from '../../types';

export type DocxPdfPageSize = 'auto' | 'a4' | 'letter';
export type DocxPdfQuality = 'standard' | 'high' | 'lossless';

export interface VisualDocxPdfOptions {
  /** Target page size ('auto' matches exact DOCX page dimensions). Default 'auto'. */
  pageSize?: DocxPdfPageSize;
  /** Visual render quality preset. Default 'high' (~288 DPI). */
  quality?: DocxPdfQuality;
  /** Respect explicit Word page breaks (default true). */
  preservePageBreaks?: boolean;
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
`;

async function waitForAssets(container: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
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

  await new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function canvasToBytes(
  canvas: HTMLCanvasElement,
  mime: 'image/jpeg' | 'image/png',
  quality?: number,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode rendered DOCX page'));
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          if (reader.result instanceof ArrayBuffer) {
            resolve(new Uint8Array(reader.result));
          } else {
            reject(new Error('Failed to read encoded page bytes'));
          }
        };
        reader.onerror = () => reject(new Error('Failed to read encoded page bytes'));
        reader.readAsArrayBuffer(blob);
      },
      mime,
      quality,
    );
  });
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

  // Search from bottom (idealY) upward for a 2px-tall pure white horizontal gap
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
 */
function regionHasVisibleContent(
  ctx: CanvasRenderingContext2D,
  width: number,
  startY: number,
  endY: number,
): boolean {
  const h = Math.floor(endY) - Math.floor(startY);
  if (h <= 2 || width <= 0) return false;

  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(0, Math.floor(startY), width, h);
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
    sectionCtx: sectionCanvas.getContext('2d'),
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
  const pageCanvas = document.createElement('canvas');
  pageCanvas.width = pageW;
  pageCanvas.height = targetPageH;

  const pageCtx = pageCanvas.getContext('2d');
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

async function paginateSectionCanvasAsync(
  sectionCanvas: HTMLCanvasElement,
  nominalPageHeightPx: number,
  padTopPx: number,
  padBottomPx: number,
  scale: number,
  yieldIfNeeded: () => Promise<boolean>,
): Promise<HTMLCanvasElement[]> {
  const ctx = createPaginationContext(
    sectionCanvas,
    nominalPageHeightPx,
    padTopPx,
    padBottomPx,
    scale,
  );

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
    await yieldIfNeeded();
  }

  return pages.length > 0 ? pages : [sectionCanvas];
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
): Promise<{ pdfBytes: Uint8Array; pageCount: number } | null> {
  if (typeof document === 'undefined' || !document.body) {
    return null;
  }
  throwIfAborted(signal);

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

    await renderAsync(docxBuffer, bodyContainer, styleContainer, {
      className: 'docx',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: preservePageBreaks,
      ignoreLastRenderedPageBreak: !preservePageBreaks,
      experimental: true,
      useBase64URL: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
    });
    throwIfAborted(signal);

    const overrideStyle = document.createElement('style');
    overrideStyle.textContent = SANDBOX_OVERRIDE_CSS;
    styleContainer.appendChild(overrideStyle);

    await waitForAssets(bodyContainer);
    throwIfAborted(signal);

    const sections = Array.from(
      bodyContainer.querySelectorAll<HTMLElement>('section.docx'),
    );
    const targets = sections.length > 0 ? sections : [bodyContainer];

    // Detect headless environment without real layout dimensions (e.g. jsdom)
    const firstWidth = targets[0]?.offsetWidth ?? 0;
    const firstHeight = targets[0]?.offsetHeight ?? 0;
    if (firstWidth <= 0 || firstHeight <= 0) {
      return null;
    }

    const pdfDoc = await PDFDocument.create();
    const totalSections = targets.length;
    const yieldIfNeeded = createYieldController(undefined, signal);

    for (let idx = 0; idx < totalSections; idx++) {
      throwIfAborted(signal);
      const section = targets[idx];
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

      const sectionCanvas = await html2canvas(section, {
        scale: qualityCfg.scale,
        backgroundColor: '#ffffff',
        useCORS: true,
        allowTaint: true,
        logging: false,
        width: widthPx,
        height: fullHeightPx,
        windowWidth: Math.max(widthPx + 80, 1280),
      });

      await yieldIfNeeded();

      const pageCanvases = await paginateSectionCanvasAsync(
        sectionCanvas,
        nominalHeightPx,
        padTopPx,
        padBottomPx,
        qualityCfg.scale,
        yieldIfNeeded,
      );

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

      for (const pageCanvas of pageCanvases) {
        const imgBytes = await canvasToBytes(
          pageCanvas,
          qualityCfg.mime,
          qualityCfg.jpegQuality,
        );
        const embeddedImage =
          qualityCfg.mime === 'image/png'
            ? await pdfDoc.embedPng(imgBytes)
            : await pdfDoc.embedJpg(imgBytes);

        const page = pdfDoc.addPage([pdfWidthPt, pdfHeightPt]);
        if (pageSize === 'auto') {
          page.drawImage(embeddedImage, {
            x: 0,
            y: 0,
            width: pdfWidthPt,
            height: pdfHeightPt,
          });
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
          page.drawImage(embeddedImage, {
            x: (pdfWidthPt - drawW) / 2,
            y: (pdfHeightPt - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }

        if (pageCanvas !== sectionCanvas) {
          pageCanvas.width = 0;
          pageCanvas.height = 0;
        }
        await yieldIfNeeded();
      }

      sectionCanvas.width = 0;
      sectionCanvas.height = 0;
    }

    const pdfBytes = await pdfDoc.save();
    return { pdfBytes, pageCount: pdfDoc.getPageCount() };
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}
