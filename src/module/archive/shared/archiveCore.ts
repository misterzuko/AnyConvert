import JSZip from 'jszip';
import { createYieldController } from '../../shared/yieldToMain';
import { ConverterError, type ProgressCallback } from '../../types';
import { buildTarBytes, parseTarEntries, type TarEntry } from './tarCodec';

export interface ArchiveProgressResult {
  buffer: ArrayBuffer;
  entryCount: number;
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
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const stream = new Blob([copy.buffer])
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
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new ConverterError('CONVERSION_FAILED', 'Invalid ZIP archive');
  }

  const zipObjects = Object.values(zip.files);
  if (zipObjects.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'ZIP archive contains no entries');
  }

  const entries: TarEntry[] = [];
  const totalEntries = zipObjects.length;
  const yieldIfNeeded = createYieldController(undefined, signal);

  for (let i = 0; i < totalEntries; i++) {
    const zipEntry = zipObjects[i];
    const mtimeSeconds = zipEntry.date
      ? Math.floor(zipEntry.date.getTime() / 1000)
      : undefined;

    if (zipEntry.dir) {
      entries.push({
        name: zipEntry.name,
        data: new Uint8Array(0),
        isDirectory: true,
        mtimeSeconds,
      });
    } else {
      const data = await zipEntry.async('uint8array');
      entries.push({
        name: zipEntry.name,
        data,
        isDirectory: false,
        mtimeSeconds,
      });
    }

    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total: totalEntries,
      percent: Math.round(25 + ((i + 1) / totalEntries) * 55),
    });
    await yieldIfNeeded();
  }

  onProgress?.({
    phase: 'finalizing',
    current: totalEntries,
    total: totalEntries,
    percent: 88,
  });

  const tarBytes = await buildTarBytes(entries);
  const tarCopy = new Uint8Array(tarBytes.byteLength);
  tarCopy.set(tarBytes);
  return { buffer: tarCopy.buffer, entryCount: entries.length };
}

export async function tarBufferToZipBuffer(
  buffer: ArrayBuffer,
  compressionLevel = 6,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ArchiveProgressResult> {
  const rawBytes = await maybeDecompressGzip(new Uint8Array(buffer));

  onProgress?.({ phase: 'processing', current: 0, total: 1, percent: 35 });
  const entries = await parseTarEntries(rawBytes);

  const zip = new JSZip();
  const totalEntries = entries.length;
  const yieldIfNeeded = createYieldController(undefined, signal);

  for (let i = 0; i < totalEntries; i++) {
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
      total: totalEntries,
      percent: Math.round(45 + ((i + 1) / totalEntries) * 35),
    });
    await yieldIfNeeded();
  }

  onProgress?.({
    phase: 'finalizing',
    current: totalEntries,
    total: totalEntries,
    percent: 88,
  });

  const level = Math.min(9, Math.max(1, compressionLevel));
  const zipBuffer = await zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
    compressionOptions: { level },
  });

  return { buffer: zipBuffer, entryCount: entries.length };
}

export async function bundleBuffersToZipBuffer(
  items: readonly { fileName: string; buffer: ArrayBuffer }[],
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  for (const item of items) {
    zip.file(item.fileName, item.buffer);
  }
  return zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
