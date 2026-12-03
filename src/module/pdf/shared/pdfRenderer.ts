import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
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

/**
 * Render every page of a loaded PDF document to raster image blobs (JPG or PNG).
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

  const artifacts: ConvertedArtifact[] = [];
  const yieldIfNeeded = createYieldController(undefined, signal);

  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
    throwIfAborted(signal);
    onProgress?.({
      phase: 'processing',
      current: pageNumber,
      total: totalPages,
      percent: Math.round(((pageNumber - 1) / totalPages) * 90) + 5,
    });

    const page = await pdfDoc.getPage(pageNumber);
    const canvas = document.createElement('canvas');

    try {
      throwIfAborted(signal);
      const viewport = page.getViewport({ scale });
      const width = Math.max(1, Math.ceil(viewport.width));
      const height = Math.max(1, Math.ceil(viewport.height));
      canvas.width = width;
      canvas.height = height;

      const context = canvas.getContext('2d');
      if (!context) {
        throw new ConverterError(
          'CONVERSION_FAILED',
          'Canvas 2D context is not available in this browser.',
        );
      }

      if (!useTransparent) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, width, height);
      } else {
        context.clearRect(0, 0, width, height);
      }

      const renderTask = page.render({
        canvas,
        canvasContext: context,
        viewport,
        background: useTransparent ? 'rgba(0,0,0,0)' : 'rgb(255,255,255)',
      });
      await renderTask.promise;
      throwIfAborted(signal);

      const blob = await canvasToBlob(canvas, options.mimeType, quality);
      throwIfAborted(signal);

      const fileName =
        totalPages === 1
          ? `${baseName}.${options.extension}`
          : `${baseName}_page-${padPageNumber(pageNumber, totalPages)}.${options.extension}`;

      artifacts.push({
        fileName,
        mimeType: options.mimeType,
        blob,
        pageNumber,
        width,
        height,
      });
    } finally {
      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
    }

    onProgress?.({
      phase: 'processing',
      current: pageNumber,
      total: totalPages,
      percent: Math.round((pageNumber / totalPages) * 90) + 5,
    });

    await yieldIfNeeded();
  }

  return artifacts;
}
