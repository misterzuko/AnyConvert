import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { bytesToBlob } from '../../shared/bufferUtils';
import { throwIfAborted } from '../../shared/yieldToMain';
import type { ConversionResult, ProgressCallback } from '../../types';
import { parsePptxFile } from '../shared/pptxParser';
import {
  type PptxPdfPageSize,
  type PptxPdfQuality,
  renderPptxToPdfBytes,
} from '../shared/pptxRenderer';

export type { PptxPdfPageSize, PptxPdfQuality };

export interface PptxToPdfOptions {
  /** Page size: 'auto' (match slide dimensions), 'a4', or 'letter'. Default 'auto'. */
  pageSize?: PptxPdfPageSize;
  /** Visual render quality: 'standard', 'high', or 'lossless'. Default 'high'. */
  quality?: PptxPdfQuality;
}

export async function convertPptxToPdf(
  file: File,
  options: PptxToPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 10 });
  const presentation = await parsePptxFile(file, signal);
  try {
    throwIfAborted(signal);

    const { pdfBytes, pageCount } = await renderPptxToPdfBytes(
      presentation,
      options,
      onProgress,
      signal,
    );
    throwIfAborted(signal);

    onProgress?.({
      phase: 'finalizing',
      current: pageCount,
      total: pageCount,
      percent: 96,
    });

    const baseName = getBaseFileName(file.name);
    const blob = bytesToBlob(pdfBytes, 'application/pdf');

    onProgress?.({
      phase: 'finalizing',
      current: pageCount,
      total: pageCount,
      percent: 100,
    });

    return {
      artifacts: [
        {
          fileName: `${baseName}.pdf`,
          mimeType: 'application/pdf',
          blob,
        },
      ],
      pageCount,
    };
  } finally {
    presentation.cleanup?.();
  }
}
