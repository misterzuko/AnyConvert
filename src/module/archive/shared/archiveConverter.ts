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
import {
  type ArchiveProgressResult,
  tarBufferToZipBuffer,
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

export async function convertZipToTar(
  file: File,
  _options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  validateArchiveFile(file, 'zip');
  assertFileSizeLimit(file, MAX_ARCHIVE_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  // Transfer `buffer` zero-copy directly; `fallback` only runs if Worker is
  // unavailable or fails to instantiate before `postMessage` detaches it.
  const { buffer: tarBuffer, entryCount } = await runWorkerTask<
    { kind: 'zip-to-tar'; buffer: ArrayBuffer },
    ArchiveProgressResult
  >({
    createWorker: createArchiveWorker,
    payload: { kind: 'zip-to-tar', buffer },
    transfer: [buffer],
    onProgress,
    signal,
    fallback: (sig) => zipBufferToTarBuffer(buffer, onProgress, sig),
  });

  throwIfAborted(signal);
  const blob = new Blob([tarBuffer], { type: ARCHIVE_META.tar.mime });
  const fileName = `${getArchiveBaseName(file.name)}.tar`;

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
        mimeType: ARCHIVE_META.tar.mime,
        blob,
      },
    ],
    pageCount: entryCount,
  };
}

export async function convertTarToZip(
  file: File,
  options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  validateArchiveFile(file, 'tar');
  assertFileSizeLimit(file, MAX_ARCHIVE_FILE_BYTES);
  throwIfAborted(signal);

  const compressionLevel = Math.min(
    9,
    Math.max(1, options.compressionLevel ?? 6),
  );

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  const { buffer: zipBuffer, entryCount } = await runWorkerTask<
    { kind: 'tar-to-zip'; buffer: ArrayBuffer; compressionLevel: number },
    ArchiveProgressResult
  >({
    createWorker: createArchiveWorker,
    payload: {
      kind: 'tar-to-zip',
      buffer,
      compressionLevel,
    },
    transfer: [buffer],
    onProgress,
    signal,
    fallback: (sig) =>
      tarBufferToZipBuffer(buffer, compressionLevel, onProgress, sig),
  });

  throwIfAborted(signal);
  const blob = new Blob([zipBuffer], { type: ARCHIVE_META.zip.mime });
  const fileName = `${getArchiveBaseName(file.name)}.zip`;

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
        mimeType: ARCHIVE_META.zip.mime,
        blob,
      },
    ],
    pageCount: entryCount,
  };
}

export async function convertRarToZip(
  file: File,
  options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  validateArchiveFile(file, 'rar');
  assertFileSizeLimit(file, MAX_ARCHIVE_FILE_BYTES);
  throwIfAborted(signal);

  const compressionLevel = Math.min(
    9,
    Math.max(1, options.compressionLevel ?? 6),
  );
  const password = options.password?.trim() || undefined;

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  const { buffer: zipBuffer, entryCount } = await runWorkerTask<
    {
      kind: 'rar-to-zip';
      buffer: ArrayBuffer;
      compressionLevel: number;
      password?: string;
    },
    ArchiveProgressResult
  >({
    createWorker: createArchiveWorker,
    payload: {
      kind: 'rar-to-zip',
      buffer,
      compressionLevel,
      password,
    },
    transfer: [buffer],
    onProgress,
    signal,
    fallback: (sig) =>
      rarBufferToZipBuffer(buffer, compressionLevel, password, onProgress, sig),
  });

  throwIfAborted(signal);
  const blob = new Blob([zipBuffer], { type: ARCHIVE_META.zip.mime });
  const fileName = `${getArchiveBaseName(file.name)}.zip`;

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
        mimeType: ARCHIVE_META.zip.mime,
        blob,
      },
    ],
    pageCount: entryCount,
  };
}

export async function convertRarToTar(
  file: File,
  options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  validateArchiveFile(file, 'rar');
  assertFileSizeLimit(file, MAX_ARCHIVE_FILE_BYTES);
  throwIfAborted(signal);

  const password = options.password?.trim() || undefined;

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  const { buffer: tarBuffer, entryCount } = await runWorkerTask<
    { kind: 'rar-to-tar'; buffer: ArrayBuffer; password?: string },
    ArchiveProgressResult
  >({
    createWorker: createArchiveWorker,
    payload: {
      kind: 'rar-to-tar',
      buffer,
      password,
    },
    transfer: [buffer],
    onProgress,
    signal,
    fallback: (sig) =>
      rarBufferToTarBuffer(buffer, password, onProgress, sig),
  });

  throwIfAborted(signal);
  const blob = new Blob([tarBuffer], { type: ARCHIVE_META.tar.mime });
  const fileName = `${getArchiveBaseName(file.name)}.tar`;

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
        mimeType: ARCHIVE_META.tar.mime,
        blob,
      },
    ],
    pageCount: entryCount,
  };
}

export async function convertMultipleArchives(
  files: readonly File[],
  sourceFormat: ArchiveFormat,
  targetFormat: Exclude<ArchiveFormat, 'rar'>,
  options: ArchiveBatchConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No archive files provided');
  }
  assertTotalBatchSizeLimit(files, MAX_ARCHIVE_FILE_BYTES);

  const convertSingle = (
    file: File,
    prog?: ProgressCallback,
    sig?: AbortSignal,
  ) => {
    if (sourceFormat === 'zip' && targetFormat === 'tar') {
      return convertZipToTar(file, options, prog, sig);
    }
    if (sourceFormat === 'tar' && targetFormat === 'zip') {
      return convertTarToZip(file, options, prog, sig);
    }
    if (sourceFormat === 'rar' && targetFormat === 'zip') {
      return convertRarToZip(file, options, prog, sig);
    }
    return convertRarToTar(file, options, prog, sig);
  };

  const merge = options.merge ?? true;
  if (!merge || files.length === 1) {
    return runSequentialBatch(
      files,
      targetFormat,
      convertSingle,
      onProgress,
      signal,
    );
  }

  for (const file of files) {
    validateArchiveFile(file, sourceFormat);
  }
  throwIfAborted(signal);

  const compressionLevel = Math.min(
    9,
    Math.max(1, options.compressionLevel ?? 6),
  );
  const password = options.password?.trim() || undefined;

  onProgress?.({ phase: 'loading', current: 0, total: files.length, percent: 8 });
  const buffers = await Promise.all(
    files.map((file) => readBlobAsArrayBuffer(file)),
  );
  throwIfAborted(signal);

  const { buffer: outputBuffer, entryCount } = await runWorkerTask<
    {
      kind: 'merge-archives';
      buffers: ArrayBuffer[];
      sourceFormat: ArchiveFormat;
      targetFormat: Exclude<ArchiveFormat, 'rar'>;
      compressionLevel: number;
      password?: string;
    },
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
