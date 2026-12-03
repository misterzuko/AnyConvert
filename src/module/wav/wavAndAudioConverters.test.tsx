import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { I18nProvider } from '../../i18n/useI18n';
import { encodePcmToWavBytes, parseWavPcm } from '../audio/shared/wavCodec';
import { convertMp3ToWav, Mp3ToWavView } from '../mp3/to_wav';
import { readBlobAsArrayBuffer } from '../shared/fileReaderUtils';
import { convertWavToMp3, WavToMp3View } from './to_mp3';

function makeSineChannels(
  sampleRate = 44100,
  durationSeconds = 0.25,
): Float32Array[] {
  const length = Math.floor(sampleRate * durationSeconds);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const val = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5;
    left[i] = val;
    right[i] = val * 0.8;
  }
  return [left, right];
}

describe('Audio converters (WAV <-> MP3)', () => {
  const originalAudioCtx = globalThis.AudioContext;
  const originalCreateObjectUrl = URL.createObjectURL;
  const originalRevokeObjectUrl = URL.revokeObjectURL;

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:mock-audio');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    globalThis.AudioContext = originalAudioCtx;
    URL.createObjectURL = originalCreateObjectUrl;
    URL.revokeObjectURL = originalRevokeObjectUrl;
    vi.restoreAllMocks();
  });

  it('round-trips PCM -> WAV -> parsed PCM for 16-bit and 32-bit float', () => {
    const channels = makeSineChannels(22050, 0.1);

    const wav16 = encodePcmToWavBytes(channels, 22050, {
      mono: false,
      bitDepth: 16,
    });
    const decoded16 = parseWavPcm(wav16.buffer as ArrayBuffer);
    expect(decoded16).not.toBeNull();
    expect(decoded16!.sampleRate).toBe(22050);
    expect(decoded16!.channels).toHaveLength(2);
    expect(decoded16!.channels[0].length).toBe(channels[0].length);

    const wav32Mono = encodePcmToWavBytes(channels, 22050, {
      mono: true,
      bitDepth: 32,
    });
    const decoded32 = parseWavPcm(wav32Mono.buffer as ArrayBuffer);
    expect(decoded32).not.toBeNull();
    expect(decoded32!.channels).toHaveLength(1);
    expect(decoded32!.channels[0][10]).toBeCloseTo(
      (channels[0][10] + channels[1][10]) * 0.5,
      5,
    );
  });

  it('converts a real WAV file to MP3 using pure-JS WAV decoding and lamejs encoding', async () => {
    const channels = makeSineChannels(44100, 0.25);
    const wavBytes = encodePcmToWavBytes(channels, 44100, { bitDepth: 16 });
    const wavCopy = new Uint8Array(wavBytes.byteLength);
    wavCopy.set(wavBytes);
    const wavFile = new File([wavCopy.buffer], 'tone.wav', {
      type: 'audio/wav',
    });

    const result = await convertWavToMp3(wavFile, { bitrate: 192 });
    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0].fileName).toBe('tone.mp3');
    expect(result.artifacts[0].mimeType).toBe('audio/mpeg');
    expect(result.artifacts[0].blob.size).toBeGreaterThan(500);
    expect(result.artifacts[0].durationSeconds).toBeCloseTo(0.25, 2);
  });

  it('converts MP3 to WAV using Web Audio API decode and RIFF WAV encoder', async () => {
    const channels = makeSineChannels(44100, 0.2);
    class MockAudioContext {
      decodeAudioData = vi.fn().mockResolvedValue({
        length: channels[0].length,
        numberOfChannels: 2,
        sampleRate: 44100,
        duration: 0.2,
        getChannelData: (ch: number) => channels[ch],
      });
      close = vi.fn().mockResolvedValue(undefined);
    }
    globalThis.AudioContext =
      MockAudioContext as unknown as typeof AudioContext;

    const mp3File = new File([new Uint8Array([0xff, 0xfb, 0x90, 0x00])], 'song.mp3', {
      type: 'audio/mpeg',
    });

    const result = await convertMp3ToWav(mp3File, {
      channelMode: 'mono',
      bitDepth: 16,
    });

    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0].fileName).toBe('song.wav');
    expect(result.artifacts[0].mimeType).toBe('audio/wav');

    const decoded = parseWavPcm(
      await readBlobAsArrayBuffer(result.artifacts[0].blob),
    );
    expect(decoded).not.toBeNull();
    expect(decoded!.channels).toHaveLength(1);
    expect(decoded!.sampleRate).toBe(44100);
  });

  it('completes conversions in WavToMp3View and Mp3ToWavView', async () => {
    const channels = makeSineChannels(44100, 0.15);
    const wavBytes = encodePcmToWavBytes(channels, 44100);
    const wavCopy = new Uint8Array(wavBytes.byteLength);
    wavCopy.set(wavBytes);
    const wavFile = new File([wavCopy.buffer], 'sample.wav', {
      type: 'audio/wav',
    });

    const v1 = render(
      <I18nProvider initialLocale="en">
        <WavToMp3View />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [wavFile] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('sample.mp3')).toBeTruthy();
    v1.unmount();

    class MockAudioContext {
      decodeAudioData = vi.fn().mockResolvedValue({
        length: channels[0].length,
        numberOfChannels: 2,
        sampleRate: 44100,
        duration: 0.15,
        getChannelData: (ch: number) => channels[ch],
      });
      close = vi.fn().mockResolvedValue(undefined);
    }
    globalThis.AudioContext =
      MockAudioContext as unknown as typeof AudioContext;

    const mp3File = new File([new Uint8Array([0xff, 0xfb, 0x90, 0x00])], 'track.mp3', {
      type: 'audio/mpeg',
    });

    const v2 = render(
      <I18nProvider initialLocale="id">
        <Mp3ToWavView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [mp3File] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('track.wav')).toBeTruthy();
    v2.unmount();
  });
});
