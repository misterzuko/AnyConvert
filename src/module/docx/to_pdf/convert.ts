import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { bytesToBlob, toOwnedArrayBuffer } from '../../shared/bufferUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { runWorkerTask } from '../../shared/workerRunner';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';
import {
  isLikelyDocxFile,
  parseDocxBuffer,
  type DocxBlock,
} from '../shared/docxParser';
import type {
  DocxFallbackPdfWorkerRequest,
  DocxFallbackPdfWorkerResult,
} from './docxFallbackPdf.worker';
import {
  type DocxFallbackPdfOptions,
  type DocxPdfOutputMode,
  type DocxPdfPageSize,
  type DocxPdfQuality,
  renderDocxBlocksToPdfBytesCore,
} from './docxFallbackPdfCore';
import {
  renderDocxVisuallyToPdfBytes,
  type VisualDocxPdfResult,
} from './visualRenderer';

export type PdfPageSize = DocxPdfPageSize;
export type { DocxPdfOutputMode, DocxPdfQuality };

export interface DocxToPdfOptions {
  /** Output engine: 'vector' (selectable text, default) or 'visual' (raster snapshot). */
  outputMode?: DocxPdfOutputMode;
  /** Page size: 'auto' (match DOCX), 'a4', or 'letter'. Default 'auto'. */
  pageSize?: DocxPdfPageSize;
  /** Visual render quality: 'standard' (192 DPI), 'high' (288 DPI), or 'lossless' (PNG). Default 'high'. */
  quality?: DocxPdfQuality;
  /** Respect explicit DOCX page breaks (default true). */
  preservePageBreaks?: boolean;
  /** Optional preloaded font buffers keyed by family/file name (used in tests/workers). */
  preloadedFonts?: Record<string, Uint8Array>;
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
  if (!isLikelyDocxFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected DOCX file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'DOCX file is empty');
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  // Read the DOCX file ONCE; defer XML parsing lazily to the fallback path so
  // visual browser rendering does not unzip & parse the DOCX archive twice.
  const rawBuffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 30 });

  let rendered: VisualDocxPdfResult | null = null;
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
  let wordCount: number;
  let blockCount: number;

  if (rendered) {
    pdfBytes = rendered.pdfBytes;
    pageCount = rendered.pageCount;
    wordCount = rendered.wordCount;
    blockCount = rendered.blockCount;
  } else {
    const parsed = await parseDocxBuffer(rawBuffer);
    throwIfAborted(signal);
    wordCount = parsed.wordCount;
    blockCount = parsed.blocks.length;

    const fallbackOptions: DocxFallbackPdfOptions = {
      pageSize: options.pageSize,
      preservePageBreaks: options.preservePageBreaks,
      pageSetup: parsed.pageSetup,
      preloadedFonts: options.preloadedFonts,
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
        return {
          buffer: toOwnedArrayBuffer(res.pdfBytes),
          pageCount: res.pageCount,
        };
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
        fileName,
        mimeType: 'application/pdf',
        blob,
      },
    ],
    pageCount,
    wordCount,
    blockCount,
  };
}
