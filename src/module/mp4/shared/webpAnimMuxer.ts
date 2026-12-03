export interface WebpFrameInput {
  /** Raw static WebP file bytes (RIFF....WEBP). */
  webpBytes: Uint8Array;
  /** Frame display duration in milliseconds. */
  durationMs: number;
}

function readFourCc(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

function writeFourCc(bytes: Uint8Array, offset: number, code: string): void {
  for (let i = 0; i < 4; i++) {
    bytes[offset + i] = code.charCodeAt(i);
  }
}

function writeUint24LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
  bytes[offset + 2] = (value >> 16) & 0xff;
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function writeUint32LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
  bytes[offset + 2] = (value >> 16) & 0xff;
  bytes[offset + 3] = (value >> 24) & 0xff;
}

interface ExtractedFrameChunks {
  chunks: Uint8Array[];
  hasAlpha: boolean;
}

/**
 * Extract raw image bitstream chunks (`ALPH`, `VP8 `, `VP8L`) from a static WebP RIFF file.
 */
function extractWebpFrameChunks(webpBytes: Uint8Array): ExtractedFrameChunks {
  if (
    webpBytes.length < 20 ||
    readFourCc(webpBytes, 0) !== 'RIFF' ||
    readFourCc(webpBytes, 8) !== 'WEBP'
  ) {
    throw new Error('Invalid static WebP frame container');
  }

  const chunks: Uint8Array[] = [];
  let hasAlpha = false;
  let offset = 12;

  while (offset + 8 <= webpBytes.length) {
    const fourCc = readFourCc(webpBytes, offset);
    const size = readUint32LE(webpBytes, offset + 4);
    const paddedSize = size + (size % 2);
    const chunkEnd = Math.min(webpBytes.length, offset + 8 + paddedSize);

    if (fourCc === 'VP8X' && size >= 1 && offset + 8 < webpBytes.length) {
      if ((webpBytes[offset + 8] & 0x10) !== 0) {
        hasAlpha = true;
      }
    } else if (fourCc === 'ALPH' || fourCc === 'VP8 ' || fourCc === 'VP8L') {
      if (fourCc === 'ALPH') hasAlpha = true;
      const slice = webpBytes.subarray(offset, chunkEnd);
      if (slice.length % 2 === 1) {
        const padded = new Uint8Array(slice.length + 1);
        padded.set(slice);
        chunks.push(padded);
      } else {
        chunks.push(slice);
      }
    }

    offset += 8 + paddedSize;
  }

  if (chunks.length === 0) {
    throw new Error('No VP8/VP8L bitstream chunk found in WebP frame');
  }

  return { chunks, hasAlpha };
}

/**
 * Mux multiple static WebP frames into an RFC-9649 Animated WebP RIFF container.
 */
export function muxWebpFramesToAnimatedWebp(
  frames: readonly WebpFrameInput[],
  width: number,
  height: number,
  loopCount = 0,
): Uint8Array {
  if (frames.length === 0) {
    throw new Error('Cannot build animated WebP with zero frames');
  }
  if (frames.length === 1) {
    return frames[0].webpBytes;
  }

  let anyAlpha = false;
  const anmfChunks: Uint8Array[] = [];

  for (const frame of frames) {
    const { chunks, hasAlpha } = extractWebpFrameChunks(frame.webpBytes);
    if (hasAlpha) anyAlpha = true;

    const frameBitstreamLen = chunks.reduce((sum, c) => sum + c.length, 0);
    const anmfPayloadLen = 16 + frameBitstreamLen;
    const paddedPayloadLen = anmfPayloadLen + (anmfPayloadLen % 2);
    const anmfChunk = new Uint8Array(8 + paddedPayloadLen);

    writeFourCc(anmfChunk, 0, 'ANMF');
    writeUint32LE(anmfChunk, 4, anmfPayloadLen);

    // ANMF 16-byte frame header: X/2, Y/2, W-1, H-1, Duration(ms), Flags
    writeUint24LE(anmfChunk, 8, 0);
    writeUint24LE(anmfChunk, 11, 0);
    writeUint24LE(anmfChunk, 14, Math.max(0, width - 1));
    writeUint24LE(anmfChunk, 17, Math.max(0, height - 1));
    writeUint24LE(anmfChunk, 20, Math.max(1, Math.round(frame.durationMs)));
    anmfChunk[23] = 0x02; // Do not blend (overwrite frame cleanly), no disposal

    let cursor = 24;
    for (const chunk of chunks) {
      anmfChunk.set(chunk, cursor);
      cursor += chunk.length;
    }

    anmfChunks.push(anmfChunk);
  }

  // VP8X (18 bytes) + ANIM (14 bytes) + ANMF chunks
  const vp8xChunkSize = 18;
  const animChunkSize = 14;
  const anmfTotalSize = anmfChunks.reduce((sum, c) => sum + c.length, 0);
  const riffPayloadSize = 4 + vp8xChunkSize + animChunkSize + anmfTotalSize;
  const out = new Uint8Array(8 + riffPayloadSize);

  // RIFF header
  writeFourCc(out, 0, 'RIFF');
  writeUint32LE(out, 4, riffPayloadSize);
  writeFourCc(out, 8, 'WEBP');

  // VP8X chunk
  let pos = 12;
  writeFourCc(out, pos, 'VP8X');
  writeUint32LE(out, pos + 4, 10);
  out[pos + 8] = 0x02 | (anyAlpha ? 0x10 : 0x00); // Animation + optional Alpha
  // pos+9..pos+11 reserved 0
  writeUint24LE(out, pos + 12, Math.max(0, width - 1));
  writeUint24LE(out, pos + 15, Math.max(0, height - 1));
  pos += vp8xChunkSize;

  // ANIM chunk
  writeFourCc(out, pos, 'ANIM');
  writeUint32LE(out, pos + 4, 6);
  // Background BGRA = transparent/black (0,0,0,0)
  out[pos + 8] = 0;
  out[pos + 9] = 0;
  out[pos + 10] = 0;
  out[pos + 11] = 0;
  out[pos + 12] = loopCount & 0xff;
  out[pos + 13] = (loopCount >> 8) & 0xff;
  pos += animChunkSize;

  // ANMF chunks
  for (const chunk of anmfChunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }

  return out;
}
