import { describe, expect, it } from 'vitest';
import { convertExpandedAudio, isLikelyAudioSourceFile } from './shared/audioConverter';

describe('expanded audio converters', () => {
  it('validates M4A, FLAC, OGG, MP4, and WAV files', () => {
    expect(isLikelyAudioSourceFile(new File(['a'], 'song.m4a'), 'm4a')).toBe(true);
    expect(isLikelyAudioSourceFile(new File(['a'], 'song.flac'), 'flac')).toBe(true);
    expect(isLikelyAudioSourceFile(new File(['a'], 'song.ogg'), 'ogg')).toBe(true);
    expect(isLikelyAudioSourceFile(new File(['a'], 'song.opus'), 'ogg')).toBe(true);
    expect(isLikelyAudioSourceFile(new File(['a'], 'clip.mp4'), 'mp4')).toBe(true);
    expect(isLikelyAudioSourceFile(new File(['a'], 'tone.wav'), 'wav')).toBe(true);
    expect(isLikelyAudioSourceFile(new File(['a'], 'doc.pdf'), 'm4a')).toBe(false);
  });

  it('rejects mismatched or empty audio files cleanly', async () => {
    await expect(
      convertExpandedAudio(new File(['a'], 'song.txt'), 'm4a', 'mp3'),
    ).rejects.toMatchObject({ code: 'INVALID_FILE_TYPE' });

    await expect(
      convertExpandedAudio(new File([], 'empty.flac'), 'flac', 'wav'),
    ).rejects.toMatchObject({ code: 'EMPTY_FILE' });
  });
});
