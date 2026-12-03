import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import {
  assertFileSizeLimit,
  assertMediaDurationLimit,
  MAX_MEDIA_FILE_BYTES,
} from '../../shared/limits';
import { runWorkerTask } from '../../shared/workerRunner';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';
import { encodePcmToMp3Bytes, type Mp3Bitrate } from './mp3EncodeCore';

export type { Mp3Bitrate };

export interface Mp4ToMp3Options {
  /** Target MP3 bitrate in kbps (default 192). */
  bitrate?: Mp3Bitrate;
}

export function isLikelyMp4File(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.mp4') ||
    lower.endsWith('.m4v') ||
    file.type.toLowerCase() === 'video/mp4'
  );
}

export async function decodeAudioFromArrayBuffer(
  buffer: ArrayBuffer,
): Promise<AudioBuffer> {
  const AudioCtx =
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Web Audio API is unavailable in this browser',
    );
  }

  const ctx = new AudioCtx();
  try {
    const copy = buffer.slice(0);
    return await ctx.decodeAudioData(copy);
  } catch {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Failed to decode audio track from MP4',
    );
  } finally {
    if (typeof ctx.close === 'function') {
      await ctx.close().catch(() => undefined);
    }
  }
}

export async function encodePcmToMp3(
  channels: Float32Array[],
  sampleRate: number,
  bitrate: Mp3Bitrate = 192,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  return encodePcmToMp3Bytes(channels, sampleRate, bitrate, onProgress, signal);
}

export async function convertMp4ToMp3(
  file: File,
  options: Mp4ToMp3Options = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelyMp4File(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected MP4 file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'MP4 file is empty');
  }
  assertFileSizeLimit(file, MAX_MEDIA_FILE_BYTES);
  throwIfAborted(signal);

  const bitrate = options.bitrate ?? 192;
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });

  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  const audioBuffer = await decodeAudioFromArrayBuffer(buffer);
  // Ignore decoded AudioBuffer if user cancelled during decodeAudioData
  throwIfAborted(signal);

  if (audioBuffer.length === 0 || audioBuffer.numberOfChannels === 0) {
    throw new ConverterError('EMPTY_FILE', 'No audio track found in MP4');
  }
  assertMediaDurationLimit(audioBuffer.duration);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 25 });

  // Copy each PCM Float32 channel into an owned ArrayBuffer before transferring
  const channels: Float32Array[] = [];
  const channelBuffers: ArrayBuffer[] = [];
  const channelCount = Math.min(2, audioBuffer.numberOfChannels);
  for (let ch = 0; ch < channelCount; ch++) {
    const copiedChannel = new Float32Array(audioBuffer.getChannelData(ch));
    channels.push(copiedChannel);
    channelBuffers.push(copiedChannel.buffer);
  }

  const mp3Buffer = await runWorkerTask<
    { channels: ArrayBuffer[]; sampleRate: number; bitrate: Mp3Bitrate },
    ArrayBuffer
  >({
    createWorker: () =>
      new Worker(new URL('./mp3Encode.worker.ts', import.meta.url), {
        type: 'module',
      }),
    payload: {
      channels: channelBuffers,
      sampleRate: audioBuffer.sampleRate,
      bitrate,
    },
    transfer: channelBuffers,
    onProgress,
    signal,
    fallback: async (sig) => {
      const bytes = await encodePcmToMp3Bytes(
        channels,
        audioBuffer.sampleRate,
        bitrate,
        onProgress,
        sig,
      );
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return copy.buffer;
    },
  });

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 95 });

  const blob = new Blob([mp3Buffer], { type: 'audio/mpeg' });
  const baseName = getBaseFileName(file.name);
  const fileName = `${baseName}.mp3`;

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName,
        mimeType: 'audio/mpeg',
        blob,
        durationSeconds: audioBuffer.duration,
      },
    ],
    pageCount: 1,
  };
}
