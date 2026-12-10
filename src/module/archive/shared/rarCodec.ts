import { createThrottledProgress } from '../../shared/bufferUtils';
import { createYieldController, throwIfAborted } from '../../shared/yieldToMain';
import { ConverterError, type ProgressCallback } from '../../types';
import type { TarEntry } from './tarCodec';

const RAR5_SIGNATURE = new Uint8Array([
  0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00,
]);

const textEncoder = new TextEncoder();

/**
 * Slicing-by-8 IEEE 802.3 CRC-32 lookup tables (8 x 256 uint32 = 8 KB).
 * Processes 8 bytes per loop iteration for high throughput on large payloads.
 */
const CRC32_TABLES: Uint32Array[] = (() => {
  const tables: Uint32Array[] = Array.from(
    { length: 8 },
    () => new Uint32Array(256),
  );
  const t0 = tables[0];
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t0[i] = c >>> 0;
  }
  for (let t = 1; t < 8; t++) {
    const prev = tables[t - 1];
    const curr = tables[t];
    for (let i = 0; i < 256; i++) {
      const p = prev[i];
      curr[i] = ((p >>> 8) ^ t0[p & 0xff]) >>> 0;
    }
  }
  return tables;
})();

/**
 * Compute standard IEEE 802.3 CRC-32 over `bytes` using Slicing-by-8.
 */
export function crc32(bytes: Uint8Array): number {
  const len = bytes.length;
  if (len === 0) return 0;

  const [t0, t1, t2, t3, t4, t5, t6, t7] = CRC32_TABLES;
  let crc = 0xffffffff;
  let i = 0;

  while (i + 8 <= len) {
    crc ^=
      bytes[i] |
      (bytes[i + 1] << 8) |
      (bytes[i + 2] << 16) |
      (bytes[i + 3] << 24);
    crc =
      t7[crc & 0xff] ^
      t6[(crc >>> 8) & 0xff] ^
      t5[(crc >>> 16) & 0xff] ^
      t4[(crc >>> 24) & 0xff] ^
      t3[bytes[i + 4]] ^
      t2[bytes[i + 5]] ^
      t1[bytes[i + 6]] ^
      t0[bytes[i + 7]];
    i += 8;
  }

  while (i < len) {
    crc = t0[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    i++;
  }

  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Encode an unsigned integer (up to 64-bit safe range) as a RAR 5.0 `vint`.
 */
export function encodeVint(value: number): Uint8Array {
  const safe = Math.max(0, Math.floor(value));
  if (safe < 0x80) {
    return new Uint8Array([safe]);
  }

  const out: number[] = [];
  let n = BigInt(safe);
  while (n >= 0x80n) {
    out.push(Number(n & 0x7fn) | 0x80);
    n >>= 7n;
  }
  out.push(Number(n));
  return new Uint8Array(out);
}

function writeUint32LE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = value & 0xff;
  target[offset + 1] = (value >>> 8) & 0xff;
  target[offset + 2] = (value >>> 16) & 0xff;
  target[offset + 3] = (value >>> 24) & 0xff;
}

function concatParts(parts: readonly (Uint8Array | number)[]): Uint8Array {
  let total = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    total += typeof p === 'number' ? 1 : p.length;
  }
  const out = new Uint8Array(total);
  let cursor = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (typeof p === 'number') {
      out[cursor++] = p;
    } else {
      out.set(p, cursor);
      cursor += p.length;
    }
  }
  return out;
}

/**
 * Wrap a RAR 5.0 header body (`Header type` through optional `Extra area`)
 * with `Header CRC32` (uint32 LE) and `Header size` (vint).
 */
function finalizeRar5Header(body: Uint8Array): Uint8Array {
  const sizeVint = encodeVint(body.length);
  const block = new Uint8Array(4 + sizeVint.length + body.length);
  block.set(sizeVint, 4);
  block.set(body, 4 + sizeVint.length);
  const headerCrc = crc32(block.subarray(4));
  writeUint32LE(block, 0, headerCrc);
  return block;
}

/**
 * Sanitize an archive entry path against Zip-Slip / Tar-Slip traversal and
 * OS-specific backslash separators.
 */
export function sanitizeArchiveEntryPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, '/').replace(/\0/g, '');
  const parts = normalized.split('/');
  const safeSegments: string[] = [];

  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (safeSegments.length > 0) {
        safeSegments.pop();
      }
      continue;
    }
    safeSegments.push(seg);
  }

  return safeSegments.join('/');
}

/**
 * Deduplicate an entry path case-insensitively while preserving its directory
 * prefix and file extension.
 */
export function deduplicateEntryPath(rawPath: string, seen: Set<string>): string {
  const normalized = sanitizeArchiveEntryPath(rawPath);
  if (!normalized) return '';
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

const RAR5_MAIN_HEADER = finalizeRar5Header(
  new Uint8Array([
    1, // Header type: Main archive header
    0, // Header flags: none
    0, // Archive flags: standalone non-solid archive
  ]),
);

const RAR5_END_HEADER = finalizeRar5Header(
  new Uint8Array([
    5, // Header type: End of archive header
    0, // Header flags: none
    0, // End of archive flags: final/single volume
  ]),
);

/**
 * Package `TarEntry[]` into a spec-compliant RAR 5.0 archive (`STORE`, method 0)
 * using a single final output buffer allocation and Slicing-by-8 CRC-32.
 */
export async function buildRar5Bytes(
  entries: readonly TarEntry[],
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  interface PreparedRarEntry {
    header: Uint8Array;
    data: Uint8Array;
  }

  const reportProgress = createThrottledProgress(onProgress);
  const yieldIfNeeded = createYieldController(undefined, signal);
  const defaultMtime = Math.floor(Date.now() / 1000);
  const seenFilePaths = new Set<string>();
  const seenDirPaths = new Set<string>();
  const prepared: PreparedRarEntry[] = [];
  const totalEntries = entries.length;
  let totalLength =
    RAR5_SIGNATURE.length + RAR5_MAIN_HEADER.length + RAR5_END_HEADER.length;

  for (let i = 0; i < totalEntries; i++) {
    throwIfAborted(signal);
    const entry = entries[i];
    const sanitized = sanitizeArchiveEntryPath(entry.name);
    if (!sanitized) continue;

    if (entry.isDirectory) {
      const dirKey = sanitized.toLowerCase();
      if (seenDirPaths.has(dirKey)) continue;
      seenDirPaths.add(dirKey);

      const mtime =
        entry.mtimeSeconds && entry.mtimeSeconds > 0
          ? entry.mtimeSeconds >>> 0
          : defaultMtime >>> 0;
      const mtimeBytes = new Uint8Array(4);
      writeUint32LE(mtimeBytes, 0, mtime);
      const nameBytes = textEncoder.encode(sanitized);
      const mode = entry.mode ?? 0o040755;

      const body = concatParts([
        2, // Header type: File header
        0, // Header flags: no extra area, no data area
        0x0001 | 0x0002, // File flags: Directory + Unix mtime
        0, // Unpacked size: 0
        encodeVint(mode), // Unix attributes
        mtimeBytes,
        0, // Compression information: version 0, STORE (method 0)
        1, // Host OS: Unix
        encodeVint(nameBytes.length),
        nameBytes,
      ]);

      const header = finalizeRar5Header(body);
      totalLength += header.length;
      prepared.push({ header, data: new Uint8Array(0) });
    } else {
      const uniqueName = deduplicateEntryPath(sanitized, seenFilePaths);
      if (!uniqueName) continue;

      const data = entry.data;
      const mtime =
        entry.mtimeSeconds && entry.mtimeSeconds > 0
          ? entry.mtimeSeconds >>> 0
          : defaultMtime >>> 0;
      const mtimeBytes = new Uint8Array(4);
      writeUint32LE(mtimeBytes, 0, mtime);

      const dataCrcBytes = new Uint8Array(4);
      writeUint32LE(dataCrcBytes, 0, crc32(data));

      const nameBytes = textEncoder.encode(uniqueName);
      const mode = entry.mode ?? 0o100644;
      const dataLenVint = encodeVint(data.length);

      const body = concatParts([
        2, // Header type: File header
        0x0002, // Header flags: Data area present
        dataLenVint, // Data size (packed size == unpacked size for STORE)
        0x0002 | 0x0004, // File flags: Unix mtime + Data CRC32
        dataLenVint, // Unpacked size
        encodeVint(mode), // Unix attributes
        mtimeBytes,
        dataCrcBytes,
        0, // Compression information: version 0, non-solid, STORE (method 0)
        1, // Host OS: Unix
        encodeVint(nameBytes.length),
        nameBytes,
      ]);

      const header = finalizeRar5Header(body);
      totalLength += header.length + data.length;
      prepared.push({ header, data });
    }

    reportProgress?.({
      phase: 'processing',
      current: i + 1,
      total: totalEntries,
      percent: Math.round(35 + ((i + 1) / Math.max(1, totalEntries)) * 48),
    });

    await yieldIfNeeded();
  }

  if (prepared.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'Archive contains no valid entries');
  }

  throwIfAborted(signal);
  onProgress?.({
    phase: 'finalizing',
    current: totalEntries,
    total: totalEntries,
    percent: 90,
  });

  const result = new Uint8Array(totalLength);
  let cursor = 0;

  result.set(RAR5_SIGNATURE, cursor);
  cursor += RAR5_SIGNATURE.length;

  result.set(RAR5_MAIN_HEADER, cursor);
  cursor += RAR5_MAIN_HEADER.length;

  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i];
    result.set(item.header, cursor);
    cursor += item.header.length;

    if (item.data.length > 0) {
      result.set(item.data, cursor);
      cursor += item.data.length;
    }
  }

  result.set(RAR5_END_HEADER, cursor);
  return result;
}
