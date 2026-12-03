import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from 'docx';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { I18nProvider } from '../../i18n/useI18n';
import { readBlobAsArrayBuffer } from '../shared/fileReaderUtils';
import { convertDocxToMd } from './to_md/convert';
import { DocxToMdView } from './to_md/DocxToMdView';
import { convertDocxToPdf } from './to_pdf/convert';
import { DocxToPdfView } from './to_pdf/DocxToPdfView';
import { paginateSectionCanvas } from './to_pdf/visualRenderer';

async function buildSampleDocxFile(name = 'sample.docx'): Promise<File> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            text: 'Project Overview',
            heading: HeadingLevel.HEADING_1,
          }),
          new Paragraph({
            children: [
              new TextRun('Hello '),
              new TextRun({ text: 'AnyConvert', bold: true }),
              new TextRun(' '),
              new TextRun({ text: 'world', italics: true }),
              new TextRun('.'),
            ],
          }),
          new Paragraph({
            text: 'First bullet item',
            bullet: { level: 0 },
          }),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Name')] }),
                  new TableCell({ children: [new Paragraph('Format')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Report')] }),
                  new TableCell({ children: [new Paragraph('PDF')] }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  const bytes = new Uint8Array(buffer);
  return new File([bytes], name, {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

describe('DOCX converters (DOCX to MD & DOCX to PDF)', () => {
  it('converts a real DOCX archive to Markdown preserving headings, styles, lists, and tables', async () => {
    const file = await buildSampleDocxFile('quarterly.docx');
    const result = await convertDocxToMd(file);

    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0].fileName).toBe('quarterly.md');
    expect(result.artifacts[0].mimeType).toContain('text/markdown');
    expect(result.previewText).toContain('# Project Overview');
    expect(result.previewText).toContain('**AnyConvert**');
    expect(result.previewText).toContain('*world*');
    expect(result.previewText).toContain('- First bullet item');
    expect(result.previewText).toContain('| Name | Format |');
    expect(result.previewText).toContain('| Report | PDF |');
  });

  it('converts a real DOCX archive to a valid multi-element PDF via pdf-lib', async () => {
    const file = await buildSampleDocxFile('proposal.docx');
    const result = await convertDocxToPdf(file, { pageSize: 'a4' });

    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0].fileName).toBe('proposal.pdf');
    expect(result.artifacts[0].mimeType).toBe('application/pdf');
    expect(result.pageCount).toBeGreaterThanOrEqual(1);

    const pdfBytes = new Uint8Array(
      await readBlobAsArrayBuffer(result.artifacts[0].blob),
    );
    const header = new TextDecoder().decode(pdfBytes.subarray(0, 5));
    expect(header).toBe('%PDF-');

    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBe(result.pageCount);
  });

  it('rejects invalid file extensions with INVALID_FILE_TYPE', async () => {
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await expect(convertDocxToMd(badFile)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });
    await expect(convertDocxToPdf(badFile)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });
  });

  it('renders DocxToMdView and converts an uploaded DOCX file', async () => {
    const file = await buildSampleDocxFile('ui-test.docx');
    render(
      <I18nProvider>
        <DocxToMdView />
      </I18nProvider>,
    );

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.getByTestId('selected-file-card')).toBeTruthy();

    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByTestId('text-preview').textContent).toContain(
      '# Project Overview',
    );
  });

  it('renders DocxToPdfView with Render Quality and Match DOCX/A4/Letter options and converts an uploaded DOCX file', async () => {
    const file = await buildSampleDocxFile('ui-pdf.docx');
    render(
      <I18nProvider>
        <DocxToPdfView />
      </I18nProvider>,
    );

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    const matchDocxBtn = screen.getByRole('button', { name: 'Match DOCX' });
    expect(matchDocxBtn.getAttribute('aria-pressed')).toBe('true');

    const losslessBtn = screen.getByRole('button', { name: 'Ultra (Lossless)' });
    fireEvent.click(losslessBtn);
    expect(losslessBtn.getAttribute('aria-pressed')).toBe('true');

    const letterBtn = screen.getByRole('button', { name: 'Letter' });
    fireEvent.click(letterBtn);
    expect(letterBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('ui-pdf.pdf')).toBeTruthy();
  });

  it('paginates tall overflowing DOCX section canvases into multiple page canvases cleanly', () => {
    const singleCanvas = document.createElement('canvas');
    singleCanvas.width = 1600;
    singleCanvas.height = 2200;
    expect(paginateSectionCanvas(singleCanvas, 1100, 64, 64, 2)).toHaveLength(1);

    const tallCanvas = document.createElement('canvas');
    tallCanvas.width = 1600;
    tallCanvas.height = 5000;
    const slices = paginateSectionCanvas(tallCanvas, 1100, 64, 64, 2);
    expect(slices.length).toBeGreaterThanOrEqual(2);
    for (const slice of slices) {
      expect(slice.width).toBe(1600);
      expect(slice.height).toBe(2200);
    }
  });
});
