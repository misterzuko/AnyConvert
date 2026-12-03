import { describe, expect, it } from 'vitest';
import {
  ALL_SOURCE_FILE_TYPES,
  CONVERTERS,
  EXTENSION_ASSETS,
  MAX_VISIBLE_FILE_TYPES,
  SOURCE_FILE_TYPES,
  toggleVisibleCategory,
} from './converters';

describe('converters registry & Look More category checklist logic', () => {
  it('defines 4 default displayed file types and 14 total source extensions with optimized logo assets', () => {
    expect(SOURCE_FILE_TYPES).toEqual(['pdf', 'docx', 'jpg', 'png']);
    expect(ALL_SOURCE_FILE_TYPES).toEqual([
      'pdf',
      'docx',
      'jpg',
      'png',
      'webp',
      'md',
      'txt',
      'csv',
      'svg',
      'mp3',
      'mp4',
      'zip',
      'rar',
      'tar',
    ]);
    expect(MAX_VISIBLE_FILE_TYPES).toBe(4);

    for (const fmt of ALL_SOURCE_FILE_TYPES) {
      expect(EXTENSION_ASSETS[fmt].imageComingSoon).toBeUndefined();
      expect(EXTENSION_ASSETS[fmt].src).toMatch(/\.webp$/);
      expect(EXTENSION_ASSETS[fmt].avifSrc).toMatch(/\.avif$/);
      expect(CONVERTERS.some((c) => c.category === fmt)).toBe(true);
    }

    expect(EXTENSION_ASSETS.wav.imageComingSoon).toBeUndefined();
    expect(EXTENSION_ASSETS.wav.src).toMatch(/\.webp$/);
    expect(EXTENSION_ASSETS.wav.avifSrc).toMatch(/\.avif$/);
  });

  it('replaces the oldest extension (FIFO) when checking a new extension at max capacity', () => {
    const next = toggleVisibleCategory(['pdf', 'docx', 'jpg', 'png'], 'webp');
    expect(next).toEqual(['docx', 'jpg', 'png', 'webp']);

    const next2 = toggleVisibleCategory(next, 'txt');
    expect(next2).toEqual(['jpg', 'png', 'webp', 'txt']);
  });

  it('allows unchecking down to 1 and filling back up to 4', () => {
    const unchecked = toggleVisibleCategory(['pdf', 'docx', 'jpg', 'png'], 'docx');
    expect(unchecked).toEqual(['pdf', 'jpg', 'png']);

    const filled = toggleVisibleCategory(unchecked, 'svg');
    expect(filled).toEqual(['pdf', 'jpg', 'png', 'svg']);
  });

  it('prevents unchecking the last remaining extension', () => {
    expect(toggleVisibleCategory(['pdf'], 'pdf')).toEqual(['pdf']);
  });
});
