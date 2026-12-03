import { afterEach, describe, expect, it, vi } from 'vitest';
import { convertMp3ToMp4 } from '../mp3/to_mp4/convert';
import { parseMp3Frames } from '../mp3/to_mp4/mp4FallbackMuxer';
import { readBlobAsArrayBuffer } from '../shared/fileReaderUtils';
import { convertMp4ToMp3, encodePcmToMp3 } from './to_mp3/convert';

describe('Media converters (MP4 to MP3 & MP3 to MP4)', () => {
  const originalAudioContext = globalThis.AudioContext;

  afterEach(() => {
    globalThis.AudioContext = originalAudioContext;
    vi.restoreAllMocks();
  });

  it('encodes PCM audio into valid MP3 frames and converts MP4 to MP3', async () => {
    const sampleRate = 44100;
    const durationSamples = 4410; // 0.1s sine wave
    const pcm = new Float32Array(durationSamples);
    for (let i = 0; i < durationSamples; i++) {
      pcm[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5;
    }

    const rawMp3 = await encodePcmToMp3([pcm], sampleRate, 128);
    expect(rawMp3.byteLength).toBeGreaterThan(200);
    const frames = parseMp3Frames(rawMp3);
    expect(frames.length).toBeGreaterThan(0);

    // Mock AudioContext.decodeAudioData for MP4 -> MP3 test in jsdom
    class MockAudioContext {
      decodeAudioData = vi.fn().mockResolvedValue({
        numberOfChannels: 1,
        sampleRate,
        length: durationSamples,
        duration: durationSamples / sampleRate,
        getChannelData: () => pcm,
      });
      close = vi.fn().mockResolvedValue(undefined);
    }
    globalThis.AudioContext = MockAudioContext as unknown as typeof AudioContext;

    const mp4File = new File([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], 'clip.mp4', {
      type: 'video/mp4',
    });

    const result = await convertMp4ToMp3(mp4File, { bitrate: 192 });
    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0].fileName).toBe('clip.mp3');
    expect(result.artifacts[0].mimeType).toBe('audio/mpeg');
    expect(result.artifacts[0].blob.size).toBeGreaterThan(200);
    expect(result.artifacts[0].durationSeconds).toBeCloseTo(0.1, 2);
  });

  it('converts a real MP3 file into a valid ISO-BMFF MP4 container', async () => {
    const sampleRate = 44100;
    const pcm = new Float32Array(4410);
    for (let i = 0; i < pcm.length; i++) {
      pcm[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.4;
    }
    const mp3Bytes = await encodePcmToMp3([pcm], sampleRate, 128);
    const mp3Copy = new Uint8Array(mp3Bytes.byteLength);
    mp3Copy.set(mp3Bytes);
    const mp3File = new File([mp3Copy.buffer], 'song.mp3', {
      type: 'audio/mpeg',
    });

    const result = await convertMp3ToMp4(mp3File, { resolution: '720p' });
    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0].fileName).toBe('song.mp4');
    expect(result.artifacts[0].mimeType).toBe('video/mp4');
    expect(result.artifacts[0].durationSeconds).toBeGreaterThan(0);

    const mp4Bytes = new Uint8Array(
      await readBlobAsArrayBuffer(result.artifacts[0].blob),
    );
    const asciiStr = new TextDecoder('latin1').decode(mp4Bytes);
    expect(asciiStr).toContain('ftyp');
    expect(asciiStr).toContain('moov');
    expect(asciiStr).toContain('mdat');
    expect(asciiStr).toContain('mp4a');
  });

  it('ignores decodeAudioData result if cancelled mid-decode and rejects over-duration audio', async () => {
    const controller = new AbortController();
    class SlowAudioContext {
      decodeAudioData = vi.fn().mockImplementation(async () => {
        controller.abort();
        return {
          numberOfChannels: 1,
          sampleRate: 44100,
          length: 4410,
          duration: 0.1,
          getChannelData: () => new Float32Array(4410),
        };
      });
      close = vi.fn().mockResolvedValue(undefined);
    }
    globalThis.AudioContext =
      SlowAudioContext as unknown as typeof AudioContext;

    const mp4File = new File(
      [new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])],
      'clip.mp4',
      { type: 'video/mp4' },
    );

    await expect(
      convertMp4ToMp3(mp4File, { bitrate: 192 }, undefined, controller.signal),
    ).rejects.toMatchObject({ code: 'CANCELLED' });

    class LongAudioContext {
      decodeAudioData = vi.fn().mockResolvedValue({
        numberOfChannels: 1,
        sampleRate: 44100,
        length: 4410,
        duration: 60 * 45, // 45 min > 30 min limit
        getChannelData: () => new Float32Array(4410),
      });
      close = vi.fn().mockResolvedValue(undefined);
    }
    globalThis.AudioContext =
      LongAudioContext as unknown as typeof AudioContext;

    await expect(convertMp4ToMp3(mp4File)).rejects.toMatchObject({
      code: 'DURATION_TOO_LONG',
    });
  });
});
