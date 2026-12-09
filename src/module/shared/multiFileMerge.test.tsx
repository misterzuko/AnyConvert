import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import readXlsxFile from 'read-excel-file/universal';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/useI18n';
import { convertMultipleArchives } from '../archive/shared/archiveConverter';
import { convertCsvsToPdf } from '../csv/to_pdf/convert';
import { convertCsvsToXlsx } from '../csv/to_xlsx/convert';
import { MdToTxtView } from '../md/to_txt/MdToTxtView';
import { readBlobAsArrayBuffer, readBlobAsText } from './fileReaderUtils';
import { convertTxtsToDocx } from '../txt/to_docx/convert';
import { convertTxtToPdf } from '../txt/to_pdf/convert';
import {
  convertFilesToPdfWithMerge,
  convertFilesToTextWithMerge,
  deduplicateArtifacts,
} from './batchUtils';
import { ConverterShell } from './ConverterShell';
import { PdfConverterShell } from '../pdf/shared/PdfConverterShell';
import { convertMdToTxt } from '../md/to_txt/convert';

async function buildSampleZip(
  name: string,
  entries: Record<string, string>,
): Promise<File> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(entries)) {
    zip.file(path, content);
  }
  const buffer = await zip.generateAsync({ type: 'arraybuffer' });
  return new File([buffer], name, { type: 'application/zip' });
}

describe('Multi-file conversion and merge toggle', () => {
  it('deduplicates colliding artifact filenames cleanly', () => {
    const blob = new Blob(['x'], { type: 'text/plain' });
    const deduped = deduplicateArtifacts([
      { fileName: 'report.txt', mimeType: 'text/plain', blob },
      { fileName: 'report.txt', mimeType: 'text/plain', blob },
      { fileName: 'report.txt', mimeType: 'text/plain', blob },
    ]);
    expect(deduped.map((a) => a.fileName)).toEqual([
      'report.txt',
      'report (2).txt',
      'report (3).txt',
    ]);
  });

  it('defaults MergeOutputToggle to merge active and switches between merged and separate outputs in UI', async () => {
    render(
      <I18nProvider initialLocale="id">
        <MdToTxtView />
      </I18nProvider>,
    );

    const file1 = new File(['# Bab 1\n\nHalo dunia'], 'bab1.md', {
      type: 'text/markdown',
    });
    const file2 = new File(['# Bab 2\n\nIsi kedua'], 'bab2.md', {
      type: 'text/markdown',
    });

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    expect(input.multiple).toBe(true);

    // 1 file shows selected-file-card + add-files-button, and hides merge toggle
    fireEvent.change(input, { target: { files: [file1] } });
    expect(screen.getByTestId('selected-file-card')).toBeTruthy();
    expect(screen.getByTestId('add-files-button')).toBeTruthy();
    expect(screen.queryByTestId('merge-output-toggle')).toBeNull();

    // Add 2nd file -> transitions to selected-files-list and reveals merge toggle (default active)
    fireEvent.click(screen.getByTestId('add-files-button'));
    fireEvent.change(input, { target: { files: [file2] } });
    expect(screen.getByTestId('selected-files-list')).toBeTruthy();
    expect(screen.getAllByTestId('selected-file-item')).toHaveLength(2);

    const mergedBtn = screen.getByTestId('merge-option-merged');
    const separateBtn = screen.getByTestId('merge-option-separate');
    expect(mergedBtn.getAttribute('aria-pressed')).toBe('true');
    expect(separateBtn.getAttribute('aria-pressed')).toBe('false');

    // Convert with default merge=true -> single merged TXT output
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getAllByTestId('download-result-button')).toHaveLength(1);
    expect(screen.getByText('bab1.txt')).toBeTruthy();
    expect(screen.getByTestId('text-preview').textContent).toContain('Bab 1');
    expect(screen.getByTestId('text-preview').textContent).toContain('Bab 2');

    // Reset, upload 2 files, toggle Separate -> outputs 2 files + Download All ZIP
    fireEvent.click(screen.getByText('Konversi Lagi'));
    const input2 = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(input2, { target: { files: [file1, file2] } });
    fireEvent.click(screen.getByTestId('merge-option-separate'));
    expect(
      screen.getByTestId('merge-option-separate').getAttribute('aria-pressed'),
    ).toBe('true');

    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getAllByTestId('download-result-button')).toHaveLength(2);
    expect(screen.getByTestId('download-all-zip-button')).toBeTruthy();
  });

  it('merges or separates TXT files to PDF using convertFilesToPdfWithMerge', async () => {
    const f1 = new File(['First text file'], 'one.txt', { type: 'text/plain' });
    const f2 = new File(['Second text file'], 'two.txt', { type: 'text/plain' });

    const merged = await convertFilesToPdfWithMerge(
      [f1, f2],
      true,
      (file, prog, sig) => convertTxtToPdf(file, {}, prog, sig),
    );
    expect(merged.artifacts).toHaveLength(1);
    expect(merged.artifacts[0].fileName).toBe('one.pdf');
    expect(merged.pageCount).toBe(2);
    const mergedPdf = await PDFDocument.load(
      await readBlobAsArrayBuffer(merged.artifacts[0].blob),
    );
    expect(mergedPdf.getPageCount()).toBe(2);

    const separate = await convertFilesToPdfWithMerge(
      [f1, f2],
      false,
      (file, prog, sig) => convertTxtToPdf(file, {}, prog, sig),
    );
    expect(separate.artifacts).toHaveLength(2);
    expect(separate.artifacts.map((a) => a.fileName)).toEqual([
      'one.pdf',
      'two.pdf',
    ]);
    expect(separate.zipFileName).toBe('one_batch_pdf.zip');
  });

  it('merges or separates TXT files to DOCX', async () => {
    const f1 = new File(['Alpha section'], 'alpha.txt', { type: 'text/plain' });
    const f2 = new File(['Beta section'], 'beta.txt', { type: 'text/plain' });

    const merged = await convertTxtsToDocx([f1, f2], { merge: true });
    expect(merged.artifacts).toHaveLength(1);
    expect(merged.artifacts[0].fileName).toBe('alpha.docx');
    const zip = await JSZip.loadAsync(
      await readBlobAsArrayBuffer(merged.artifacts[0].blob),
    );
    const xml = await zip.file('word/document.xml')?.async('string');
    expect(xml).toContain('Alpha section');
    expect(xml).toContain('Beta section');

    const separate = await convertTxtsToDocx([f1, f2], { merge: false });
    expect(separate.artifacts).toHaveLength(2);
    expect(separate.artifacts.map((a) => a.fileName)).toEqual([
      'alpha.docx',
      'beta.docx',
    ]);
  });

  it('merges multiple CSVs into a multi-sheet XLSX or outputs separate XLSX files', async () => {
    const csv1 = new File(['Name,Score\nAlice,95\n'], 'class_a.csv', {
      type: 'text/csv',
    });
    const csv2 = new File(['Name,Score\nBob,88\n'], 'class_b.csv', {
      type: 'text/csv',
    });

    const merged = await convertCsvsToXlsx([csv1, csv2], { merge: true });
    expect(merged.artifacts).toHaveLength(1);
    expect(merged.artifacts[0].fileName).toBe('class_a.xlsx');
    expect(merged.pageCount).toBe(2);

    const buf = await readBlobAsArrayBuffer(merged.artifacts[0].blob);
    const sheets = await readXlsxFile(buf);
    expect(sheets.map((s) => s.sheet)).toEqual(['class_a', 'class_b']);
    expect(sheets[0].data[1][0]).toBe('Alice');
    expect(sheets[1].data[1][0]).toBe('Bob');

    const separate = await convertCsvsToXlsx([csv1, csv2], { merge: false });
    expect(separate.artifacts).toHaveLength(2);
    expect(separate.artifacts.map((a) => a.fileName)).toEqual([
      'class_a.xlsx',
      'class_b.xlsx',
    ]);
  });

  it('merges or separates multiple CSVs to PDF', async () => {
    const csv1 = new File(['A,B\n1,2\n'], 'first.csv', { type: 'text/csv' });
    const csv2 = new File(['C,D\n3,4\n'], 'second.csv', { type: 'text/csv' });

    const merged = await convertCsvsToPdf([csv1, csv2], { merge: true });
    expect(merged.artifacts).toHaveLength(1);
    expect(merged.pageCount).toBe(2);

    const separate = await convertCsvsToPdf([csv1, csv2], { merge: false });
    expect(separate.artifacts).toHaveLength(2);
  });

  it('merges or separates multiple ZIP archives into TAR', async () => {
    const zip1 = await buildSampleZip('part1.zip', { 'a.txt': 'hello' });
    const zip2 = await buildSampleZip('part2.zip', {
      'a.txt': 'duplicate-name',
      'b.txt': 'world',
    });

    const merged = await convertMultipleArchives([zip1, zip2], 'zip', 'tar', {
      merge: true,
    });
    expect(merged.artifacts).toHaveLength(1);
    expect(merged.artifacts[0].fileName).toBe('part1.tar');
    expect(merged.pageCount).toBe(3);

    const separate = await convertMultipleArchives([zip1, zip2], 'zip', 'tar', {
      merge: false,
    });
    expect(separate.artifacts).toHaveLength(2);
    expect(separate.artifacts.map((a) => a.fileName)).toEqual([
      'part1.tar',
      'part2.tar',
    ]);
  });

  it('merges multiple MD files to TXT cleanly with convertFilesToTextWithMerge', async () => {
    const f1 = new File(['# One\n\nFirst'], 'one.md', { type: 'text/markdown' });
    const f2 = new File(['# Two\n\nSecond'], 'two.md', {
      type: 'text/markdown',
    });

    const merged = await convertFilesToTextWithMerge(
      [f1, f2],
      'txt',
      'text/plain;charset=utf-8',
      true,
      '\n\n',
      (file, prog) => convertMdToTxt(file, {}, prog),
    );
    expect(merged.artifacts).toHaveLength(1);
    const text = await readBlobAsText(merged.artifacts[0].blob);
    expect(text).toContain('First');
    expect(text).toContain('Second');
  });

  it('forwards merge state from ConverterShell to onConvertMultiple', async () => {
    const spy = vi.fn().mockResolvedValue({
      artifacts: [
        {
          fileName: 'out.txt',
          mimeType: 'text/plain',
          blob: new Blob(['ok'], { type: 'text/plain' }),
        },
      ],
      pageCount: 1,
    });

    render(
      <I18nProvider initialLocale="en">
        <ConverterShell
          sourceFormat="txt"
          targetFormat="md"
          accept=".txt"
          extensionsHint=".txt"
          validateFile={() => true}
          multiple
          mergeable
          onConvertMultiple={spy}
        />
      </I18nProvider>,
    );

    const f1 = new File(['1'], '1.txt', { type: 'text/plain' });
    const f2 = new File(['2'], '2.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [f1, f2] },
    });

    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0][3]).toEqual({ merge: true });
  });

  it('supports multi-file and merge toggle (default active) in PdfConverterShell', async () => {
    const spy = vi.fn().mockResolvedValue({
      artifacts: [
        {
          fileName: 'a.md',
          mimeType: 'text/markdown',
          blob: new Blob(['# Merged'], { type: 'text/markdown' }),
        },
        {
          fileName: 'b.md',
          mimeType: 'text/markdown',
          blob: new Blob(['# Second'], { type: 'text/markdown' }),
        },
      ],
      pageCount: 2,
    });

    render(
      <I18nProvider initialLocale="en">
        <PdfConverterShell
          targetFormat="md"
          multiple
          mergeable
          onConvert={vi.fn()}
          onConvertMultiple={spy}
        />
      </I18nProvider>,
    );

    const p1 = new File(['%PDF-1.4\n'], 'a.pdf', { type: 'application/pdf' });
    const p2 = new File(['%PDF-1.4\n'], 'b.pdf', { type: 'application/pdf' });
    expect(screen.getByTestId('upload-file-button').textContent).toContain(
      'Select File',
    );
    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    expect(input.multiple).toBe(true);

    fireEvent.change(input, { target: { files: [p1] } });
    expect(screen.queryByTestId('merge-output-toggle')).toBeNull();

    fireEvent.change(input, { target: { files: [p1, p2] } });
    expect(screen.getByTestId('selected-files-list')).toBeTruthy();
    expect(
      screen.getByTestId('merge-option-merged').getAttribute('aria-pressed'),
    ).toBe('true');

    fireEvent.click(screen.getByTestId('merge-option-separate'));
    expect(
      screen.getByTestId('merge-option-separate').getAttribute('aria-pressed'),
    ).toBe('true');

    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0][3]).toEqual({ merge: false });
    expect(screen.getByTestId('download-all-zip-button')).toBeTruthy();
  });
});
