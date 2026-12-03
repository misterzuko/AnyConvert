import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { createYieldController } from '../../shared/yieldToMain';
import type { ProgressCallback } from '../../types';

export interface WebCodecsEncodeInput {
  coverSource: CanvasImageSource;
  channels: Float32Array[];
  sampleRate: number;
  durationSeconds: number;
  width: number;
  height: number;
  onProgress?: ProgressCallback;
  signal?: AbortSignal;
}

/**
 * Shared WebCodecs H.264 + AAC MP4 encoding loop usable both inside
 * `mp4Encode.worker.ts` and as a main-thread fallback.
 */
export async function encodeMediaWithWebCodecsCore({
  coverSource,
  channels,
  sampleRate,
  durationSeconds,
  width,
  height,
  onProgress,
  signal,
}: WebCodecsEncodeInput): Promise<Uint8Array | null> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof AudioEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof AudioData === 'undefined'
  ) {
    return null;
  }

  const numberOfChannels = Math.min(2, Math.max(1, channels.length));
  const videoConfig: VideoEncoderConfig = {
    codec: 'avc1.42001f',
    width,
    height,
    bitrate: 1_000_000,
    framerate: 1,
  };
  const audioConfig: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    numberOfChannels,
    sampleRate,
    bitrate: 128_000,
  };

  try {
    const [videoSupport, audioSupport] = await Promise.all([
      VideoEncoder.isConfigSupported(videoConfig),
      AudioEncoder.isConfigSupported(audioConfig),
    ]);
    if (!videoSupport.supported || !audioSupport.supported) {
      return null;
    }
  } catch {
    return null;
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height },
    audio: { codec: 'aac', numberOfChannels, sampleRate },
    fastStart: 'in-memory',
  });

  let encodeError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err;
    },
  });
  videoEncoder.configure(videoConfig);

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encodeError = err;
    },
  });
  audioEncoder.configure(audioConfig);

  const yieldIfNeeded = createYieldController(undefined, signal);

  try {
    const totalSeconds = Math.max(1, Math.ceil(durationSeconds));
    for (let sec = 0; sec < totalSeconds; sec++) {
      if (encodeError) break;
      const frame = new VideoFrame(coverSource, {
        timestamp: sec * 1_000_000,
        duration: 1_000_000,
      });
      videoEncoder.encode(frame, { keyFrame: sec % 5 === 0 });
      frame.close();

      if (sec % 10 === 0) {
        onProgress?.({
          phase: 'processing',
          current: 1,
          total: 1,
          percent: Math.round(25 + (sec / totalSeconds) * 35),
        });
      }
      await yieldIfNeeded();
    }

    const chunkFrames = 1024;
    const totalSamples = channels[0]?.length ?? 0;
    let audioChunkCounter = 0;

    for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
      if (encodeError) break;
      const framesCount = Math.min(chunkFrames, totalSamples - offset);
      const planar = new Float32Array(framesCount * numberOfChannels);
      for (let ch = 0; ch < numberOfChannels; ch++) {
        planar.set(
          channels[ch].subarray(offset, offset + framesCount),
          ch * framesCount,
        );
      }

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: framesCount,
        numberOfChannels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();

      audioChunkCounter++;
      if (audioChunkCounter % 64 === 0) {
        onProgress?.({
          phase: 'processing',
          current: 1,
          total: 1,
          percent: Math.round(60 + (offset / Math.max(1, totalSamples)) * 30),
        });
        await yieldIfNeeded();
      }
    }

    await videoEncoder.flush();
    await audioEncoder.flush();
  } finally {
    if (videoEncoder.state !== 'closed') videoEncoder.close();
    if (audioEncoder.state !== 'closed') audioEncoder.close();
  }

  if (encodeError) {
    return null;
  }

  muxer.finalize();
  return new Uint8Array(target.buffer);
}
