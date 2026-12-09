import {
  createExtractorFromData,
  UnrarError,
} from 'node-unrar-js/esm/index.esm.js';
import unrarWasmUrl from 'node-unrar-js/esm/js/unrar.wasm?url';
import {
  createThrottledProgress,
  toOwnedArrayBuffer,
} from '../../shared/bufferUtils';
import { createYieldController, throwIfAborted } from '../../shared/yieldToMain';
import { ConverterError, type ProgressCallback } from '../../types';
import {
  type ArchiveProgressResult,
  buildZipBufferFromEntries,
  maybeDecompressGzip,
  parseZipEntries,
} from './archiveCore';
import { buildTarBytes, parseTarEntries, type TarEntry } from './tarCodec';

let cachedWasmPromise: Promise<ArrayBuffer | undefined> | null = null;

async function getUnrarWasmBinary(): Promise<ArrayBuffer | undefined> {
  if (!cachedWasmPromise) {
    cachedWasmPromise = (async () => {
      if (typeof fetch !== 'function') return undefined;
      try {
        const res = await fetch(unrarWasmUrl);
        if (res.ok) {
          return await res.arrayBuffer();
        }
      } catch {
        // Fallback to node-unrar-js built-in loader (e.g. Node/Vitest)
      }
      return undefined;
    })();
  }
  return cachedWasmPromise;
}

function mapUnrarError(error: unknown): ConverterError {
  if (error instanceof ConverterError) return error;
  if (error instanceof UnrarError) {
    if (
      error.reason === 'ERAR_MISSING_PASSWORD' ||
      error.reason === 'ERAR_BAD_PASSWORD'
    ) {
      return new ConverterError(
        'PASSWORD_PROTECTED',
        'RAR archive is password-protected or password is incorrect',
      );
    }
    return new ConverterError('CONVERSION_FAILED', error.message);
  }
  return new ConverterError(
    'CONVERSION_FAILED',
    error instanceof Error ? error.message : 'Failed to extract RAR archive',
  );
}

/**
 * Extract all entries from a `.rar` buffer using `node-unrar-js` (WASM).
 * Calls `extractor.extract()` directly (avoiding a separate `getFileList()`
 * handle that leaks a WASM `RarArchive` instance when not drained).
 */
export async function extractRarEntries(
  buffer: ArrayBuffer,
  password?: string,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<TarEntry[]> {
  const reportProgress = createThrottledProgress(onProgress);
  try {
    const wasmBinary = await getUnrarWasmBinary();
    const extractor = await createExtractorFromData({
      data: buffer,
      wasmBinary,
      password: password || undefined,
    });

    const extracted = extractor.extract({
      password: password || undefined,
    });

    if (extracted.arcHeader.flags.headerEncrypted && !password) {
      throw new ConverterError(
        'PASSWORD_PROTECTED',
        'RAR archive header is password-protected',
      );
    }

    const entries: TarEntry[] = [];
    const yieldIfNeeded = createYieldController(undefined, signal);
    let idx = 0;

    for (const file of extracted.files) {
      const header = file.fileHeader;
      if (header.flags.encrypted && !password) {
        throw new ConverterError(
          'PASSWORD_PROTECTED',
          'RAR archive contains encrypted entries',
        );
      }

      const parsedTime = header.time ? Date.parse(header.time) : NaN;
      const mtimeSeconds = Number.isFinite(parsedTime)
        ? Math.floor(parsedTime / 1000)
        : undefined;

      entries.push({
        name: header.name,
        data: header.flags.directory
          ? new Uint8Array(0)
          : (file.extraction ?? new Uint8Array(0)),
        isDirectory: header.flags.directory,
        mtimeSeconds,
      });

      idx++;
      if (idx % 10 === 0) {
        reportProgress?.({
          phase: 'processing',
          current: idx,
          total: idx + 1,
          percent: Math.min(60, 25 + idx),
        });
        await yieldIfNeeded();
      }
    }

    if (entries.length === 0) {
      throw new ConverterError('EMPTY_FILE', 'RAR archive contains no entries');
    }

    return entries;
  } catch (error) {
    throw mapUnrarError(error);
  }
}

export async function rarBufferToZipBuffer(
  buffer: ArrayBuffer,
  compressionLevel = 6,
  password?: string,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ArchiveProgressResult> {
  const entries = await extractRarEntries(buffer, password, onProgress, signal);
  throwIfAborted(signal);

  onProgress?.({
    phase: 'finalizing',
    current: entries.length,
    total: entries.length,
    percent: 90,
  });

  const zipBuffer = buildZipBufferFromEntries(entries, compressionLevel);
  return { buffer: zipBuffer, entryCount: entries.length };
}

export async function rarBufferToTarBuffer(
  buffer: ArrayBuffer,
  password?: string,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ArchiveProgressResult> {
  const entries = await extractRarEntries(buffer, password, onProgress, signal);
  throwIfAborted(signal);

  onProgress?.({
    phase: 'finalizing',
    current: entries.length,
    total: entries.length,
    percent: 85,
  });

  const tarBytes = await buildTarBytes(entries);
  return { buffer: toOwnedArrayBuffer(tarBytes), entryCount: entries.length };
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

/**
 * Worker-safe archive merge: extracts multiple ZIP/TAR/RAR `ArrayBuffer`s,
 * deduplicates entry paths, and re-packages them into a single ZIP or TAR.
 */
export async function mergeArchiveBuffers(
  buffers: readonly ArrayBuffer[],
  sourceFormat: 'zip' | 'tar' | 'rar',
  targetFormat: 'zip' | 'tar',
  compressionLevel = 6,
  password?: string,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ArchiveProgressResult> {
  const reportProgress = createThrottledProgress(onProgress);
  const seenPaths = new Set<string>();
  const mergedEntries: TarEntry[] = [];
  const total = buffers.length;

  for (let i = 0; i < total; i++) {
    throwIfAborted(signal);
    reportProgress?.({
      phase: i === 0 ? 'loading' : 'processing',
      current: i + 1,
      total,
      percent: Math.round(10 + (i / total) * 65),
    });

    let entries: TarEntry[];
    if (sourceFormat === 'zip') {
      entries = parseZipEntries(buffers[i]);
    } else if (sourceFormat === 'tar') {
      const rawBytes = await maybeDecompressGzip(new Uint8Array(buffers[i]));
      entries = await parseTarEntries(rawBytes);
    } else {
      entries = await extractRarEntries(
        buffers[i],
        password,
        reportProgress,
        signal,
      );
    }

    for (let j = 0; j < entries.length; j++) {
      const entry = entries[j];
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
    current: total,
    total,
    percent: 85,
  });

  if (targetFormat === 'tar') {
    const tarBytes = await buildTarBytes(mergedEntries);
    return {
      buffer: toOwnedArrayBuffer(tarBytes),
      entryCount: mergedEntries.length,
    };
  }

  const zipBuffer = buildZipBufferFromEntries(mergedEntries, compressionLevel);
  return { buffer: zipBuffer, entryCount: mergedEntries.length };
}
