import { getBaseFileName } from '../../pdf/shared/downloadUtils';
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

export type ArchiveFormat = 'zip' | 'tar';

export interface ArchiveConversionOptions {
  /** Compression level for ZIP outputs (1–9, default 6). */
  compressionLevel?: number;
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

export async function convertZipToTar(
  file: File,
  _options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelyZipFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected ZIP archive');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'ZIP archive is empty');
  }
  assertFileSizeLimit(file, MAX_ARCHIVE_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  const workerInputBuffer = buffer.slice(0);
  const { buffer: tarBuffer, entryCount } = await runWorkerTask<
    { kind: 'zip-to-tar'; buffer: ArrayBuffer },
    ArchiveProgressResult
  >({
    createWorker: createArchiveWorker,
    payload: { kind: 'zip-to-tar', buffer: workerInputBuffer },
    transfer: [workerInputBuffer],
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
  if (!isLikelyTarFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected TAR archive');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'TAR archive is empty');
  }
  assertFileSizeLimit(file, MAX_ARCHIVE_FILE_BYTES);
  throwIfAborted(signal);

  const compressionLevel = Math.min(
    9,
    Math.max(1, options.compressionLevel ?? 6),
  );

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  const workerInputBuffer = buffer.slice(0);
  const { buffer: zipBuffer, entryCount } = await runWorkerTask<
    { kind: 'tar-to-zip'; buffer: ArrayBuffer; compressionLevel: number },
    ArchiveProgressResult
  >({
    createWorker: createArchiveWorker,
    payload: {
      kind: 'tar-to-zip',
      buffer: workerInputBuffer,
      compressionLevel,
    },
    transfer: [workerInputBuffer],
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
