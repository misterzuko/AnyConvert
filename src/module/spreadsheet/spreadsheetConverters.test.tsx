import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { PDFDocument } from 'pdf-lib';
import writeXlsxFile from 'write-excel-file/universal';
import { I18nProvider } from '../../i18n/useI18n';
import {
  readBlobAsArrayBuffer,
  readBlobAsText,
} from '../shared/fileReaderUtils';
import { convertCsvToPdf, CsvToPdfView } from '../csv/to_pdf';
import { convertCsvToXlsx, CsvToXlsxView } from '../csv/to_xlsx';
import { convertXlsxToCsv, XlsxToCsvView } from '../xlsx/to_csv';
import { convertXlsxToPdf, XlsxToPdfView } from '../xlsx/to_pdf';

describe('Spreadsheet converters (XLSX <-> CSV, XLSX -> PDF, CSV -> PDF)', () => {
  it('round-trips CSV -> XLSX -> CSV preserving headers, strings, numbers, and booleans', async () => {
    const csvContent = 'Name,Age,Active\nAlice,30,true\nBob,25,false\n';
    const csvFile = new File([csvContent], 'users.csv', { type: 'text/csv' });

    const xlsxResult = await convertCsvToXlsx(csvFile, {
      delimiter: ',',
      boldHeader: true,
      detectTypes: true,
    });

    expect(xlsxResult.artifacts).toHaveLength(1);
    expect(xlsxResult.artifacts[0].fileName).toBe('users.xlsx');
    expect(xlsxResult.artifacts[0].blob.size).toBeGreaterThan(0);

    const xlsxFile = new File([xlsxResult.artifacts[0].blob], 'users.xlsx', {
      type: xlsxResult.artifacts[0].mimeType,
    });

    const csvResult = await convertXlsxToCsv(xlsxFile, { delimiter: ',' });
    expect(csvResult.artifacts).toHaveLength(1);
    expect(csvResult.artifacts[0].fileName).toBe('users.csv');

    const roundTrippedText = await readBlobAsText(csvResult.artifacts[0].blob);
    expect(roundTrippedText).toContain('Name,Age,Active');
    expect(roundTrippedText).toContain('Alice,30,TRUE');
    expect(roundTrippedText).toContain('Bob,25,FALSE');
  });

  it('exports multi-sheet XLSX workbooks to multiple CSV artifacts or first sheet only', async () => {
    const multiBlob = await writeXlsxFile([
      {
        sheet: 'Sales',
        data: [
          [{ value: 'Item', type: String }, { value: 'Total', type: String }],
          [{ value: 'Pen', type: String }, { value: 12, type: Number }],
        ],
      },
      {
        sheet: 'Staff',
        data: [
          [{ value: 'Employee', type: String }],
          [{ value: 'Dani', type: String }],
        ],
      },
    ]).toBlob();

    const xlsxFile = new File([multiBlob], 'report.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const allSheetsRes = await convertXlsxToCsv(xlsxFile, {
      delimiter: ';',
      exportAllSheets: true,
    });
    expect(allSheetsRes.artifacts).toHaveLength(2);
    expect(allSheetsRes.artifacts[0].fileName).toBe('report_Sales.csv');
    expect(allSheetsRes.artifacts[1].fileName).toBe('report_Staff.csv');
    expect(await readBlobAsText(allSheetsRes.artifacts[0].blob)).toContain(
      'Item;Total',
    );

    const firstOnlyRes = await convertXlsxToCsv(xlsxFile, {
      exportAllSheets: false,
    });
    expect(firstOnlyRes.artifacts).toHaveLength(1);
    expect(firstOnlyRes.artifacts[0].fileName).toBe('report.csv');
  });

  it('converts XLSX and CSV files into valid paginated PDF documents', async () => {
    const csvRows = [
      'ID,Title,Department,Budget,Status,Notes',
      ...Array.from({ length: 45 }, (_, i) => `${i + 1},Project ${i + 1},Engineering,${(i + 1) * 1000},Active,Quarterly review`),
    ].join('\n');
    const csvFile = new File([csvRows], 'budget.csv', { type: 'text/csv' });

    const csvPdf = await convertCsvToPdf(csvFile, {
      pageSize: 'a4',
      orientation: 'auto',
      showGridlines: true,
    });
    expect(csvPdf.artifacts[0].fileName).toBe('budget.pdf');
    expect(csvPdf.pageCount).toBeGreaterThanOrEqual(2);
    const loadedCsvPdf = await PDFDocument.load(
      await readBlobAsArrayBuffer(csvPdf.artifacts[0].blob),
    );
    expect(loadedCsvPdf.getPageCount()).toBe(csvPdf.pageCount);

    const xlsxRes = await convertCsvToXlsx(csvFile);
    const xlsxFile = new File([xlsxRes.artifacts[0].blob], 'budget.xlsx', {
      type: xlsxRes.artifacts[0].mimeType,
    });
    const xlsxPdf = await convertXlsxToPdf(xlsxFile, {
      pageSize: 'letter',
      orientation: 'landscape',
    });
    expect(xlsxPdf.artifacts[0].fileName).toBe('budget.pdf');
    const loadedXlsxPdf = await PDFDocument.load(
      await readBlobAsArrayBuffer(xlsxPdf.artifacts[0].blob),
    );
    expect(loadedXlsxPdf.getPageCount()).toBe(xlsxPdf.pageCount);

    // Single-pass merged multi-XLSX -> PDF
    const { convertXlsxsToPdf } = await import('../xlsx/to_pdf/convert');
    const xlsxFile2 = new File([xlsxRes.artifacts[0].blob], 'budget-q2.xlsx', {
      type: xlsxRes.artifacts[0].mimeType,
    });
    const mergedXlsxPdf = await convertXlsxsToPdf([xlsxFile, xlsxFile2], {
      merge: true,
    });
    expect(mergedXlsxPdf.artifacts).toHaveLength(1);
    expect(mergedXlsxPdf.artifacts[0].fileName).toBe('budget.pdf');
    expect(mergedXlsxPdf.pageCount).toBeGreaterThanOrEqual(4);
    const loadedMerged = await PDFDocument.load(
      await readBlobAsArrayBuffer(mergedXlsxPdf.artifacts[0].blob),
    );
    expect(loadedMerged.getPageCount()).toBe(mergedXlsxPdf.pageCount);
  });

  it('completes conversions in XlsxToCsvView, XlsxToPdfView, CsvToXlsxView, and CsvToPdfView', async () => {
    const csvFile = new File(['ColA,ColB\n1,2\n'], 'data.csv', {
      type: 'text/csv',
    });

    const { unmount } = render(
      <I18nProvider initialLocale="en">
        <CsvToXlsxView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [csvFile] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('data.xlsx')).toBeTruthy();
    unmount();

    const xlsxBlob = await writeXlsxFile([
      [{ value: 'Key', type: String }, { value: 'Val', type: String }],
      [{ value: 'A', type: String }, { value: '1', type: String }],
    ]).toBlob();
    const xlsxFile = new File([xlsxBlob], 'sheet.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const view2 = render(
      <I18nProvider initialLocale="id">
        <XlsxToCsvView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [xlsxFile] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByTestId('text-preview').textContent).toContain('Key,Val');
    view2.unmount();

    const view3 = render(
      <I18nProvider initialLocale="en">
        <XlsxToPdfView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [xlsxFile] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('sheet.pdf')).toBeTruthy();
    view3.unmount();

    const view4 = render(
      <I18nProvider initialLocale="en">
        <CsvToPdfView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [csvFile] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('data.pdf')).toBeTruthy();
    view4.unmount();
  });
});
