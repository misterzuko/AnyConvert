import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import {
  assertTotalBatchSizeLimit,
  runSequentialBatch,
} from '../../shared/batchUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_ARCHIVE_FILE_BYTES } from '../../shared/limits';
import { runWorkerTask } from '../../shared/workerRunner';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';
import type { ArchiveWorkerRequest } from '../archive.worker';
import {
  type ArchiveProgressResult,
  tarBufferToRarBuffer,
  tarBufferToZipBuffer,
  zipBufferToRarBuffer,
  zipBufferToTarBuffer,
} from './archiveCore';
import {
  mergeArchiveBuffers,
  rarBufferToTarBuffer,
  rarBufferToZipBuffer,
} from './rarExtractor';

export type ArchiveFormat = 'zip' | 'tar' | 'rar';

export interface ArchiveConversionOptions {
  /** Compression level for ZIP outputs (1–9, default 6). */
  compressionLevel?: number;
  /** Optional archive password for encrypted RAR files. */
  password?: string;
}

export interface ArchiveBatchConversionOptions extends ArchiveConversionOptions {
  /** Merge all archives into a single output archive (default true). */
  merge?: boolean;
}

const ARCHIVE_META: Record<
  ArchiveFormat,
  { mime: string; ext: string; accept: string; extensionsHint: string }
> = {
  zip: {
    mime: 'application/zip',
    ext: 'zip',
    accept: '.zip,application/zip,application/x-zip-compressed',
    extensionsHint: '.zip',
  },
  tar: {
    mime: 'application/x-tar',
    ext: 'tar',
    accept: '.tar,.tgz,.tar.gz,application/x-tar,application/gzip',
    extensionsHint: '.tar, .tar.gz, .tgz',
  },
  rar: {
    mime: 'application/vnd.rar',
    ext: 'rar',
    accept: '.rar,application/vnd.rar,application/x-rar-compressed',
    extensionsHint: '.rar',
  },
};

export function getArchiveFormatMeta(format: ArchiveFormat) {
  return ARCHIVE_META[format];
}

export function isLikelyZipFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return (
    lower.endsWith('.zip') ||
    mime === 'application/zip' ||
    mime === 'application/x-zip-compressed'
  );
}

export function isLikelyTarFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return (
    lower.endsWith('.tar') ||
    lower.endsWith('.tar.gz') ||
    lower.endsWith('.tgz') ||
    mime === 'application/x-tar' ||
    mime === 'application/tar'
  );
}

export function isLikelyRarFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return (
    lower.endsWith('.rar') ||
    mime === 'application/vnd.rar' ||
    mime === 'application/x-rar-compressed' ||
    mime === 'application/x-rar'
  );
}

function getArchiveBaseName(fileName: string): string {
  if (fileName.toLowerCase().endsWith('.tar.gz')) {
    return getBaseFileName(fileName.slice(0, -3));
  }
  return getBaseFileName(fileName);
}

function createArchiveWorker(): Worker {
  return new Worker(new URL('../archive.worker.ts', import.meta.url), {
    type: 'module',
  });
}

function clampCompressionLevel(level?: number): number {
  return Math.min(9, Math.max(1, level ?? 6));
}

function validateArchiveFile(file: File, sourceFormat: ArchiveFormat): void {
  if (sourceFormat === 'zip') {
    if (!isLikelyZipFile(file)) {
      throw new ConverterError('INVALID_FILE_TYPE', 'Expected ZIP archive');
    }
    if (file.size === 0) {
      throw new ConverterError('EMPTY_FILE', 'ZIP archive is empty');
    }
    return;
  }

  if (sourceFormat === 'tar') {
    if (!isLikelyTarFile(file)) {
      throw new ConverterError('INVALID_FILE_TYPE', 'Expected TAR archive');
    }
    if (file.size === 0) {
      throw new ConverterError('EMPTY_FILE', 'TAR archive is empty');
    }
    return;
  }

  if (!isLikelyRarFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected RAR archive');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'RAR archive is empty');
  }
}

async function runSingleArchiveConversion(
  file: File,
  sourceFormat: ArchiveFormat,
  targetFormat: ArchiveFormat,
  buildRequest: (buffer: ArrayBuffer) => ArchiveWorkerRequest,
  fallback: (
    buffer: ArrayBuffer,
    signal?: AbortSignal,
  ) => Promise<ArchiveProgressResult>,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  validateArchiveFile(file, sourceFormat);
  assertFileSizeLimit(file, MAX_ARCHIVE_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  // Transfer `buffer` zero-copy directly; `fallback` only runs if Worker is
  // unavailable or fails to instantiate before `postMessage` detaches it.
  const { buffer: outputBuffer, entryCount } = await runWorkerTask<
    ArchiveWorkerRequest,
    ArchiveProgressResult
  >({
    createWorker: createArchiveWorker,
    payload: buildRequest(buffer),
    transfer: [buffer],
    onProgress,
    signal,
    fallback: (sig) => fallback(buffer, sig),
  });

  throwIfAborted(signal);
  const meta = ARCHIVE_META[targetFormat];
  const blob = new Blob([outputBuffer], { type: meta.mime });
  const fileName = `${getArchiveBaseName(file.name)}.${meta.ext}`;

  onProgress?.({
    phase: 'finalizing',
    current: entryCount,
    total: entryCount,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName,
        mimeType: meta.mime,
        blob,
      },
    ],
    pageCount: entryCount,
  };
}

export function convertZipToTar(
  file: File,
  _options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  return runSingleArchiveConversion(
    file,
    'zip',
    'tar',
    (buffer) => ({ kind: 'zip-to-tar', buffer }),
    (buffer, sig) => zipBufferToTarBuffer(buffer, onProgress, sig),
    onProgress,
    signal,
  );
}

export function convertZipToRar(
  file: File,
  _options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  return runSingleArchiveConversion(
    file,
    'zip',
    'rar',
    (buffer) => ({ kind: 'zip-to-rar', buffer }),
    (buffer, sig) => zipBufferToRarBuffer(buffer, onProgress, sig),
    onProgress,
    signal,
  );
}

export function convertTarToZip(
  file: File,
  options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const compressionLevel = clampCompressionLevel(options.compressionLevel);
  return runSingleArchiveConversion(
    file,
    'tar',
    'zip',
    (buffer) => ({ kind: 'tar-to-zip', buffer, compressionLevel }),
    (buffer, sig) =>
      tarBufferToZipBuffer(buffer, compressionLevel, onProgress, sig),
    onProgress,
    signal,
  );
}

export function convertTarToRar(
  file: File,
  _options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  return runSingleArchiveConversion(
    file,
    'tar',
    'rar',
    (buffer) => ({ kind: 'tar-to-rar', buffer }),
    (buffer, sig) => tarBufferToRarBuffer(buffer, onProgress, sig),
    onProgress,
    signal,
  );
}

export function convertRarToZip(
  file: File,
  options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const compressionLevel = clampCompressionLevel(options.compressionLevel);
  const password = options.password?.trim() || undefined;
  return runSingleArchiveConversion(
    file,
    'rar',
    'zip',
    (buffer) => ({ kind: 'rar-to-zip', buffer, compressionLevel, password }),
    (buffer, sig) =>
      rarBufferToZipBuffer(buffer, compressionLevel, password, onProgress, sig),
    onProgress,
    signal,
  );
}

export function convertRarToTar(
  file: File,
  options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const password = options.password?.trim() || undefined;
  return runSingleArchiveConversion(
    file,
    'rar',
    'tar',
    (buffer) => ({ kind: 'rar-to-tar', buffer, password }),
    (buffer, sig) =>
      rarBufferToTarBuffer(buffer, password, onProgress, sig),
    onProgress,
    signal,
  );
}

export function convertSingleArchive(
  file: File,
  sourceFormat: ArchiveFormat,
  targetFormat: ArchiveFormat,
  options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (sourceFormat === 'zip' && targetFormat === 'tar') {
    return convertZipToTar(file, options, onProgress, signal);
  }
  if (sourceFormat === 'zip' && targetFormat === 'rar') {
    return convertZipToRar(file, options, onProgress, signal);
  }
  if (sourceFormat === 'tar' && targetFormat === 'zip') {
    return convertTarToZip(file, options, onProgress, signal);
  }
  if (sourceFormat === 'tar' && targetFormat === 'rar') {
    return convertTarToRar(file, options, onProgress, signal);
  }
  if (sourceFormat === 'rar' && targetFormat === 'zip') {
    return convertRarToZip(file, options, onProgress, signal);
  }
  if (sourceFormat === 'rar' && targetFormat === 'tar') {
    return convertRarToTar(file, options, onProgress, signal);
  }
  throw new ConverterError(
    'CONVERSION_FAILED',
    `Unsupported archive conversion: ${sourceFormat} to ${targetFormat}`,
  );
}

export async function convertMultipleArchives(
  files: readonly File[],
  sourceFormat: ArchiveFormat,
  targetFormat: ArchiveFormat,
  options: ArchiveBatchConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No archive files provided');
  }
  assertTotalBatchSizeLimit(files, MAX_ARCHIVE_FILE_BYTES);

  const convertOne = (
    file: File,
    prog?: ProgressCallback,
    sig?: AbortSignal,
  ) => convertSingleArchive(file, sourceFormat, targetFormat, options, prog, sig);

  const merge = options.merge ?? true;
  if (!merge || files.length === 1) {
    return runSequentialBatch(
      files,
      targetFormat,
      convertOne,
      onProgress,
      signal,
    );
  }

  for (const file of files) {
    validateArchiveFile(file, sourceFormat);
  }
  throwIfAborted(signal);

  const compressionLevel = clampCompressionLevel(options.compressionLevel);
  const password = options.password?.trim() || undefined;

  onProgress?.({ phase: 'loading', current: 0, total: files.length, percent: 8 });
  const buffers = await Promise.all(
    files.map((file) => readBlobAsArrayBuffer(file)),
  );
  throwIfAborted(signal);

  const { buffer: outputBuffer, entryCount } = await runWorkerTask<
    ArchiveWorkerRequest,
    ArchiveProgressResult
  >({
    createWorker: createArchiveWorker,
    payload: {
      kind: 'merge-archives',
      buffers,
      sourceFormat,
      targetFormat,
      compressionLevel,
      password,
    },
    transfer: buffers,
    onProgress,
    signal,
    fallback: (sig) =>
      mergeArchiveBuffers(
        buffers,
        sourceFormat,
        targetFormat,
        compressionLevel,
        password,
        onProgress,
        sig,
      ),
  });

  throwIfAborted(signal);
  const baseName = getArchiveBaseName(files[0].name);
  const meta = ARCHIVE_META[targetFormat];
  const blob = new Blob([outputBuffer], { type: meta.mime });

  onProgress?.({
    phase: 'finalizing',
    current: entryCount,
    total: entryCount,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName: `${baseName}.${meta.ext}`,
        mimeType: meta.mime,
        blob,
      },
    ],
    pageCount: entryCount,
  };
}
