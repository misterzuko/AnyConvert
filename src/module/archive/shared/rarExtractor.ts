import JSZip from 'jszip';
import {
  createExtractorFromData,
  UnrarError,
} from 'node-unrar-js/esm/index.esm.js';
import unrarWasmUrl from 'node-unrar-js/esm/js/unrar.wasm?url';
import { createYieldController } from '../../shared/yieldToMain';
import { ConverterError, type ProgressCallback } from '../../types';
import type { ArchiveProgressResult } from './archiveCore';
import { buildTarBytes, type TarEntry } from './tarCodec';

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
 */
export async function extractRarEntries(
  buffer: ArrayBuffer,
  password?: string,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<TarEntry[]> {
  try {
    const wasmBinary = await getUnrarWasmBinary();
    const extractor = await createExtractorFromData({
      data: buffer,
      wasmBinary,
      password: password || undefined,
    });

    const list = extractor.getFileList();
    if (list.arcHeader.flags.headerEncrypted && !password) {
      throw new ConverterError(
        'PASSWORD_PROTECTED',
        'RAR archive header is password-protected',
      );
    }

    const extracted = extractor.extract({
      password: password || undefined,
    });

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
        onProgress?.({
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
  const zip = new JSZip();
  const total = entries.length;
  const yieldIfNeeded = createYieldController(undefined, signal);

  for (let i = 0; i < total; i++) {
    const entry = entries[i];
    const date =
      entry.mtimeSeconds && entry.mtimeSeconds > 0
        ? new Date(entry.mtimeSeconds * 1000)
        : undefined;

    if (entry.isDirectory) {
      zip.folder(entry.name);
    } else {
      zip.file(entry.name, entry.data, date ? { date } : undefined);
    }

    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total,
      percent: Math.round(55 + ((i + 1) / total) * 30),
    });
    await yieldIfNeeded();
  }

  onProgress?.({
    phase: 'finalizing',
    current: total,
    total,
    percent: 90,
  });

  const level = Math.min(9, Math.max(1, compressionLevel));
  const zipBuffer = await zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
    compressionOptions: { level },
  });

  return { buffer: zipBuffer, entryCount: entries.length };
}

export async function rarBufferToTarBuffer(
  buffer: ArrayBuffer,
  password?: string,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ArchiveProgressResult> {
  const entries = await extractRarEntries(buffer, password, onProgress, signal);

  onProgress?.({
    phase: 'finalizing',
    current: entries.length,
    total: entries.length,
    percent: 85,
  });

  const tarBytes = await buildTarBytes(entries);
  const copy = new Uint8Array(tarBytes.byteLength);
  copy.set(tarBytes);

  return { buffer: copy.buffer, entryCount: entries.length };
}
