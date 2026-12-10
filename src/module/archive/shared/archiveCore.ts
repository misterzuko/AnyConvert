import { unzipSync, zipSync, type Zippable, type ZipOptions } from 'fflate';
import {
  createThrottledProgress,
  toOwnedArrayBuffer,
} from '../../shared/bufferUtils';
import { createYieldController, throwIfAborted } from '../../shared/yieldToMain';
import { ConverterError, type ProgressCallback } from '../../types';
import { buildRar5Bytes } from './rarCodec';
import { buildTarBytes, parseTarEntries, type TarEntry } from './tarCodec';

export interface ArchiveProgressResult {
  buffer: ArrayBuffer;
  entryCount: number;
}

/**
 * File extensions that are already internally compressed; re-running DEFLATE
 * burns CPU with <1% size savings, so ZIP STORE (level 0) is vastly faster.
 */
const ALREADY_COMPRESSED_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'avif',
  'gif',
  'heic',
  'heif',
  'mp3',
  'mp4',
  'm4a',
  'm4v',
  'aac',
  'ogg',
  'opus',
  'webm',
  'mkv',
  'mov',
  'zip',
  'rar',
  '7z',
  'gz',
  'tgz',
  'bz2',
  'xz',
  'zst',
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'woff2',
]);

export function shouldStoreInZip(fileName: string): boolean {
  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx < 0 || dotIdx === fileName.length - 1) return false;
  const ext = fileName.slice(dotIdx + 1).toLowerCase();
  return ALREADY_COMPRESSED_EXTENSIONS.has(ext);
}

type FlateLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

function clampDeflateLevel(level: number): FlateLevel {
  return Math.min(9, Math.max(0, Math.round(level))) as FlateLevel;
}

/**
 * Package `TarEntry[]` into a ZIP `ArrayBuffer` using `fflate` with automatic
 * `STORE` (level 0) for already-compressed formats and DEFLATE for others.
 */
export function buildZipBufferFromEntries(
  entries: readonly TarEntry[],
  compressionLevel = 6,
): ArrayBuffer {
  const defaultLevel = clampDeflateLevel(Math.max(1, compressionLevel));
  const files: Zippable = {};

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const mtime =
      entry.mtimeSeconds && entry.mtimeSeconds > 0
        ? new Date(entry.mtimeSeconds * 1000)
        : undefined;

    if (entry.isDirectory) {
      const dirName = entry.name.endsWith('/') ? entry.name : `${entry.name}/`;
      const opts: ZipOptions = mtime ? { level: 0, mtime } : { level: 0 };
      files[dirName] = [new Uint8Array(0), opts];
    } else {
      const level: FlateLevel = shouldStoreInZip(entry.name) ? 0 : defaultLevel;
      const opts: ZipOptions = mtime ? { level, mtime } : { level };
      files[entry.name] = [entry.data, opts];
    }
  }

  const zipped = zipSync(files);
  return toOwnedArrayBuffer(zipped);
}

/**
 * Unpack a ZIP `ArrayBuffer` into `TarEntry[]` using `fflate.unzipSync`.
 */
export function parseZipEntries(buffer: ArrayBuffer): TarEntry[] {
  let unzipped: Record<string, Uint8Array<ArrayBuffer>>;
  try {
    unzipped = unzipSync(new Uint8Array(buffer));
  } catch {
    throw new ConverterError('CONVERSION_FAILED', 'Invalid ZIP archive');
  }

  const paths = Object.keys(unzipped);
  if (paths.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'ZIP archive contains no entries');
  }

  const entries: TarEntry[] = [];
  for (let i = 0; i < paths.length; i++) {
    const name = paths[i];
    const isDirectory = name.endsWith('/');
    entries.push({
      name,
      data: isDirectory ? new Uint8Array(0) : unzipped[name],
      isDirectory,
    });
  }
  return entries;
}

export async function maybeDecompressGzip(
  bytes: Uint8Array,
): Promise<Uint8Array> {
  // Gzip magic header: 0x1f 0x8b
  if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
    return bytes;
  }

  if (typeof DecompressionStream === 'undefined') {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Gzipped TAR archives require DecompressionStream support',
    );
  }

  try {
    const stream = new Blob([toOwnedArrayBuffer(bytes)])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'));
    const decompressed = await new Response(stream).arrayBuffer();
    return new Uint8Array(decompressed);
  } catch {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Failed to decompress gzipped TAR archive',
    );
  }
}

export async function zipBufferToTarBuffer(
  buffer: ArrayBuffer,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ArchiveProgressResult> {
  const reportProgress = createThrottledProgress(onProgress);
  throwIfAborted(signal);

  const entries = parseZipEntries(buffer);
  const totalEntries = entries.length;

  reportProgress?.({
    phase: 'processing',
    current: totalEntries,
    total: totalEntries,
    percent: 70,
  });

  throwIfAborted(signal);
  onProgress?.({
    phase: 'finalizing',
    current: totalEntries,
    total: totalEntries,
    percent: 88,
  });

  const tarBytes = await buildTarBytes(entries);
  throwIfAborted(signal);
  return { buffer: toOwnedArrayBuffer(tarBytes), entryCount: entries.length };
}

export async function tarBufferToZipBuffer(
  buffer: ArrayBuffer,
  compressionLevel = 6,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ArchiveProgressResult> {
  const reportProgress = createThrottledProgress(onProgress);
  throwIfAborted(signal);

  const rawBytes = await maybeDecompressGzip(new Uint8Array(buffer));
  throwIfAborted(signal);

  reportProgress?.({ phase: 'processing', current: 0, total: 1, percent: 35 });
  const entries = await parseTarEntries(rawBytes);
  throwIfAborted(signal);

  const totalEntries = entries.length;
  const yieldIfNeeded = createYieldController(undefined, signal);
  await yieldIfNeeded();

  onProgress?.({
    phase: 'finalizing',
    current: totalEntries,
    total: totalEntries,
    percent: 88,
  });

  const zipBuffer = buildZipBufferFromEntries(entries, compressionLevel);
  return { buffer: zipBuffer, entryCount: entries.length };
}

export async function zipBufferToRarBuffer(
  buffer: ArrayBuffer,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ArchiveProgressResult> {
  const reportProgress = createThrottledProgress(onProgress);
  throwIfAborted(signal);

  reportProgress?.({ phase: 'processing', current: 0, total: 1, percent: 25 });
  const entries = parseZipEntries(buffer);
  throwIfAborted(signal);

  const rarBytes = await buildRar5Bytes(entries, onProgress, signal);
  throwIfAborted(signal);
  return { buffer: toOwnedArrayBuffer(rarBytes), entryCount: entries.length };
}

export async function tarBufferToRarBuffer(
  buffer: ArrayBuffer,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ArchiveProgressResult> {
  const reportProgress = createThrottledProgress(onProgress);
  throwIfAborted(signal);

  const rawBytes = await maybeDecompressGzip(new Uint8Array(buffer));
  throwIfAborted(signal);

  reportProgress?.({ phase: 'processing', current: 0, total: 1, percent: 25 });
  const entries = await parseTarEntries(rawBytes);
  throwIfAborted(signal);

  const rarBytes = await buildRar5Bytes(entries, onProgress, signal);
  throwIfAborted(signal);
  return { buffer: toOwnedArrayBuffer(rarBytes), entryCount: entries.length };
}

export async function bundleBuffersToZipBuffer(
  items: readonly { fileName: string; buffer: ArrayBuffer }[],
): Promise<ArrayBuffer> {
  const files: Zippable = {};
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const level: FlateLevel = shouldStoreInZip(item.fileName) ? 0 : 6;
    files[item.fileName] = [new Uint8Array(item.buffer), { level }];
  }
  const zipped = zipSync(files);
  return toOwnedArrayBuffer(zipped);
}
