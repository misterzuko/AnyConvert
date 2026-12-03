import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { I18nProvider } from '../../i18n/useI18n';
import { convertMdToTxt, markdownToPlainText } from './to_txt/convert';
import { MdToTxtView } from './to_txt/MdToTxtView';
import { convertTxtToMd, plainTextToMarkdown } from '../txt/to_md/convert';
import { TxtToMdView } from '../txt/to_md/TxtToMdView';

describe('MD <-> TXT converters', () => {
  it('strips Markdown syntax cleanly to plain text with optional link URL preservation', () => {
    const sample = [
      '# Welcome Guide',
      '',
      'Read **bold**, *italic*, and `inline code` at [AnyConvert](https://example.com).',
      '',
      '- Item one',
      '- Item two',
    ].join('\n');

    const withoutLinks = markdownToPlainText(sample, { keepLinks: false });
    expect(withoutLinks).toContain('Welcome Guide');
    expect(withoutLinks).toContain('Read bold, italic, and inline code at AnyConvert.');
    expect(withoutLinks).not.toContain('https://example.com');
    expect(withoutLinks).toContain('• Item one');

    const withLinks = markdownToPlainText(sample, { keepLinks: true });
    expect(withLinks).toContain('AnyConvert (https://example.com)');
  });

  it('converts an uploaded .md file to .txt via convertMdToTxt and MdToTxtView', async () => {
    const file = new File(['# Hello\n\n**World**'], 'readme.md', {
      type: 'text/markdown',
    });
    const res = await convertMdToTxt(file);
    expect(res.artifacts[0].fileName).toBe('readme.txt');
    expect(res.previewText).toBe('Hello\n\nWorld');

    render(
      <I18nProvider>
        <MdToTxtView />
      </I18nProvider>,
    );
    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('readme.txt')).toBeTruthy();
  });

  it('formats plain text into structured Markdown with headings, lists, and autolinks', () => {
    const raw = [
      'Release Notes',
      '',
      'HIGHLIGHTS',
      '',
      '• Fast local processing',
      '• Visit https://example.com/docs for details',
    ].join('\n');

    const md = plainTextToMarkdown(raw);
    expect(md).toContain('# Release Notes');
    expect(md).toContain('## HIGHLIGHTS');
    expect(md).toContain('- Fast local processing');
    expect(md).toContain('<https://example.com/docs>');
  });

  it('converts an uploaded .txt file to .md via convertTxtToMd and TxtToMdView', async () => {
    const file = new File(['My Title\n\n• First item'], 'notes.txt', {
      type: 'text/plain',
    });
    const res = await convertTxtToMd(file);
    expect(res.artifacts[0].fileName).toBe('notes.md');
    expect(res.previewText).toContain('# My Title');
    expect(res.previewText).toContain('- First item');

    render(
      <I18nProvider>
        <TxtToMdView />
      </I18nProvider>,
    );
    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('notes.md')).toBeTruthy();
  });
});
