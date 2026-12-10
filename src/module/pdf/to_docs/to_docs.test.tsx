import JSZip from 'jszip';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { I18nProvider } from '../../../i18n/useI18n';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import * as pdfLoader from '../shared/pdfLoader';
import * as pdfTextExtractor from '../shared/pdfTextExtractor';
import { convertPdfToDocs, pdfToDocsModule, PdfToDocsView } from './index';

describe('module/pdf/to_docs', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes accurate module metadata', () => {
    expect(pdfToDocsModule.id).toBe('pdf-to-docs');
    expect(pdfToDocsModule.modulePath).toBe('module/pdf/to_docs');
    expect(pdfToDocsModule.sourceFormat).toBe('pdf');
    expect(pdfToDocsModule.targetFormat).toBe('docx');
  });

  it('generates a valid .docx OOXML archive containing extracted headings, lists, and paragraphs', async () => {
    const destroyMock = vi.fn().mockResolvedValue(undefined);
    const fakeDoc = { numPages: 2 } as unknown as pdfLoader.LoadedPdfHandle['pdfDoc'];

    vi.spyOn(pdfLoader, 'loadPdfDocument').mockResolvedValue({
      pdfDoc: fakeDoc,
      destroy: destroyMock,
    });

    vi.spyOn(pdfTextExtractor, 'extractPdfDocument').mockResolvedValue({
      pageCount: 2,
      wordCount: 14,
      blockCount: 4,
      hasText: true,
      pages: [
        {
          pageNumber: 1,
          blocks: [
            {
              type: 'heading',
              level: 1,
              text: 'Project Proposal',
              spans: [{ text: 'Project Proposal', bold: true, italic: false }],
            },
            {
              type: 'paragraph',
              text: 'AnyConvert processes files locally.',
              spans: [
                {
                  text: 'AnyConvert processes files locally.',
                  bold: false,
                  italic: false,
                },
              ],
            },
            {
              type: 'list-item',
              ordered: false,
              marker: '•',
              text: 'Zero server upload',
              spans: [{ text: 'Zero server upload', bold: false, italic: false }],
            },
          ],
        },
        {
          pageNumber: 2,
          blocks: [
            {
              type: 'paragraph',
              text: 'Second page summary.',
              spans: [
                { text: 'Second page summary.', bold: false, italic: true },
              ],
            },
          ],
        },
      ],
    });

    const file = new File(['%PDF-1.4\n'], 'proposal.pdf', {
      type: 'application/pdf',
    });

    const result = await convertPdfToDocs(file, { preservePageBreaks: true });

    expect(result.pageCount).toBe(2);
    expect(result.hasText).toBe(true);
    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0].fileName).toBe('proposal.docx');
    expect(result.artifacts[0].mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );

    // Inspect generated .docx zip archive to verify real OOXML content
    const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(result.artifacts[0].blob);
    });
    const zip = await JSZip.loadAsync(arrayBuffer);
    const documentXml = await zip.file('word/document.xml')?.async('string');
    expect(documentXml).toBeTruthy();
    expect(documentXml).toContain('Project Proposal');
    expect(documentXml).toContain('AnyConvert processes files locally.');
    expect(documentXml).toContain('Zero server upload');
    expect(documentXml).toContain('Second page summary.');
    expect(destroyMock).toHaveBeenCalledTimes(1);
  });

  it('renders Upload File button and page breaks option in PdfToDocsView', () => {
    render(
      <I18nProvider initialLocale="en">
        <PdfToDocsView />
      </I18nProvider>,
    );

    expect(screen.getByTestId('upload-file-button').textContent).toContain(
      'Select File',
    );

    const fileInput = screen.getByTestId(
      'converter-file-input',
    ) as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4\n'], 'doc.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    expect(screen.getByText('Preserve page breaks')).toBeTruthy();
  });

  it('builds native OOXML tables, headers/footers, hyperlinks, multilevel numbering, and embedded images', async () => {
    const destroyMock = vi.fn().mockResolvedValue(undefined);
    const fakeDoc = { numPages: 1 } as unknown as pdfLoader.LoadedPdfHandle['pdfDoc'];

    vi.spyOn(pdfLoader, 'loadPdfDocument').mockResolvedValue({
      pdfDoc: fakeDoc,
      destroy: destroyMock,
    });

    // Minimal valid 1x1 PNG bytes
    const tinyPng = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1,
      0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84,
      120, 156, 99, 248, 207, 192, 240, 31, 0, 5, 0, 1, 255, 137, 153, 61, 29,
      0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ]);

    vi.spyOn(pdfTextExtractor, 'extractPdfDocument').mockResolvedValue({
      pageCount: 1,
      wordCount: 12,
      blockCount: 4,
      hasText: true,
      headerBlocks: [
        {
          type: 'paragraph',
          text: 'Confidential Header',
          spans: [{ text: 'Confidential Header', bold: false, italic: false }],
        },
      ],
      footerBlocks: [
        {
          type: 'paragraph',
          text: 'Page 1',
          spans: [{ text: 'Page 1', bold: false, italic: false }],
          alignment: 'center',
        },
      ],
      pages: [
        {
          pageNumber: 1,
          widthPt: 595.28,
          heightPt: 841.89,
          blocks: [
            {
              type: 'paragraph',
              text: 'Visit docs',
              spans: [
                {
                  text: 'Visit docs',
                  bold: true,
                  italic: false,
                  underline: true,
                  color: '1D4ED8',
                  linkUrl: 'https://anyconvert.my.id',
                },
              ],
            },
            {
              type: 'list-item',
              ordered: true,
              marker: '1.',
              level: 1,
              text: 'Ordered sub-item',
              spans: [{ text: 'Ordered sub-item', bold: false, italic: false }],
            },
            {
              type: 'table',
              text: 'Quarterly Total 100',
              columnWidths: [0.6, 0.4],
              rows: [
                {
                  isHeader: true,
                  cells: [
                    {
                      colSpan: 2,
                      backgroundColor: 'E2E8F0',
                      blocks: [
                        {
                          type: 'paragraph',
                          text: 'Quarterly',
                          spans: [{ text: 'Quarterly', bold: true, italic: false }],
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
                          text: 'Total',
                          spans: [{ text: 'Total', bold: false, italic: false }],
                        },
                      ],
                    },
                    {
                      blocks: [
                        {
                          type: 'paragraph',
                          text: '100',
                          spans: [{ text: '100', bold: false, italic: false }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              type: 'image',
              text: '',
              pngBytes: tinyPng,
              widthPt: 72,
              heightPt: 72,
            },
          ],
        },
      ],
    });

    const file = new File(['%PDF-1.4\n'], 'rich.pdf', { type: 'application/pdf' });
    const result = await convertPdfToDocs(file);

    const ab = await readBlobAsArrayBuffer(result.artifacts[0].blob);
    const zip = await JSZip.loadAsync(ab);
    const documentXml = await zip.file('word/document.xml')?.async('string');
    const relsXml = await zip.file('word/_rels/document.xml.rels')?.async('string');
    const numberingXml = await zip.file('word/numbering.xml')?.async('string');
    const mediaFiles = Object.keys(zip.files).filter((p) => p.startsWith('word/media/'));
    const headerFiles = Object.keys(zip.files).filter((p) =>
      /^word\/header\d+\.xml$/.test(p),
    );
    const footerFiles = Object.keys(zip.files).filter((p) =>
      /^word\/footer\d+\.xml$/.test(p),
    );

    expect(documentXml).toContain('<w:tbl>');
    expect(documentXml).toContain('<w:gridSpan w:val="2"/>');
    expect(documentXml).toContain('E2E8F0');
    expect(documentXml).toContain('Quarterly');
    expect(documentXml).toContain('Ordered sub-item');
    expect(relsXml).toContain('https://anyconvert.my.id');
    expect(numberingXml).toContain('<w:numFmt w:val="decimal"/>');
    expect(numberingXml).toContain('<w:numFmt w:val="lowerLetter"/>');
    expect(documentXml).toContain('<w:ilvl w:val="1"/>');
    expect(mediaFiles.length).toBeGreaterThanOrEqual(1);
    expect(headerFiles.length).toBeGreaterThanOrEqual(1);
    expect(footerFiles.length).toBeGreaterThanOrEqual(1);
  });
});
