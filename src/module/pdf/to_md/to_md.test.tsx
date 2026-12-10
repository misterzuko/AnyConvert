import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { I18nProvider } from '../../../i18n/useI18n';
import * as pdfLoader from '../shared/pdfLoader';
import * as pdfTextExtractor from '../shared/pdfTextExtractor';
import {
  buildMarkdownFromExtracted,
  convertPdfToMd,
  pdfToMdModule,
  PdfToMdView,
} from './index';

describe('module/pdf/to_md', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes accurate module metadata', () => {
    expect(pdfToMdModule.id).toBe('pdf-to-md');
    expect(pdfToMdModule.modulePath).toBe('module/pdf/to_md');
    expect(pdfToMdModule.sourceFormat).toBe('pdf');
    expect(pdfToMdModule.targetFormat).toBe('md');
  });

  it('formats headings, inline styles, lists, and multi-page dividers into clean Markdown', () => {
    const markdown = buildMarkdownFromExtracted(
      {
        pageCount: 2,
        wordCount: 16,
        blockCount: 5,
        hasText: true,
        pages: [
          {
            pageNumber: 1,
            blocks: [
              {
                type: 'heading',
                level: 1,
                text: 'User Guide',
                spans: [{ text: 'User Guide', bold: true, italic: false }],
              },
              {
                type: 'paragraph',
                text: 'Fast and private conversion.',
                spans: [
                  { text: 'Fast and ', bold: false, italic: false },
                  { text: 'private', bold: true, italic: false },
                  { text: ' conversion.', bold: false, italic: false },
                ],
              },
              {
                type: 'list-item',
                ordered: false,
                marker: '•',
                text: 'Works offline',
                spans: [{ text: 'Works offline', bold: false, italic: false }],
              },
              {
                type: 'list-item',
                ordered: false,
                marker: '•',
                text: 'No account needed',
                spans: [{ text: 'No account needed', bold: false, italic: false }],
              },
            ],
          },
          {
            pageNumber: 2,
            blocks: [
              {
                type: 'heading',
                level: 2,
                text: 'FAQ',
                spans: [{ text: 'FAQ', bold: true, italic: false }],
              },
            ],
          },
        ],
      },
      { includePageDividers: true },
    );

    expect(markdown).toContain('<!-- Page 1 -->');
    expect(markdown).toContain('# User Guide');
    expect(markdown).toContain('Fast and **private** conversion.');
    expect(markdown).toContain('- Works offline\n- No account needed');
    expect(markdown).toContain('---');
    expect(markdown).toContain('<!-- Page 2 -->');
    expect(markdown).toContain('## FAQ');
  });

  it('converts a PDF file to a .md artifact with live preview in PdfToMdView', async () => {
    const destroyMock = vi.fn().mockResolvedValue(undefined);
    const fakeDoc = { numPages: 1 } as unknown as pdfLoader.LoadedPdfHandle['pdfDoc'];

    vi.spyOn(pdfLoader, 'loadPdfDocument').mockResolvedValue({
      pdfDoc: fakeDoc,
      destroy: destroyMock,
    });
    vi.spyOn(pdfTextExtractor, 'extractPdfDocument').mockResolvedValue({
      pageCount: 1,
      wordCount: 5,
      blockCount: 2,
      hasText: true,
      pages: [
        {
          pageNumber: 1,
          blocks: [
            {
              type: 'heading',
              level: 1,
              text: 'Release Notes',
              spans: [{ text: 'Release Notes', bold: true, italic: false }],
            },
            {
              type: 'paragraph',
              text: 'All systems operational.',
              spans: [
                { text: 'All systems operational.', bold: false, italic: false },
              ],
            },
          ],
        },
      ],
    });

    const file = new File(['%PDF-1.4\n'], 'release.pdf', {
      type: 'application/pdf',
    });

    const directResult = await convertPdfToMd(file);
    expect(directResult.artifacts[0].fileName).toBe('release.md');
    expect(directResult.previewText).toContain('# Release Notes');

    render(
      <I18nProvider initialLocale="en">
        <PdfToMdView />
      </I18nProvider>,
    );

    const fileInput = screen.getByTestId(
      'converter-file-input',
    ) as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.click(screen.getByTestId('convert-action-button'));

    await waitFor(() => {
      expect(screen.getByTestId('markdown-preview').textContent).toContain(
        '# Release Notes',
      );
    });
    expect(screen.getByTestId('copy-markdown-button')).toBeTruthy();
    expect(screen.getByTestId('download-result-button')).toBeTruthy();
  });

  it('renders extracted PDF tables as GitHub-Flavored Markdown tables', () => {
    const md = buildMarkdownFromExtracted({
      pageCount: 1,
      wordCount: 6,
      blockCount: 2,
      hasText: true,
      pages: [
        {
          pageNumber: 1,
          blocks: [
            {
              type: 'heading',
              level: 1,
              text: 'Report',
              spans: [{ text: 'Report', bold: true, italic: false }],
            },
            {
              type: 'table',
              text: 'Metric Value Revenue $500',
              rows: [
                {
                  isHeader: true,
                  cells: [
                    {
                      blocks: [
                        {
                          type: 'paragraph',
                          text: 'Metric',
                          spans: [{ text: 'Metric', bold: true, italic: false }],
                        },
                      ],
                    },
                    {
                      blocks: [
                        {
                          type: 'paragraph',
                          text: 'Value',
                          spans: [{ text: 'Value', bold: true, italic: false }],
                        },
                      ],
                    },
                  ],
                },
                {
                  cells: [
                    {
                      blocks: [
                        {
                          type: 'paragraph',
                          text: 'Revenue',
                          spans: [{ text: 'Revenue', bold: false, italic: false }],
                        },
                      ],
                    },
                    {
                      blocks: [
                        {
                          type: 'paragraph',
                          text: '$500',
                          spans: [{ text: '$500', bold: false, italic: false }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(md).toContain('# Report');
    expect(md).toContain('| **Metric** | **Value** |');
    expect(md).toContain('| --- | --- |');
    expect(md).toContain('| Revenue | $500 |');
  });
});
