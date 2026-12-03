import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import type { ConversionResult, ProgressCallback } from '../../types';
import { getBaseFileName } from '../shared/downloadUtils';
import { loadPdfDocument } from '../shared/pdfLoader';
import { renderPdfPagesToImages } from '../shared/pdfRenderer';

export interface PdfToJpgOptions {
  /** Render resolution multiplier (1 = 72 DPI, 2 = 144 DPI, 3 = 216 DPI). */
  scale?: number;
  /** JPEG compression quality between 0.5 and 1.0 (default 0.92). */
  quality?: number;
}

export async function convertPdfToJpg(
  file: File,
  options: PdfToJpgOptions = {},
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
        mimeType: 'image/jpeg',
        extension: 'jpg',
        scale: options.scale ?? 2,
        quality: options.quality ?? 0.92,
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
      zipFileName: `${getBaseFileName(file.name)}_jpg.zip`,
    };
  } finally {
    await destroy();
  }
}
