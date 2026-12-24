import { decodeAudioFromArrayBuffer, type Mp3Bitrate } from '../../mp4/to_mp3/convert';
import { encodePcmToMp3Bytes } from '../../mp4/to_mp3/mp3EncodeCore';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { bytesToBlob } from '../../shared/bufferUtils';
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
import { encodePcmToFlacBytes } from './flacCodec';
import { encodePcmToWavBytes, parseWavPcm } from './wavCodec';

export type ExpandedAudioSource = 'm4a' | 'flac' | 'ogg' | 'mp4' | 'wav';
export type ExpandedAudioTarget = 'mp3' | 'wav' | 'flac';

export interface ExpandedAudioOptions {
  bitrate?: Mp3Bitrate;
}

export interface AudioFormatMeta {
  accept: string;
  extensionsHint: string;
  extensions: readonly string[];
  mimeTypes: readonly string[];
}

export const EXPANDED_AUDIO_META: Record<ExpandedAudioSource, AudioFormatMeta> = {
  m4a: {
    accept: '.m4a,audio/mp4,audio/x-m4a,audio/m4a',
    extensionsHint: '.m4a',
    extensions: ['.m4a'],
    mimeTypes: ['audio/mp4', 'audio/x-m4a', 'audio/m4a'],
  },
  flac: {
    accept: '.flac,audio/flac,audio/x-flac',
    extensionsHint: '.flac',
    extensions: ['.flac'],
    mimeTypes: ['audio/flac', 'audio/x-flac'],
  },
  ogg: {
    accept: '.ogg,.oga,.opus,audio/ogg,audio/opus',
    extensionsHint: '.ogg, .oga, .opus',
    extensions: ['.ogg', '.oga', '.opus'],
    mimeTypes: ['audio/ogg', 'audio/opus', 'application/ogg'],
  },
  mp4: {
    accept: '.mp4,.m4v,video/mp4',
    extensionsHint: '.mp4',
    extensions: ['.mp4', '.m4v'],
    mimeTypes: ['video/mp4'],
  },
  wav: {
    accept: '.wav,audio/wav,audio/wave,audio/x-wav',
    extensionsHint: '.wav',
    extensions: ['.wav'],
    mimeTypes: ['audio/wav', 'audio/wave', 'audio/x-wav'],
  },
};

export function isLikelyAudioSourceFile(file: File, source: ExpandedAudioSource): boolean {
  const lower = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  const meta = EXPANDED_AUDIO_META[source];
  return (
    meta.extensions.some((ext) => lower.endsWith(ext)) ||
    meta.mimeTypes.includes(mime)
  );
}

async function decodeToPcm(
  file: File,
  source: ExpandedAudioSource,
): Promise<{ channels: Float32Array[]; sampleRate: number; duration: number }> {
  const buffer = await readBlobAsArrayBuffer(file);
  if (source === 'wav') {
    const parsed = parseWavPcm(buffer);
    if (parsed) {
      return {
        channels: parsed.channels.slice(0, 2),
        sampleRate: parsed.sampleRate,
        duration: parsed.duration,
      };
    }
  }

  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await decodeAudioFromArrayBuffer(buffer);
  } catch (err) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      `Your browser could not decode this ${source.toUpperCase()} file: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  if (audioBuffer.length === 0 || audioBuffer.numberOfChannels === 0) {
    throw new ConverterError('EMPTY_FILE', `No audio samples found in ${source.toUpperCase()} file`);
  }

  const channelCount = Math.min(2, audioBuffer.numberOfChannels);
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < channelCount; ch++) {
    channels.push(new Float32Array(audioBuffer.getChannelData(ch)));
  }

  return {
    channels,
    sampleRate: audioBuffer.sampleRate,
    duration: audioBuffer.duration,
  };
}

export async function convertExpandedAudio(
  file: File,
  source: ExpandedAudioSource,
  target: ExpandedAudioTarget,
  options: ExpandedAudioOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelyAudioSourceFile(file, source)) {
    throw new ConverterError('INVALID_FILE_TYPE', `Expected ${source.toUpperCase()} file`);
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', `${source.toUpperCase()} file is empty`);
  }
  assertFileSizeLimit(file, MAX_MEDIA_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const pcm = await decodeToPcm(file, source);
  throwIfAborted(signal);
  assertMediaDurationLimit(pcm.duration);

  onProgress?.({ phase: 'processing', current: 0, total: 1, percent: 50 });

  let outBytes: Uint8Array;
  let mimeType: string;

  if (target === 'wav') {
    outBytes = encodePcmToWavBytes(pcm.channels, pcm.sampleRate, { bitDepth: 16 });
    mimeType = 'audio/wav';
  } else if (target === 'mp3') {
    const bitrate: Mp3Bitrate = options.bitrate ?? 192;
    outBytes = await encodePcmToMp3Bytes(pcm.channels, pcm.sampleRate, bitrate, (p) => {
      onProgress?.({
        phase: 'processing',
        current: p.current,
        total: p.total,
        percent: 50 + Math.round((p.percent / 100) * 40),
      });
    });
    mimeType = 'audio/mpeg';
  } else {
    outBytes = await encodePcmToFlacBytes(pcm.channels, pcm.sampleRate, 5);
    mimeType = 'audio/flac';
  }

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  const baseName = getBaseFileName(file.name);
  return {
    artifacts: [
      {
        fileName: `${baseName}.${target}`,
        mimeType,
        blob: bytesToBlob(outBytes, mimeType),
        durationSeconds: pcm.duration,
      },
    ],
    pageCount: 1,
  };
}
