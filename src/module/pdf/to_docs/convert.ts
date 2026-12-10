import { Packer } from 'docx';
import { runSequentialBatch } from '../../shared/batchUtils';
import { toOwnedArrayBuffer } from '../../shared/bufferUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { runWorkerTask } from '../../shared/workerRunner';
import { throwIfAborted, yieldToMain } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';
import { getBaseFileName } from '../shared/downloadUtils';
import { loadPdfDocument } from '../shared/pdfLoader';
import {
  extractPdfDocument,
  type ExtractedPage,
  type ExtractedPdfDocument,
} from '../shared/pdfTextExtractor';
import { buildDocxDocument, type PdfToDocsOptions } from './docxBuilderCore';

export { buildDocxDocument, type PdfToDocsOptions };

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function collectImageTransferables(extracted: ExtractedPdfDocument): Transferable[] {
  const buffers = new Set<ArrayBuffer>();
  for (const page of extracted.pages) {
    for (const block of page.blocks) {
      if (block.type === 'image') {
        const owned = toOwnedArrayBuffer(block.pngBytes);
        block.pngBytes = new Uint8Array(owned);
        buffers.add(owned);
      }
    }
  }
  return Array.from(buffers);
}

async function packExtractedToDocx(
  extracted: ExtractedPdfDocument,
  outputFileName: string,
  options: PdfToDocsOptions,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  onProgress?.({
    phase: 'finalizing',
    current: extracted.pageCount,
    total: extracted.pageCount,
    percent: 94,
  });

  await yieldToMain();
  throwIfAborted(signal);

  const transfer = collectImageTransferables(extracted);

  const docxBuffer = await runWorkerTask<
    { extracted: ExtractedPdfDocument; options: PdfToDocsOptions },
    ArrayBuffer
  >({
    createWorker: () =>
      new Worker(new URL('./docxPacker.worker.ts', import.meta.url), {
        type: 'module',
      }),
    payload: { extracted, options },
    transfer,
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

  onProgress?.({
    phase: 'finalizing',
    current: extracted.pageCount,
    total: extracted.pageCount,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName: outputFileName,
        mimeType: DOCX_MIME,
        blob,
      },
    ],
    pageCount: extracted.pageCount,
    wordCount: extracted.wordCount,
    blockCount: extracted.blockCount,
    hasText: extracted.hasText,
  };
}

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
    return await packExtractedToDocx(
      extracted,
      `${getBaseFileName(file.name)}.docx`,
      options,
      onProgress,
      signal,
    );
  } finally {
    await destroy();
  }
}

export interface PdfToDocsBatchOptions extends PdfToDocsOptions {
  /** Merge all PDFs into a single DOCX file (default true). */
  merge?: boolean;
}

export async function convertPdfsToDocs(
  files: readonly File[],
  options: PdfToDocsBatchOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No PDF files provided');
  }
  const merge = options.merge ?? true;
  if (!merge || files.length === 1) {
    return runSequentialBatch(
      files,
      'docx',
      (file, prog, sig) => convertPdfToDocs(file, options, prog, sig),
      onProgress,
      signal,
    );
  }

  const allPages: ExtractedPage[] = [];
  let totalWords = 0;
  let totalBlocks = 0;
  let anyHasText = false;
  const total = files.length;

  for (let i = 0; i < total; i++) {
    throwIfAborted(signal);
    const file = files[i];
    assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);

    const sliceStart = Math.round((i / total) * 85) + 5;
    const sliceSpan = Math.max(1, Math.round((1 / total) * 85));
    onProgress?.({
      phase: i === 0 ? 'loading' : 'processing',
      current: i + 1,
      total,
      percent: sliceStart,
    });

    const { pdfDoc, destroy } = await loadPdfDocument(file);
    try {
      const extracted = await extractPdfDocument(
        pdfDoc,
        (inner) => {
          const percent = Math.min(
            90,
            sliceStart + Math.round((inner.percent / 100) * sliceSpan),
          );
          onProgress?.({
            phase: 'processing',
            current: i + 1,
            total,
            percent,
          });
        },
        signal,
      );
      allPages.push(...extracted.pages);
      totalWords += extracted.wordCount;
      totalBlocks += extracted.blockCount;
      if (extracted.hasText) {
        anyHasText = true;
      }
    } finally {
      await destroy();
    }

    if (i < total - 1) {
      await yieldToMain();
    }
  }

  const mergedExtracted: ExtractedPdfDocument = {
    pageCount: allPages.length,
    pages: allPages,
    wordCount: totalWords,
    blockCount: totalBlocks,
    hasText: anyHasText,
  };

  return packExtractedToDocx(
    mergedExtracted,
    `${getBaseFileName(files[0].name)}.docx`,
    options,
    onProgress,
    signal,
  );
}
