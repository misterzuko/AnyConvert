import { encodePcmToWavBytes } from '../../audio/shared/wavCodec';
import { isLikelyMp3File } from '../../mp3/to_mp4/convert';
import { decodeAudioFromArrayBuffer } from '../../mp4/to_mp3/convert';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import {
  assertFileSizeLimit,
  assertMediaDurationLimit,
  MAX_MEDIA_FILE_BYTES,
} from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';

export type WavChannelMode = 'original' | 'mono';
export type WavBitDepth = 16 | 32;

export interface Mp3ToWavOptions {
  channelMode?: WavChannelMode;
  bitDepth?: WavBitDepth;
}

export async function convertMp3ToWav(
  file: File,
  options: Mp3ToWavOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelyMp3File(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected MP3 file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'MP3 file is empty');
  }
  assertFileSizeLimit(file, MAX_MEDIA_FILE_BYTES);
  throwIfAborted(signal);

  const channelMode: WavChannelMode = options.channelMode ?? 'original';
  const bitDepth: WavBitDepth = options.bitDepth ?? 16;

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  const audioBuffer = await decodeAudioFromArrayBuffer(buffer);
  throwIfAborted(signal);

  if (audioBuffer.length === 0 || audioBuffer.numberOfChannels === 0) {
    throw new ConverterError('EMPTY_FILE', 'No audio samples found in MP3');
  }
  assertMediaDurationLimit(audioBuffer.duration);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 55 });

  const channelCount = Math.min(2, audioBuffer.numberOfChannels);
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < channelCount; ch++) {
    channels.push(new Float32Array(audioBuffer.getChannelData(ch)));
  }

  const wavBytes = encodePcmToWavBytes(channels, audioBuffer.sampleRate, {
    mono: channelMode === 'mono',
    bitDepth,
  });
  throwIfAborted(signal);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 92 });

  const copy = new Uint8Array(wavBytes.byteLength);
  copy.set(wavBytes);
  const blob = new Blob([copy.buffer], { type: 'audio/wav' });
  const baseName = getBaseFileName(file.name);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName: `${baseName}.wav`,
        mimeType: 'audio/wav',
        blob,
        durationSeconds: audioBuffer.duration,
      },
    ],
    pageCount: 1,
  };
}
