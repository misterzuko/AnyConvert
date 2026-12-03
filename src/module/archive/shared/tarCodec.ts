import { createYieldController } from '../../shared/yieldToMain';
import { ConverterError } from '../../types';

export interface TarEntry {
  name: string;
  data: Uint8Array;
  isDirectory: boolean;
  mode?: number;
  mtimeSeconds?: number;
}

const TAR_BLOCK_SIZE = 512;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

function readAsciiString(
  bytes: Uint8Array,
  start: number,
  length: number,
): string {
  let end = start;
  const max = Math.min(bytes.length, start + length);
  while (end < max && bytes[end] !== 0) {
    end++;
  }
  return textDecoder.decode(bytes.subarray(start, end));
}

function readOctal(bytes: Uint8Array, start: number, length: number): number {
  const raw = readAsciiString(bytes, start, length).trim();
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 8);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function writeAscii(
  target: Uint8Array,
  offset: number,
  value: string,
  maxLength: number,
): void {
  const encoded = textEncoder.encode(value);
  const len = Math.min(encoded.length, maxLength);
  target.set(encoded.subarray(0, len), offset);
}

function writeOctal(
  target: Uint8Array,
  offset: number,
  value: number,
  fieldLength: number,
): void {
  const safe = Math.max(0, Math.floor(value));
  const digitsLen = fieldLength - 1;
  const oct = safe.toString(8).padStart(digitsLen, '0');
  const trimmed = oct.length > digitsLen ? oct.slice(-digitsLen) : oct;
  writeAscii(target, offset, trimmed, digitsLen);
  target[offset + digitsLen] = 0;
}

function isZeroBlock(bytes: Uint8Array, offset: number): boolean {
  const end = Math.min(bytes.length, offset + TAR_BLOCK_SIZE);
  for (let i = offset; i < end; i++) {
    if (bytes[i] !== 0) return false;
  }
  return true;
}

function computeHeaderChecksum(header: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < TAR_BLOCK_SIZE; i++) {
    sum += i >= 148 && i < 156 ? 32 : header[i];
  }
  return sum;
}

function verifyHeaderChecksum(header: Uint8Array): boolean {
  const stored = readOctal(header, 148, 8);
  return stored > 0 && stored === computeHeaderChecksum(header);
}

function parsePaxPath(payload: Uint8Array): string | null {
  const text = textDecoder.decode(payload);
  for (const line of text.split('\n')) {
    const spaceIdx = line.indexOf(' ');
    if (spaceIdx === -1) continue;
    const kv = line.slice(spaceIdx + 1);
    if (kv.startsWith('path=')) {
      return kv.slice(5);
    }
  }
  return null;
}

function createUstarHeader(
  name: string,
  size: number,
  typeFlag: string,
  mode: number,
  mtimeSeconds: number,
  prefix = '',
): Uint8Array {
  const header = new Uint8Array(TAR_BLOCK_SIZE);
  writeAscii(header, 0, name, 100);
  writeOctal(header, 100, mode, 8);
  writeOctal(header, 108, 0, 8); // uid
  writeOctal(header, 116, 0, 8); // gid
  writeOctal(header, 124, size, 12);
  writeOctal(header, 136, mtimeSeconds, 12);
  header.fill(32, 148, 156); // checksum placeholder
  header[156] = typeFlag.charCodeAt(0);
  writeAscii(header, 257, 'ustar', 6);
  header[262] = 0;
  writeAscii(header, 263, '00', 2);
  if (prefix) {
    writeAscii(header, 345, prefix, 155);
  }

  const checksum = computeHeaderChecksum(header);
  const chkStr = checksum.toString(8).padStart(6, '0');
  writeAscii(header, 148, chkStr, 6);
  header[154] = 0;
  header[155] = 32;
  return header;
}

function splitUstarPath(fullPath: string): {
  name: string;
  prefix: string;
  needsLongLink: boolean;
} {
  const normalized = fullPath.replace(/^\/+/, '');
  const fullBytes = textEncoder.encode(normalized);
  if (fullBytes.length <= 100) {
    return { name: normalized, prefix: '', needsLongLink: false };
  }

  const slashIdx = normalized.lastIndexOf('/');
  if (slashIdx > 0) {
    const prefix = normalized.slice(0, slashIdx);
    const name = normalized.slice(slashIdx + 1);
    if (
      textEncoder.encode(prefix).length <= 155 &&
      textEncoder.encode(name).length <= 100
    ) {
      return { name, prefix, needsLongLink: false };
    }
  }

  return {
    name: normalized.slice(0, 100),
    prefix: '',
    needsLongLink: true,
  };
}

/**
 * Parse a POSIX USTAR / GNU TAR byte buffer into file and directory entries.
 */
export async function parseTarEntries(
  bytes: Uint8Array,
): Promise<TarEntry[]> {
  if (bytes.length < TAR_BLOCK_SIZE) {
    throw new ConverterError('CONVERSION_FAILED', 'Invalid TAR archive');
  }

  const entries: TarEntry[] = [];
  const yieldIfNeeded = createYieldController();
  let offset = 0;
  let nextLongName: string | null = null;
  let nextPaxPath: string | null = null;
  let validHeaderCount = 0;

  while (offset + TAR_BLOCK_SIZE <= bytes.length) {
    const header = bytes.subarray(offset, offset + TAR_BLOCK_SIZE);
    if (isZeroBlock(bytes, offset)) {
      break;
    }

    if (!verifyHeaderChecksum(header)) {
      if (validHeaderCount === 0) {
        throw new ConverterError('CONVERSION_FAILED', 'Invalid TAR header');
      }
      break;
    }

    validHeaderCount++;
    offset += TAR_BLOCK_SIZE;

    const rawName = readAsciiString(header, 0, 100);
    const prefix = readAsciiString(header, 345, 155);
    const ustarName = prefix ? `${prefix}/${rawName}` : rawName;
    const mode = readOctal(header, 100, 8) || 0o644;
    const size = readOctal(header, 124, 12);
    const mtimeSeconds = readOctal(header, 136, 12);
    const typeFlag = String.fromCharCode(header[156] || 48);

    const paddedSize = Math.ceil(size / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;
    if (offset + size > bytes.length) {
      throw new ConverterError('CONVERSION_FAILED', 'Truncated TAR entry');
    }

    const payload = bytes.subarray(offset, offset + size);
    offset = Math.min(bytes.length, offset + paddedSize);

    if (typeFlag === 'L') {
      nextLongName = textDecoder.decode(payload).replace(/\0+$/, '');
      continue;
    }
    if (typeFlag === 'x') {
      nextPaxPath = parsePaxPath(payload);
      continue;
    }
    if (typeFlag === 'g') {
      continue;
    }

    const resolvedName = (nextPaxPath ?? nextLongName ?? ustarName).replace(
      /^\/+/,
      '',
    );
    nextLongName = null;
    nextPaxPath = null;

    if (!resolvedName) {
      continue;
    }

    const isDirectory = typeFlag === '5' || resolvedName.endsWith('/');
    if (typeFlag === '0' || typeFlag === '\0' || isDirectory) {
      const dataCopy = new Uint8Array(payload.length);
      dataCopy.set(payload);
      entries.push({
        name: resolvedName,
        data: isDirectory ? new Uint8Array(0) : dataCopy,
        isDirectory,
        mode,
        mtimeSeconds,
      });
    }

    await yieldIfNeeded();
  }

  if (entries.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'TAR archive contains no entries');
  }

  return entries;
}

/**
 * Serialize archive entries into a valid POSIX USTAR TAR byte array.
 */
export async function buildTarBytes(
  entries: readonly TarEntry[],
): Promise<Uint8Array> {
  const blocks: Uint8Array[] = [];
  const yieldIfNeeded = createYieldController();
  const defaultMtime = Math.floor(Date.now() / 1000);

  for (const entry of entries) {
    const cleanName = entry.isDirectory
      ? `${entry.name.replace(/^\/+/, '').replace(/\/+$/, '')}/`
      : entry.name.replace(/^\/+/, '');
    if (!cleanName || cleanName === '/') continue;

    const mode = entry.mode ?? (entry.isDirectory ? 0o755 : 0o644);
    const mtime = entry.mtimeSeconds ?? defaultMtime;
    const typeFlag = entry.isDirectory ? '5' : '0';
    const data = entry.isDirectory ? new Uint8Array(0) : entry.data;

    const { name, prefix, needsLongLink } = splitUstarPath(cleanName);

    if (needsLongLink) {
      const nameBytes = textEncoder.encode(`${cleanName}\0`);
      blocks.push(
        createUstarHeader('././@LongLink', nameBytes.length, 'L', 0o644, mtime),
      );
      const namePad =
        Math.ceil(nameBytes.length / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;
      const paddedNameBlock = new Uint8Array(namePad);
      paddedNameBlock.set(nameBytes, 0);
      blocks.push(paddedNameBlock);
    }

    blocks.push(
      createUstarHeader(name, data.length, typeFlag, mode, mtime, prefix),
    );

    if (data.length > 0) {
      const paddedLen =
        Math.ceil(data.length / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;
      const paddedData = new Uint8Array(paddedLen);
      paddedData.set(data, 0);
      blocks.push(paddedData);
    }

    await yieldIfNeeded();
  }

  // Standard 1024-byte (two 512-byte blocks) zero trailer
  blocks.push(new Uint8Array(TAR_BLOCK_SIZE * 2));

  const totalLength = blocks.reduce((sum, b) => sum + b.length, 0);
  const result = new Uint8Array(totalLength);
  let cursor = 0;
  for (const block of blocks) {
    result.set(block, cursor);
    cursor += block.length;
  }

  return result;
}
