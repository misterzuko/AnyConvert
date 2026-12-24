import { describe, expect, it } from 'vitest';
import { readBlobAsText } from '../shared/fileReaderUtils';
import {
  convertEpubToMd,
  convertEpubToTxt,
  convertMdToEpub,
  convertTxtToEpub,
} from './shared/epubCodec';

describe('epub converters', () => {
  it('converts Markdown to EPUB and extracts back to MD and TXT', async () => {
    const mdFile = new File(
      ['# Sample Book\n\nHello world paragraph.\n\n- Item one\n- Item two'],
      'sample.md',
      { type: 'text/markdown' },
    );

    const epubResult = await convertMdToEpub(mdFile);
    expect(epubResult.artifacts[0].fileName).toBe('sample.epub');
    expect(epubResult.artifacts[0].blob.size).toBeGreaterThan(0);

    const epubFile = new File([epubResult.artifacts[0].blob], 'sample.epub', {
      type: 'application/epub+zip',
    });

    const txtResult = await convertEpubToTxt(epubFile);
    expect(txtResult.artifacts[0].fileName).toBe('sample.txt');
    const txt = await readBlobAsText(txtResult.artifacts[0].blob);
    expect(txt).toContain('Sample Book');
    expect(txt).toContain('Hello world paragraph.');

    const mdBack = await convertEpubToMd(epubFile);
    expect(mdBack.artifacts[0].fileName).toBe('sample.md');
    const md = await readBlobAsText(mdBack.artifacts[0].blob);
    expect(md).toContain('# Sample Book');
    expect(md).toContain('- Item one');
  });

  it('converts TXT to EPUB', async () => {
    const txtFile = new File(['First paragraph.\n\nSecond paragraph.'], 'note.txt', {
      type: 'text/plain',
    });
    const res = await convertTxtToEpub(txtFile);
    expect(res.artifacts[0].fileName).toBe('note.epub');
    expect(res.artifacts[0].blob.size).toBeGreaterThan(0);
  });

  it('rejects invalid EPUB archives cleanly', async () => {
    const bad = new File(['not a zip archive'], 'broken.epub', {
      type: 'application/epub+zip',
    });
    await expect(convertEpubToTxt(bad)).rejects.toMatchObject({
      code: 'CONVERSION_FAILED',
    });
  });
});
