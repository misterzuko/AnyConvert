import sevenzWasmUrl from '7z-wasm/7zz.wasm?url';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { bytesToBlob, toOwnedArrayBuffer } from '../../shared/bufferUtils';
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
  buildZipBufferFromEntries,
} from './archiveCore';
import { buildTarBytes, type TarEntry } from './tarCodec';

let cachedSevenzWasmPromise: Promise<ArrayBuffer | undefined> | null = null;

async function getSevenzWasmBinary(): Promise<ArrayBuffer | undefined> {
  if (!cachedSevenzWasmPromise) {
    cachedSevenzWasmPromise = (async () => {
      if (typeof fetch !== 'function') return undefined;
      try {
        const res = await fetch(sevenzWasmUrl);
        if (res.ok) {
          return await res.arrayBuffer();
        }
      } catch {
        // Fallback to default loader in Node/Vitest environments
      }
      return undefined;
    })();
  }
  return cachedSevenzWasmPromise;
}

export function isLikely7zFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return (
    lower.endsWith('.7z') ||
    mime === 'application/x-7z-compressed' ||
    mime === 'application/x-7z'
  );
}

interface SevenZipModule {
  callMain: (args: string[]) => number;
  FS: {
    writeFile: (path: string, data: Uint8Array) => void;
    readFile: (path: string) => Uint8Array;
    readdir: (path: string) => string[];
    stat: (path: string) => { mode: number; mtime?: Date };
    isDir: (mode: number) => boolean;
    mkdir: (path: string) => void;
    unlink?: (path: string) => void;
  };
}

function walkVirtualFs(
  fs: SevenZipModule['FS'],
  rootDir: string,
  currentDir: string,
  out: TarEntry[],
): void {
  const names = fs.readdir(currentDir).filter((n) => n !== '.' && n !== '..');
  for (const name of names) {
    const fullPath = currentDir === '/' ? `/${name}` : `${currentDir}/${name}`;
    const relativeName = fullPath.slice(rootDir.length + 1).replace(/^\/+/, '');
    const st = fs.stat(fullPath);
    const mtimeSeconds = st.mtime ? Math.floor(st.mtime.getTime() / 1000) : 0;
    if (fs.isDir(st.mode)) {
      out.push({
        name: relativeName.endsWith('/') ? relativeName : `${relativeName}/`,
        data: new Uint8Array(0),
        isDirectory: true,
        mtimeSeconds,
      });
      walkVirtualFs(fs, rootDir, fullPath, out);
    } else {
      const data = fs.readFile(fullPath);
      out.push({
        name: relativeName,
        data: new Uint8Array(data),
        isDirectory: false,
        mtimeSeconds,
      });
    }
  }
}

export async function extract7zEntries(
  buffer: ArrayBuffer,
  onProgress?: ProgressCallback,
): Promise<TarEntry[]> {
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const [mod, wasmBinary] = await Promise.all([
    import('7z-wasm'),
    getSevenzWasmBinary(),
  ]);
  const factory = (mod.default ?? mod) as unknown as (
    opts?: Record<string, unknown>,
  ) => Promise<SevenZipModule>;

  const sevenZip = await factory({
    ...(wasmBinary ? { wasmBinary: wasmBinary.slice(0) } : {}),
    locateFile: (filePath: string) =>
      filePath.endsWith('.wasm') ? sevenzWasmUrl : filePath,
    noExitRuntime: true,
    print: () => undefined,
    printErr: () => undefined,
  });

  const inputPath = '/input.7z';
  const outDir = '/out_extract';
  try {
    sevenZip.FS.mkdir(outDir);
  } catch {
    // directory may already exist
  }

  try {
    sevenZip.FS.writeFile(inputPath, new Uint8Array(buffer));
    onProgress?.({ phase: 'processing', current: 0, total: 1, percent: 40 });
    const exitCode = sevenZip.callMain(['x', inputPath, `-o${outDir}`, '-y']);
    if (typeof exitCode === 'number' && exitCode !== 0) {
      throw new ConverterError(
        'CONVERSION_FAILED',
        `7z extraction failed with code ${exitCode}`,
      );
    }
  } catch (err) {
    if (err instanceof ConverterError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (/password|encrypt/i.test(msg)) {
      throw new ConverterError('PASSWORD_PROTECTED', '7z archive is password protected');
    }
    throw new ConverterError('CONVERSION_FAILED', `Failed to extract 7z archive: ${msg}`);
  }

  const entries: TarEntry[] = [];
  walkVirtualFs(sevenZip.FS, outDir, outDir, entries);
  const fileEntries = entries.filter((e) => !e.isDirectory);
  if (fileEntries.length === 0) {
    throw new ConverterError('EMPTY_FILE', '7z archive contains no extractable files');
  }
  return entries;
}

export async function sevenzBufferToZipBuffer(
  buffer: ArrayBuffer,
  compressionLevel = 6,
  onProgress?: ProgressCallback,
): Promise<ArchiveProgressResult> {
  const entries = await extract7zEntries(buffer, onProgress);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 85 });
  const zipBuffer = buildZipBufferFromEntries(entries, compressionLevel);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });
  return {
    buffer: zipBuffer,
    entryCount: entries.filter((e) => !e.isDirectory).length,
  };
}

export async function sevenzBufferToTarBuffer(
  buffer: ArrayBuffer,
  onProgress?: ProgressCallback,
): Promise<ArchiveProgressResult> {
  const entries = await extract7zEntries(buffer, onProgress);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 85 });
  const tarBytes = await buildTarBytes(entries);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });
  return {
    buffer: toOwnedArrayBuffer(tarBytes),
    entryCount: entries.filter((e) => !e.isDirectory).length,
  };
}

function createArchiveWorker(): Worker {
  return new Worker(new URL('../archive.worker.ts', import.meta.url), {
    type: 'module',
  });
}

export async function convert7zArchive(
  file: File,
  targetFormat: 'zip' | 'tar',
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikely7zFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected 7Z archive file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', '7Z archive file is empty');
  }
  assertFileSizeLimit(file, MAX_ARCHIVE_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 10 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  const req: ArchiveWorkerRequest =
    targetFormat === 'zip'
      ? { kind: '7z-to-zip', buffer, compressionLevel: 6 }
      : { kind: '7z-to-tar', buffer };

  const runFallback = () =>
    targetFormat === 'zip'
      ? sevenzBufferToZipBuffer(buffer, 6, onProgress)
      : sevenzBufferToTarBuffer(buffer, onProgress);

  const result = await runWorkerTask<ArchiveWorkerRequest, ArchiveProgressResult>({
    createWorker: createArchiveWorker,
    payload: req,
    transfer: [buffer],
    onProgress,
    signal,
    fallback: () => runFallback(),
  });

  const mime = targetFormat === 'zip' ? 'application/zip' : 'application/x-tar';
  const baseName = getBaseFileName(file.name);
  return {
    artifacts: [
      {
        fileName: `${baseName}.${targetFormat}`,
        mimeType: mime,
        blob: bytesToBlob(new Uint8Array(result.buffer), mime),
      },
    ],
    pageCount: result.entryCount,
  };
}
