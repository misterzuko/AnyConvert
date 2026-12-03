import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { runWorkerTask } from '../../shared/workerRunner';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';
import { parseDocxFile, type DocxBlock } from '../shared/docxParser';
import type {
  DocxFallbackPdfWorkerRequest,
  DocxFallbackPdfWorkerResult,
} from './docxFallbackPdf.worker';
import {
  type DocxFallbackPdfOptions,
  type DocxPdfPageSize,
  type DocxPdfQuality,
  renderDocxBlocksToPdfBytesCore,
} from './docxFallbackPdfCore';
import { renderDocxVisuallyToPdfBytes } from './visualRenderer';

export type PdfPageSize = DocxPdfPageSize;
export type { DocxPdfQuality };

export interface DocxToPdfOptions {
  /** Page size: 'auto' (match DOCX), 'a4', or 'letter'. Default 'auto'. */
  pageSize?: DocxPdfPageSize;
  /** Visual render quality: 'standard' (192 DPI), 'high' (288 DPI), or 'lossless' (PNG). Default 'high'. */
  quality?: DocxPdfQuality;
  /** Respect explicit DOCX page breaks (default true). */
  preservePageBreaks?: boolean;
}

export async function renderDocxBlocksToPdfBytes(
  blocks: DocxBlock[],
  options: DocxToPdfOptions = {},
  signal?: AbortSignal,
): Promise<{ pdfBytes: Uint8Array; pageCount: number }> {
  return renderDocxBlocksToPdfBytesCore(blocks, options, signal);
}

export async function convertDocxToPdf(
  file: File,
  options: DocxToPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const parsed = await parseDocxFile(file);
  throwIfAborted(signal);
  const rawBuffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 35 });

  let rendered: { pdfBytes: Uint8Array; pageCount: number } | null = null;
  try {
    rendered = await renderDocxVisuallyToPdfBytes(
      rawBuffer,
      options,
      onProgress,
      signal,
    );
  } catch (error) {
    if (error instanceof ConverterError && error.code === 'CANCELLED') {
      throw error;
    }
    rendered = null;
  }

  throwIfAborted(signal);

  let pdfBytes: Uint8Array;
  let pageCount: number;
  if (rendered) {
    pdfBytes = rendered.pdfBytes;
    pageCount = rendered.pageCount;
  } else {
    const fallbackOptions: DocxFallbackPdfOptions = {
      pageSize: options.pageSize,
      preservePageBreaks: options.preservePageBreaks,
    };
    const workerRes = await runWorkerTask<
      DocxFallbackPdfWorkerRequest,
      DocxFallbackPdfWorkerResult
    >({
      createWorker: () =>
        new Worker(new URL('./docxFallbackPdf.worker.ts', import.meta.url), {
          type: 'module',
        }),
      payload: { blocks: parsed.blocks, options: fallbackOptions },
      onProgress,
      signal,
      fallback: async (sig) => {
        const res = await renderDocxBlocksToPdfBytesCore(
          parsed.blocks,
          fallbackOptions,
          sig,
        );
        const copy = new Uint8Array(res.pdfBytes.byteLength);
        copy.set(res.pdfBytes);
        return { buffer: copy.buffer, pageCount: res.pageCount };
      },
    });
    pdfBytes = new Uint8Array(workerRes.buffer);
    pageCount = workerRes.pageCount;
  }

  throwIfAborted(signal);

  onProgress?.({
    phase: 'finalizing',
    current: pageCount,
    total: pageCount,
    percent: 95,
  });

  const baseName = getBaseFileName(file.name);
  const fileName = `${baseName}.pdf`;
  const pdfCopy = new Uint8Array(pdfBytes.byteLength);
  pdfCopy.set(pdfBytes);
  const blob = new Blob([pdfCopy.buffer], { type: 'application/pdf' });

  onProgress?.({
    phase: 'finalizing',
    current: pageCount,
    total: pageCount,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName,
        mimeType: 'application/pdf',
        blob,
      },
    ],
    pageCount,
    wordCount: parsed.wordCount,
    blockCount: parsed.blocks.length,
  };
}
