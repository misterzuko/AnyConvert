import JSZip from 'jszip';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { I18nProvider } from '../../../i18n/useI18n';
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
      'Upload File',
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
});
