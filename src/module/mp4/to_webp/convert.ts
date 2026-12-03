import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_MEDIA_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted, yieldToMain } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';
import {
  muxWebpFramesToAnimatedWebp,
  type WebpFrameInput,
} from '../shared/webpAnimMuxer';
import { isLikelyMp4File } from '../to_mp3/convert';

export type WebpOutputMode = 'animated' | 'poster';
export type WebpFps = 5 | 10 | 15;
export type WebpMaxWidth = 320 | 480 | 640;
export type WebpQualityPreset = 'standard' | 'high';

export interface Mp4ToWebpOptions {
  mode?: WebpOutputMode;
  fps?: WebpFps;
  maxWidth?: WebpMaxWidth;
  quality?: WebpQualityPreset;
}

const MAX_ANIMATED_FRAMES = 120;

function canvasToWebpBytes(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Canvas failed to encode WebP frame'));
          return;
        }
        if (blob.type && blob.type !== 'image/webp') {
          reject(new Error(`Browser produced ${blob.type} instead of WebP`));
          return;
        }
        const buf = await readBlobAsArrayBuffer(blob);
        resolve(new Uint8Array(buf));
      },
      'image/webp',
      quality,
    );
  });
}

function waitForVideoEvent(
  video: HTMLVideoElement,
  eventName: string,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ConverterError('CANCELLED', 'Conversion cancelled'));
      return;
    }

    const cleanup = () => {
      video.removeEventListener(eventName, onSuccess);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };
    const onSuccess = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(
        new ConverterError('CONVERSION_FAILED', 'Failed to decode MP4 video'),
      );
    };
    const onAbort = () => {
      cleanup();
      reject(new ConverterError('CANCELLED', 'Conversion cancelled'));
    };

    video.addEventListener(eventName, onSuccess, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function convertMp4ToWebp(
  file: File,
  options: Mp4ToWebpOptions = {},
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

  const mode: WebpOutputMode = options.mode ?? 'animated';
  const fps: WebpFps = options.fps ?? 10;
  const maxWidth: WebpMaxWidth = options.maxWidth ?? 480;
  const quality = options.quality === 'high' ? 0.88 : 0.74;

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 10 });

  const videoUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = videoUrl;

  try {
    await waitForVideoEvent(video, 'loadedmetadata', signal);
    throwIfAborted(signal);

    const srcWidth = video.videoWidth;
    const srcHeight = video.videoHeight;
    if (!srcWidth || !srcHeight) {
      throw new ConverterError(
        'CONVERSION_FAILED',
        'No video track found in MP4 file',
      );
    }

    const scale = Math.min(1, maxWidth / srcWidth);
    const targetWidth = Math.max(2, Math.round((srcWidth * scale) / 2) * 2);
    const targetHeight = Math.max(2, Math.round((srcHeight * scale) / 2) * 2);

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new ConverterError('CONVERSION_FAILED', 'Canvas 2D unavailable');
    }

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const baseName = getBaseFileName(file.name);

    if (mode === 'poster' || duration <= 0.15) {
      video.currentTime = Math.min(0.1, duration * 0.1);
      await waitForVideoEvent(video, 'seeked', signal);
      ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
      const frameBytes = await canvasToWebpBytes(canvas, quality);
      const copy = new Uint8Array(frameBytes.byteLength);
      copy.set(frameBytes);

      onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });
      return {
        artifacts: [
          {
            fileName: `${baseName}.webp`,
            mimeType: 'image/webp',
            blob: new Blob([copy.buffer], { type: 'image/webp' }),
            width: targetWidth,
            height: targetHeight,
          },
        ],
        pageCount: 1,
      };
    }

    const rawFrameCount = Math.max(2, Math.floor(duration * fps));
    const frameCount = Math.min(MAX_ANIMATED_FRAMES, rawFrameCount);
    const stepSeconds = duration / frameCount;
    const frameDurationMs = Math.max(20, Math.round(stepSeconds * 1000));
    const frames: WebpFrameInput[] = [];

    for (let i = 0; i < frameCount; i++) {
      throwIfAborted(signal);
      const timestamp = Math.min(Math.max(0, duration - 0.02), i * stepSeconds);
      video.currentTime = timestamp;
      await waitForVideoEvent(video, 'seeked', signal);
      throwIfAborted(signal);

      ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
      const webpBytes = await canvasToWebpBytes(canvas, quality);
      frames.push({ webpBytes, durationMs: frameDurationMs });

      onProgress?.({
        phase: 'processing',
        current: i + 1,
        total: frameCount,
        percent: Math.round(15 + ((i + 1) / frameCount) * 75),
      });
      await yieldToMain();
    }

    throwIfAborted(signal);
    onProgress?.({
      phase: 'finalizing',
      current: frameCount,
      total: frameCount,
      percent: 94,
    });

    const animatedBytes = muxWebpFramesToAnimatedWebp(
      frames,
      targetWidth,
      targetHeight,
      0,
    );
    const copy = new Uint8Array(animatedBytes.byteLength);
    copy.set(animatedBytes);

    onProgress?.({
      phase: 'finalizing',
      current: frameCount,
      total: frameCount,
      percent: 100,
    });

    return {
      artifacts: [
        {
          fileName: `${baseName}.webp`,
          mimeType: 'image/webp',
          blob: new Blob([copy.buffer], { type: 'image/webp' }),
          width: targetWidth,
          height: targetHeight,
        },
      ],
      pageCount: 1,
    };
  } catch (error) {
    if (error instanceof ConverterError) throw error;
    throw new ConverterError(
      'CONVERSION_FAILED',
      error instanceof Error ? error.message : 'Failed to convert MP4 to WebP',
    );
  } finally {
    video.src = '';
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(videoUrl);
    }
  }
}
