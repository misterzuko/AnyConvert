import JSZip from 'jszip';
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
  maybeDecompressGzip,
  tarBufferToZipBuffer,
  zipBufferToTarBuffer,
} from './archiveCore';
import {
  extractRarEntries,
  rarBufferToTarBuffer,
  rarBufferToZipBuffer,
} from './rarExtractor';
import { buildTarBytes, parseTarEntries, type TarEntry } from './tarCodec';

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

export async function convertRarToZip(
  file: File,
  options: ArchiveConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelyRarFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected RAR archive');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'RAR archive is empty');
  }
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

  const workerInputBuffer = buffer.slice(0);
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
      buffer: workerInputBuffer,
      compressionLevel,
      password,
    },
    transfer: [workerInputBuffer],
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
  if (!isLikelyRarFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected RAR archive');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'RAR archive is empty');
  }
  assertFileSizeLimit(file, MAX_ARCHIVE_FILE_BYTES);
  throwIfAborted(signal);

  const password = options.password?.trim() || undefined;

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  const workerInputBuffer = buffer.slice(0);
  const { buffer: tarBuffer, entryCount } = await runWorkerTask<
    { kind: 'rar-to-tar'; buffer: ArrayBuffer; password?: string },
    ArchiveProgressResult
  >({
    createWorker: createArchiveWorker,
    payload: {
      kind: 'rar-to-tar',
      buffer: workerInputBuffer,
      password,
    },
    transfer: [workerInputBuffer],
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

function deduplicateEntryPath(rawPath: string, seen: Set<string>): string {
  const normalized = rawPath.replace(/^\/+/, '');
  const key = normalized.toLowerCase();
  if (!seen.has(key)) {
    seen.add(key);
    return normalized;
  }

  const slashIdx = normalized.lastIndexOf('/');
  const dir = slashIdx >= 0 ? normalized.slice(0, slashIdx + 1) : '';
  const base = slashIdx >= 0 ? normalized.slice(slashIdx + 1) : normalized;
  const dotIdx = base.lastIndexOf('.');
  const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
  const ext = dotIdx > 0 ? base.slice(dotIdx) : '';

  let suffix = 2;
  let candidate = `${dir}${stem} (${suffix})${ext}`;
  while (seen.has(candidate.toLowerCase())) {
    suffix += 1;
    candidate = `${dir}${stem} (${suffix})${ext}`;
  }
  seen.add(candidate.toLowerCase());
  return candidate;
}

async function readArchiveEntries(
  file: File,
  sourceFormat: ArchiveFormat,
  password: string | undefined,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<TarEntry[]> {
  if (sourceFormat === 'zip') {
    if (!isLikelyZipFile(file)) {
      throw new ConverterError('INVALID_FILE_TYPE', 'Expected ZIP archive');
    }
    if (file.size === 0) {
      throw new ConverterError('EMPTY_FILE', 'ZIP archive is empty');
    }
    const buffer = await readBlobAsArrayBuffer(file);
    throwIfAborted(signal);
    const zip = await JSZip.loadAsync(buffer).catch(() => {
      throw new ConverterError('CONVERSION_FAILED', 'Invalid ZIP archive');
    });
    const zipObjects = Object.values(zip.files);
    if (zipObjects.length === 0) {
      throw new ConverterError('EMPTY_FILE', 'ZIP archive contains no entries');
    }
    const entries: TarEntry[] = [];
    for (const zipEntry of zipObjects) {
      throwIfAborted(signal);
      const mtimeSeconds = zipEntry.date
        ? Math.floor(zipEntry.date.getTime() / 1000)
        : undefined;
      entries.push({
        name: zipEntry.name,
        data: zipEntry.dir ? new Uint8Array(0) : await zipEntry.async('uint8array'),
        isDirectory: zipEntry.dir,
        mtimeSeconds,
      });
    }
    return entries;
  }

  if (sourceFormat === 'tar') {
    if (!isLikelyTarFile(file)) {
      throw new ConverterError('INVALID_FILE_TYPE', 'Expected TAR archive');
    }
    if (file.size === 0) {
      throw new ConverterError('EMPTY_FILE', 'TAR archive is empty');
    }
    const buffer = await readBlobAsArrayBuffer(file);
    throwIfAborted(signal);
    const rawBytes = await maybeDecompressGzip(new Uint8Array(buffer));
    return parseTarEntries(rawBytes);
  }

  if (!isLikelyRarFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected RAR archive');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'RAR archive is empty');
  }
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);
  return extractRarEntries(buffer, password, onProgress, signal);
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

  const password = options.password?.trim() || undefined;
  const seenPaths = new Set<string>();
  const mergedEntries: TarEntry[] = [];

  for (let i = 0; i < files.length; i++) {
    throwIfAborted(signal);
    onProgress?.({
      phase: i === 0 ? 'loading' : 'processing',
      current: i + 1,
      total: files.length,
      percent: Math.round(10 + (i / files.length) * 60),
    });

    const entries = await readArchiveEntries(
      files[i],
      sourceFormat,
      password,
      onProgress,
      signal,
    );
    for (const entry of entries) {
      if (entry.isDirectory) {
        mergedEntries.push(entry);
      } else {
        mergedEntries.push({
          ...entry,
          name: deduplicateEntryPath(entry.name, seenPaths),
        });
      }
    }
  }

  throwIfAborted(signal);
  onProgress?.({
    phase: 'finalizing',
    current: files.length,
    total: files.length,
    percent: 85,
  });

  const baseName = getArchiveBaseName(files[0].name);
  if (targetFormat === 'tar') {
    const tarBytes = await buildTarBytes(mergedEntries);
    const copy = new Uint8Array(tarBytes.byteLength);
    copy.set(tarBytes);
    const blob = new Blob([copy.buffer], { type: ARCHIVE_META.tar.mime });
    onProgress?.({
      phase: 'finalizing',
      current: mergedEntries.length,
      total: mergedEntries.length,
      percent: 100,
    });
    return {
      artifacts: [
        {
          fileName: `${baseName}.tar`,
          mimeType: ARCHIVE_META.tar.mime,
          blob,
        },
      ],
      pageCount: mergedEntries.length,
    };
  }

  const zip = new JSZip();
  for (const entry of mergedEntries) {
    const date =
      entry.mtimeSeconds && entry.mtimeSeconds > 0
        ? new Date(entry.mtimeSeconds * 1000)
        : undefined;
    if (entry.isDirectory) {
      zip.folder(entry.name);
    } else {
      zip.file(entry.name, entry.data, date ? { date } : undefined);
    }
  }
  const level = Math.min(9, Math.max(1, options.compressionLevel ?? 6));
  const zipBuffer = await zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
    compressionOptions: { level },
  });
  throwIfAborted(signal);

  const blob = new Blob([zipBuffer], { type: ARCHIVE_META.zip.mime });
  onProgress?.({
    phase: 'finalizing',
    current: mergedEntries.length,
    total: mergedEntries.length,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName: `${baseName}.zip`,
        mimeType: ARCHIVE_META.zip.mime,
        blob,
      },
    ],
    pageCount: mergedEntries.length,
  };
}
