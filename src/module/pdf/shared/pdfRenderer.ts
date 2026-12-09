import type {
  PDFDocumentProxy,
  PDFPageProxy,
} from 'pdfjs-dist/types/src/display/api';
import {
  ConverterError,
  type ConvertedArtifact,
  type ProgressCallback,
} from '../../types';
import { createYieldController, throwIfAborted } from '../../shared/yieldToMain';
import { getBaseFileName, padPageNumber } from './downloadUtils';

export interface RenderPdfToImagesOptions {
  mimeType: 'image/jpeg' | 'image/png';
  extension: 'jpg' | 'png';
  scale?: number;
  quality?: number;
  transparentBackground?: boolean;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/jpeg' | 'image/png',
  quality?: number,
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(
            new ConverterError(
              'CONVERSION_FAILED',
              `Failed to encode canvas as ${mimeType}.`,
            ),
          );
          return;
        }
        resolve(blob);
      },
      mimeType,
      mimeType === 'image/jpeg' ? quality : undefined,
    );
  });
}

interface CanvasSlot {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  pendingEncode: Promise<void> | null;
}

/**
 * Render every page of a loaded PDF document to raster image blobs (JPG or PNG).
 *
 * Uses double-buffered reusable canvases + 1-page-ahead prefetching so PDF.js
 * worker parsing, main-thread Canvas2D rendering, and background-thread
 * `canvas.toBlob()` compression overlap cleanly with bounded memory (<= 2 canvases).
 */
export async function renderPdfPagesToImages(
  pdfDoc: PDFDocumentProxy,
  sourceFileName: string,
  options: RenderPdfToImagesOptions,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConvertedArtifact[]> {
  const totalPages = pdfDoc.numPages;
  const baseName = getBaseFileName(sourceFileName);
  const scale = Math.min(4, Math.max(0.5, options.scale ?? 2));
  const quality =
    options.mimeType === 'image/jpeg'
      ? Math.min(1, Math.max(0.1, options.quality ?? 0.92))
      : undefined;
  const useTransparent =
    options.mimeType === 'image/png' && Boolean(options.transparentBackground);

  const artifacts = new Array<ConvertedArtifact>(totalPages);
  const yieldIfNeeded = createYieldController(undefined, signal);

  const slotCount = totalPages > 1 ? 2 : 1;
  const slots: CanvasSlot[] = [];
  for (let s = 0; s < slotCount; s++) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: useTransparent });
    if (!context) {
      for (const existing of slots) {
        existing.canvas.width = 0;
        existing.canvas.height = 0;
      }
      throw new ConverterError(
        'CONVERSION_FAILED',
        'Canvas 2D context is not available in this browser.',
      );
    }
    slots.push({ canvas, context, pendingEncode: null });
  }

  let completedCount = 0;
  let nextPagePromise: Promise<PDFPageProxy> | null =
    totalPages > 0 ? pdfDoc.getPage(1) : null;

  try {
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      throwIfAborted(signal);
      onProgress?.({
        phase: 'processing',
        current: pageNumber,
        total: totalPages,
        percent: Math.round(((pageNumber - 1) / totalPages) * 90) + 5,
      });

      const pagePromise = nextPagePromise ?? pdfDoc.getPage(pageNumber);
      // Prefetch next page in the PDF.js worker while rendering the current page
      nextPagePromise =
        pageNumber < totalPages ? pdfDoc.getPage(pageNumber + 1) : null;

      const page = await pagePromise;
      const slot = slots[(pageNumber - 1) % slotCount];

      try {
        // Ensure previous background encode on this canvas slot has finished before reusing it
        if (slot.pendingEncode) {
          await slot.pendingEncode;
          slot.pendingEncode = null;
        }
        throwIfAborted(signal);

        const viewport = page.getViewport({ scale });
        const width = Math.max(1, Math.ceil(viewport.width));
        const height = Math.max(1, Math.ceil(viewport.height));

        const resized =
          slot.canvas.width !== width || slot.canvas.height !== height;
        if (resized) {
          slot.canvas.width = width;
          slot.canvas.height = height;
        } else if (useTransparent) {
          slot.context.clearRect(0, 0, width, height);
        }

        const renderTask = page.render({
          canvas: slot.canvas,
          canvasContext: slot.context,
          viewport,
          background: useTransparent ? 'rgba(0,0,0,0)' : 'rgb(255,255,255)',
        });
        await renderTask.promise;
        throwIfAborted(signal);

        const fileName =
          totalPages === 1
            ? `${baseName}.${options.extension}`
            : `${baseName}_page-${padPageNumber(pageNumber, totalPages)}.${options.extension}`;

        // Start off-thread browser image encoding without blocking the next page's render
        const currentPageNumber = pageNumber;
        slot.pendingEncode = canvasToBlob(
          slot.canvas,
          options.mimeType,
          quality,
        ).then((blob) => {
          throwIfAborted(signal);
          artifacts[currentPageNumber - 1] = {
            fileName,
            mimeType: options.mimeType,
            blob,
            pageNumber: currentPageNumber,
            width,
            height,
          };
          completedCount++;
          onProgress?.({
            phase: 'processing',
            current: completedCount,
            total: totalPages,
            percent: Math.round((completedCount / totalPages) * 90) + 5,
          });
        });
      } finally {
        page.cleanup();
      }

      await yieldIfNeeded();
    }

    // Flush any remaining in-flight background canvas encodings
    for (const slot of slots) {
      if (slot.pendingEncode) {
        await slot.pendingEncode;
        slot.pendingEncode = null;
      }
    }
    throwIfAborted(signal);

    return artifacts;
  } finally {
    // Clean up any prefetched page if aborted mid-loop
    if (nextPagePromise) {
      nextPagePromise
        .then((p) => p.cleanup())
        .catch(() => undefined);
    }
    // Wait for any in-flight toBlob to settle before zeroing canvases
    await Promise.allSettled(
      slots.map((slot) => slot.pendingEncode ?? Promise.resolve()),
    );
    for (const slot of slots) {
      slot.canvas.width = 0;
      slot.canvas.height = 0;
    }
  }
}
