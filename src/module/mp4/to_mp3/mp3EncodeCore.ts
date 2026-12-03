import { Mp3Encoder } from '@breezystack/lamejs';
import { createYieldController } from '../../shared/yieldToMain';
import type { ProgressCallback } from '../../types';

export type Mp3Bitrate = 128 | 192 | 256 | 320;

function fillInt16Chunk(
  input: Float32Array,
  offset: number,
  count: number,
  target: Int16Array,
): Int16Array {
  for (let i = 0; i < count; i++) {
    const sample = Math.max(-1, Math.min(1, input[offset + i]));
    target[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return count === target.length ? target : target.subarray(0, count);
}

/**
 * Pure CPU PCM -> MP3 encoding using `@breezystack/lamejs`.
 * Runs inside `mp3Encode.worker.ts` or as a main-thread fallback.
 */
export async function encodePcmToMp3Bytes(
  channels: Float32Array[],
  sampleRate: number,
  bitrate: Mp3Bitrate = 192,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const numChannels = Math.min(2, Math.max(1, channels.length));
  const left = channels[0];
  const right = numChannels === 2 ? channels[1] : null;

  const encoder = new Mp3Encoder(numChannels, sampleRate, bitrate);
  const blockSize = 1152;
  const leftChunkBuf = new Int16Array(blockSize);
  const rightChunkBuf = right ? new Int16Array(blockSize) : null;
  const chunks: Uint8Array[] = [];
  const totalSamples = left.length;
  const yieldIfNeeded = createYieldController(undefined, signal);

  let blockCounter = 0;
  for (let i = 0; i < totalSamples; i += blockSize) {
    const count = Math.min(blockSize, totalSamples - i);
    const leftChunk = fillInt16Chunk(left, i, count, leftChunkBuf);
    const encoded: Uint8Array =
      right && rightChunkBuf
        ? encoder.encodeBuffer(
            leftChunk,
            fillInt16Chunk(right, i, count, rightChunkBuf),
          )
        : encoder.encodeBuffer(leftChunk);

    if (encoded.length > 0) {
      chunks.push(new Uint8Array(encoded));
    }

    blockCounter++;
    if (blockCounter % 64 === 0) {
      const ratio = Math.min(1, (i + count) / Math.max(1, totalSamples));
      onProgress?.({
        phase: 'processing',
        current: 1,
        total: 1,
        percent: Math.round(25 + ratio * 65),
      });
      await yieldIfNeeded();
    }
  }

  const flushed: Uint8Array = encoder.flush();
  if (flushed.length > 0) {
    chunks.push(new Uint8Array(flushed));
  }

  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.length;
  }
  return combined;
}
