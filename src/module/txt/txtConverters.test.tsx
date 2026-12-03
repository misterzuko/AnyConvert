import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { I18nProvider } from '../../i18n/useI18n';
import { readBlobAsArrayBuffer } from '../shared/fileReaderUtils';
import { convertTxtToDocx, TxtToDocxView } from './to_docx';
import { convertTxtToPdf, TxtToPdfView } from './to_pdf';

describe('TXT to PDF and TXT to DOCX converters', () => {
  it('converts multi-paragraph TXT into a valid multi-page PDF', async () => {
    const longText = Array.from(
      { length: 90 },
      (_, i) => `Paragraph ${i + 1}: This is a local browser text-to-PDF conversion line.`,
    ).join('\n');
    const file = new File([longText], 'notes.txt', { type: 'text/plain' });

    const res = await convertTxtToPdf(file, {
      pageSize: 'a4',
      fontFamily: 'mono',
      fontSize: 11,
    });

    expect(res.artifacts).toHaveLength(1);
    expect(res.artifacts[0].fileName).toBe('notes.pdf');
    expect(res.pageCount).toBeGreaterThanOrEqual(2);
    expect(res.wordCount).toBeGreaterThan(100);

    const loaded = await PDFDocument.load(
      await readBlobAsArrayBuffer(res.artifacts[0].blob),
    );
    expect(loaded.getPageCount()).toBe(res.pageCount);
  });

  it('converts TXT into a valid DOCX archive containing document XML', async () => {
    const txt = 'PROJECT OVERVIEW\n\nFirst paragraph line one.\nSecond line.\n';
    const file = new File([txt], 'overview.txt', { type: 'text/plain' });

    const res = await convertTxtToDocx(file, {
      detectHeadings: true,
      preserveLineBreaks: true,
    });

    expect(res.artifacts).toHaveLength(1);
    expect(res.artifacts[0].fileName).toBe('overview.docx');
    expect(res.blockCount).toBe(2);

    const zip = await JSZip.loadAsync(
      await readBlobAsArrayBuffer(res.artifacts[0].blob),
    );
    const docXml = await zip.file('word/document.xml')?.async('string');
    expect(docXml).toContain('PROJECT OVERVIEW');
    expect(docXml).toContain('First paragraph line one.');
  });

  it('completes conversions in TxtToPdfView and TxtToDocxView', async () => {
    const file = new File(['Hello AnyConvert\n\nBody text'], 'hello.txt', {
      type: 'text/plain',
    });

    const v1 = render(
      <I18nProvider initialLocale="en">
        <TxtToPdfView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('hello.pdf')).toBeTruthy();
    v1.unmount();

    const v2 = render(
      <I18nProvider initialLocale="id">
        <TxtToDocxView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('hello.docx')).toBeTruthy();
    v2.unmount();
  });
});
