import { Packer } from 'docx';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { runWorkerTask } from '../../shared/workerRunner';
import { throwIfAborted, yieldToMain } from '../../shared/yieldToMain';
import type { ConversionResult, ProgressCallback } from '../../types';
import { getBaseFileName } from '../shared/downloadUtils';
import { loadPdfDocument } from '../shared/pdfLoader';
import { extractPdfDocument, type ExtractedPdfDocument } from '../shared/pdfTextExtractor';
import { buildDocxDocument, type PdfToDocsOptions } from './docxBuilderCore';

export { buildDocxDocument, type PdfToDocsOptions };

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function convertPdfToDocs(
  file: File,
  options: PdfToDocsOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 5 });
  const { pdfDoc, destroy } = await loadPdfDocument(file);

  try {
    throwIfAborted(signal);
    const extracted = await extractPdfDocument(pdfDoc, onProgress, signal);

    onProgress?.({
      phase: 'finalizing',
      current: extracted.pageCount,
      total: extracted.pageCount,
      percent: 94,
    });

    await yieldToMain();
    throwIfAborted(signal);

    const docxBuffer = await runWorkerTask<
      { extracted: ExtractedPdfDocument; options: PdfToDocsOptions },
      ArrayBuffer
    >({
      createWorker: () =>
        new Worker(new URL('./docxPacker.worker.ts', import.meta.url), {
          type: 'module',
        }),
      payload: { extracted, options },
      onProgress,
      signal,
      fallback: async (sig) => {
        throwIfAborted(sig);
        const doc = buildDocxDocument(extracted, options);
        return Packer.toArrayBuffer(doc);
      },
    });

    throwIfAborted(signal);
    const blob = new Blob([docxBuffer], { type: DOCX_MIME });
    const baseName = getBaseFileName(file.name);

    onProgress?.({
      phase: 'finalizing',
      current: extracted.pageCount,
      total: extracted.pageCount,
      percent: 100,
    });

    return {
      artifacts: [
        {
          fileName: `${baseName}.docx`,
          mimeType: DOCX_MIME,
          blob,
        },
      ],
      pageCount: extracted.pageCount,
      wordCount: extracted.wordCount,
      blockCount: extracted.blockCount,
      hasText: extracted.hasText,
    };
  } finally {
    await destroy();
  }
}
