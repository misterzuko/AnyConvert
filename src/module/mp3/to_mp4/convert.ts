import { decodeAudioFromArrayBuffer } from '../../mp4/to_mp3/convert';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { bytesToBlob, toOwnedArrayBuffer } from '../../shared/bufferUtils';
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
import type {
  Mp4EncodeWorkerRequest,
  Mp4EncodeWorkerResult,
} from './mp4Encode.worker';
import { encodeMediaWithWebCodecsCore } from './mp4EncodeCore';
import { muxMp3IntoIsoBmff } from './mp4FallbackMuxer';

export type VideoResolutionPreset = '480p' | '720p';

export interface Mp3ToMp4Options {
  /** Video resolution preset when encoding a visual track (default '720p'). */
  resolution?: VideoResolutionPreset;
}

const RESOLUTIONS: Record<
  VideoResolutionPreset,
  { width: number; height: number }
> = {
  '480p': { width: 854, height: 480 },
  '720p': { width: 1280, height: 720 },
};

export function isLikelyMp3File(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.mp3') ||
    file.type.toLowerCase() === 'audio/mpeg' ||
    file.type.toLowerCase() === 'audio/mp3'
  );
}

function drawCoverCard(
  canvas: HTMLCanvasElement,
  title: string,
  durationSeconds: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#0f172a');
  gradient.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // Decorative waveform bars
  const barCount = 32;
  const barAreaWidth = width * 0.6;
  const startX = (width - barAreaWidth) / 2;
  const barGap = barAreaWidth / barCount;
  const centerY = height * 0.45;

  ctx.fillStyle = 'rgba(96, 165, 250, 0.75)';
  for (let i = 0; i < barCount; i++) {
    const wave = Math.abs(Math.sin(i * 0.45 + 0.8)) * 0.75 + 0.25;
    const barH = Math.round(height * 0.22 * wave);
    const x = startX + i * barGap;
    ctx.fillRect(x, centerY - barH / 2, Math.max(4, barGap * 0.55), barH);
  }

  // Track title
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(height * 0.055)}px sans-serif`;
  const displayTitle = title.length > 42 ? `${title.slice(0, 39)}...` : title;
  ctx.fillText(displayTitle, width / 2, height * 0.7);

  // Duration subtitle
  const mins = Math.floor(durationSeconds / 60);
  const secs = Math.round(durationSeconds % 60);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
  ctx.font = `500 ${Math.round(height * 0.032)}px sans-serif`;
  ctx.fillText(
    `${mins}:${String(secs).padStart(2, '0')} · AnyConvert`,
    width / 2,
    height * 0.78,
  );
}

function createMp4EncodeWorker(): Worker {
  return new Worker(new URL('./mp4Encode.worker.ts', import.meta.url), {
    type: 'module',
  });
}

async function tryEncodeWithWebCodecs(
  mp3Buffer: ArrayBuffer,
  title: string,
  resolution: VideoResolutionPreset,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<{
  mp4Bytes: Uint8Array;
  durationSeconds: number;
  width: number;
  height: number;
} | null> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof AudioData === 'undefined'
  ) {
    return null;
  }

  const { width, height } = RESOLUTIONS[resolution];
  let videoSupport: VideoEncoderSupport;
  try {
    videoSupport = await VideoEncoder.isConfigSupported({
      codec: 'avc1.42001f',
      width,
      height,
      bitrate: 1_000_000,
      framerate: 1,
    });
  } catch {
    return null;
  }
  if (!videoSupport.supported) return null;

  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await decodeAudioFromArrayBuffer(mp3Buffer);
  } catch {
    return null;
  }
  // Ignore decode result if user cancelled during decodeAudioData
  throwIfAborted(signal);
  assertMediaDurationLimit(audioBuffer.duration);

  const numberOfChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  let audioSupport: AudioEncoderSupport;
  try {
    audioSupport = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      numberOfChannels,
      sampleRate: audioBuffer.sampleRate,
      bitrate: 128_000,
    });
  } catch {
    return null;
  }
  if (!audioSupport.supported) return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  drawCoverCard(canvas, title, audioBuffer.duration);

  // Copy PCM channels into owned buffers before potential Worker transfer
  const channelBuffers: ArrayBuffer[] = [];
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const copied = new Float32Array(audioBuffer.getChannelData(ch));
    channelBuffers.push(copied.buffer);
  }

  try {
    if (
      typeof Worker !== 'undefined' &&
      typeof createImageBitmap === 'function'
    ) {
      const coverBitmap = await createImageBitmap(canvas);
      canvas.width = 0;
      canvas.height = 0;
      throwIfAborted(signal);

      const workerResult = await runWorkerTask<
        Mp4EncodeWorkerRequest,
        Mp4EncodeWorkerResult
      >({
        createWorker: createMp4EncodeWorker,
        payload: {
          kind: 'webcodecs',
          coverBitmap,
          channels: channelBuffers,
          sampleRate: audioBuffer.sampleRate,
          durationSeconds: audioBuffer.duration,
          width,
          height,
        },
        transfer: [coverBitmap, ...channelBuffers],
        onProgress,
        signal,
        fallback: async () => ({
          buffer: new ArrayBuffer(0),
          durationSeconds: audioBuffer.duration,
          usedFallback: true,
        }),
      });

      if (!workerResult.usedFallback && workerResult.buffer.byteLength > 0) {
        return {
          mp4Bytes: new Uint8Array(workerResult.buffer),
          durationSeconds: workerResult.durationSeconds,
          width,
          height,
        };
      }
    }

    // Main-thread fallback if Worker or Worker WebCodecs is unavailable.
    // Re-read channels from audioBuffer because `channelBuffers` may have been
    // detached when transferred to the Worker above.
    const fallbackChannels: Float32Array[] = [];
    for (let ch = 0; ch < numberOfChannels; ch++) {
      fallbackChannels.push(audioBuffer.getChannelData(ch));
    }

    const fallbackCanvas = document.createElement('canvas');
    fallbackCanvas.width = width;
    fallbackCanvas.height = height;
    drawCoverCard(fallbackCanvas, title, audioBuffer.duration);
    try {
      const mp4Bytes = await encodeMediaWithWebCodecsCore({
        coverSource: fallbackCanvas,
        channels: fallbackChannels,
        sampleRate: audioBuffer.sampleRate,
        durationSeconds: audioBuffer.duration,
        width,
        height,
        onProgress,
        signal,
      });
      if (!mp4Bytes) return null;
      return {
        mp4Bytes,
        durationSeconds: audioBuffer.duration,
        width,
        height,
      };
    } finally {
      fallbackCanvas.width = 0;
      fallbackCanvas.height = 0;
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function convertMp3ToMp4(
  file: File,
  options: Mp3ToMp4Options = {},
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

  const resolution = options.resolution ?? '720p';
  const baseName = getBaseFileName(file.name);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 30 });

  let mp4Bytes: Uint8Array;
  let durationSeconds: number;
  let width: number | undefined;
  let height: number | undefined;

  const webCodecsResult = await tryEncodeWithWebCodecs(
    buffer,
    baseName,
    resolution,
    onProgress,
    signal,
  );

  if (webCodecsResult) {
    mp4Bytes = webCodecsResult.mp4Bytes;
    durationSeconds = webCodecsResult.durationSeconds;
    width = webCodecsResult.width;
    height = webCodecsResult.height;
  } else {
    throwIfAborted(signal);
    const fallbackResult = await runWorkerTask<
      Mp4EncodeWorkerRequest,
      Mp4EncodeWorkerResult
    >({
      createWorker: createMp4EncodeWorker,
      payload: { kind: 'fallback-mux', mp3Buffer: buffer },
      transfer: [buffer],
      onProgress,
      signal,
      fallback: async (sig) => {
        throwIfAborted(sig);
        const res = muxMp3IntoIsoBmff(new Uint8Array(buffer));
        assertMediaDurationLimit(res.durationSeconds);
        return {
          buffer: toOwnedArrayBuffer(res.mp4Bytes),
          durationSeconds: res.durationSeconds,
        };
      },
    });
    assertMediaDurationLimit(fallbackResult.durationSeconds);
    mp4Bytes = new Uint8Array(fallbackResult.buffer);
    durationSeconds = fallbackResult.durationSeconds;
  }

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 95 });

  const blob = bytesToBlob(mp4Bytes, 'video/mp4');
  const fileName = `${baseName}.mp4`;

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName,
        mimeType: 'video/mp4',
        blob,
        width,
        height,
        durationSeconds,
      },
    ],
    pageCount: 1,
  };
}
