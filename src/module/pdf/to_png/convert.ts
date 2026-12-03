import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import type { ConversionResult, ProgressCallback } from '../../types';
import { getBaseFileName } from '../shared/downloadUtils';
import { loadPdfDocument } from '../shared/pdfLoader';
import { renderPdfPagesToImages } from '../shared/pdfRenderer';

export interface PdfToPngOptions {
  /** Render resolution multiplier (1 = 72 DPI, 2 = 144 DPI, 3 = 216 DPI). */
  scale?: number;
  /** Keep transparent canvas background instead of solid white. */
  transparentBackground?: boolean;
}

export async function convertPdfToPng(
  file: File,
  options: PdfToPngOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 5 });
  const { pdfDoc, destroy } = await loadPdfDocument(file);

  try {
    throwIfAborted(signal);
    const artifacts = await renderPdfPagesToImages(
      pdfDoc,
      file.name,
      {
        mimeType: 'image/png',
        extension: 'png',
        scale: options.scale ?? 2,
        transparentBackground: options.transparentBackground ?? false,
      },
      onProgress,
      ...(signal ? [signal] : []),
    );

    onProgress?.({
      phase: 'finalizing',
      current: pdfDoc.numPages,
      total: pdfDoc.numPages,
      percent: 100,
    });

    return {
      artifacts,
      pageCount: pdfDoc.numPages,
      zipFileName: `${getBaseFileName(file.name)}_png.zip`,
    };
  } finally {
    await destroy();
  }
}
