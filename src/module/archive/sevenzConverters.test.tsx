import { describe, expect, it } from 'vitest';
import { convert7zArchive, isLikely7zFile } from './shared/sevenzExtractor';

describe('7z archive converters', () => {
  it('detects 7z files by extension and MIME type', () => {
    expect(isLikely7zFile(new File(['x'], 'bundle.7z'))).toBe(true);
    expect(
      isLikely7zFile(new File(['x'], 'bundle', { type: 'application/x-7z-compressed' })),
    ).toBe(true);
    expect(isLikely7zFile(new File(['x'], 'bundle.zip'))).toBe(false);
  });

  it('rejects invalid file type and empty 7z files cleanly', async () => {
    await expect(
      convert7zArchive(new File(['data'], 'wrong.zip'), 'zip'),
    ).rejects.toMatchObject({ code: 'INVALID_FILE_TYPE' });

    await expect(
      convert7zArchive(new File([], 'empty.7z'), 'tar'),
    ).rejects.toMatchObject({ code: 'EMPTY_FILE' });
  });
});
