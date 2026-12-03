import { parseWavPcm } from '../../audio/shared/wavCodec';
import { decodeAudioFromArrayBuffer, type Mp3Bitrate } from '../../mp4/to_mp3/convert';
import { encodePcmToMp3Bytes } from '../../mp4/to_mp3/mp3EncodeCore';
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

export type { Mp3Bitrate };

export interface WavToMp3Options {
  bitrate?: Mp3Bitrate;
}

export function isLikelyWavFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return (
    lower.endsWith('.wav') ||
    mime === 'audio/wav' ||
    mime === 'audio/wave' ||
    mime === 'audio/x-wav'
  );
}

export async function convertWavToMp3(
  file: File,
  options: WavToMp3Options = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelyWavFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected WAV file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'WAV file is empty');
  }
  assertFileSizeLimit(file, MAX_MEDIA_FILE_BYTES);
  throwIfAborted(signal);

  const bitrate = options.bitrate ?? 192;
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });

  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  let channels: Float32Array[];
  let sampleRate: number;
  let duration: number;

  const parsedPcm = parseWavPcm(buffer);
  if (parsedPcm) {
    channels = parsedPcm.channels;
    sampleRate = parsedPcm.sampleRate;
    duration = parsedPcm.duration;
  } else {
    const audioBuffer = await decodeAudioFromArrayBuffer(buffer);
    throwIfAborted(signal);
    if (audioBuffer.length === 0 || audioBuffer.numberOfChannels === 0) {
      throw new ConverterError('EMPTY_FILE', 'No audio samples found in WAV');
    }
    const count = Math.min(2, audioBuffer.numberOfChannels);
    channels = [];
    for (let ch = 0; ch < count; ch++) {
      channels.push(new Float32Array(audioBuffer.getChannelData(ch)));
    }
    sampleRate = audioBuffer.sampleRate;
    duration = audioBuffer.duration;
  }

  assertMediaDurationLimit(duration);
  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 25 });

  const cappedChannels = channels.slice(0, 2);
  const channelBuffers = cappedChannels.map((ch) => {
    const copy = new Float32Array(ch);
    return copy.buffer;
  });

  const mp3Buffer = await runWorkerTask<
    { channels: ArrayBuffer[]; sampleRate: number; bitrate: Mp3Bitrate },
    ArrayBuffer
  >({
    createWorker: () =>
      new Worker(new URL('../../mp4/to_mp3/mp3Encode.worker.ts', import.meta.url), {
        type: 'module',
      }),
    payload: {
      channels: channelBuffers,
      sampleRate,
      bitrate,
    },
    transfer: channelBuffers,
    onProgress,
    signal,
    fallback: async (sig) => {
      const bytes = await encodePcmToMp3Bytes(
        cappedChannels,
        sampleRate,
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

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName: `${baseName}.mp3`,
        mimeType: 'audio/mpeg',
        blob,
        durationSeconds: duration,
      },
    ],
    pageCount: 1,
  };
}
