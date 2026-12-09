import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { runSequentialBatch } from '../../shared/batchUtils';
import { bytesToBlob } from '../../shared/bufferUtils';
import { throwIfAborted } from '../../shared/yieldToMain';
import { formatCellValue } from '../../spreadsheet/shared/csvCodec';
import {
  renderTablesToPdfBytes,
  type TablePdfOrientation,
  type TablePdfPageSize,
  type TableSheetInput,
} from '../../spreadsheet/shared/tableToPdf';
import { readXlsxSheets } from '../../spreadsheet/shared/xlsxReader';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';

export interface XlsxToPdfOptions {
  pageSize?: TablePdfPageSize;
  orientation?: TablePdfOrientation;
  showGridlines?: boolean;
  showSheetTitles?: boolean;
}

export interface XlsxToPdfBatchOptions extends XlsxToPdfOptions {
  /** Merge all selected XLSX files into a single PDF (default true). */
  merge?: boolean;
}

export async function convertXlsxToPdf(
  file: File,
  options: XlsxToPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const sheets = await readXlsxSheets(file, signal);

  const tableInputs = sheets.map((sheet) => ({
    title: sheet.name,
    rows: sheet.rows.map((row) => row.map((cell) => formatCellValue(cell))),
  }));

  const { pdfBytes, pageCount } = await renderTablesToPdfBytes(
    tableInputs,
    {
      pageSize: options.pageSize ?? 'a4',
      orientation: options.orientation ?? 'auto',
      showGridlines: options.showGridlines ?? true,
      showSheetTitles: options.showSheetTitles ?? sheets.length > 1,
    },
    onProgress,
    signal,
  );

  const blob = bytesToBlob(pdfBytes, 'application/pdf');
  const baseName = getBaseFileName(file.name);

  onProgress?.({
    phase: 'finalizing',
    current: pageCount,
    total: pageCount,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName: `${baseName}.pdf`,
        mimeType: 'application/pdf',
        blob,
      },
    ],
    pageCount,
  };
}

/**
 * Convert multiple XLSX workbooks into either a single merged PDF in one pass
 * (avoiding N× PDF save -> PDFDocument.load -> re-save) or separate PDFs.
 */
export async function convertXlsxsToPdf(
  files: readonly File[],
  options: XlsxToPdfBatchOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No XLSX files provided');
  }
  const merge = options.merge ?? true;
  if (!merge || files.length === 1) {
    return runSequentialBatch(
      files,
      'pdf',
      (file, prog, sig) => convertXlsxToPdf(file, options, prog, sig),
      onProgress,
      signal,
    );
  }

  const allTables: TableSheetInput[] = [];
  for (let i = 0; i < files.length; i++) {
    throwIfAborted(signal);
    const file = files[i];
    onProgress?.({
      phase: i === 0 ? 'loading' : 'processing',
      current: i + 1,
      total: files.length,
      percent: Math.round(10 + (i / files.length) * 30),
    });

    const sheets = await readXlsxSheets(file, signal);
    const fileLabel = getBaseFileName(file.name);
    for (const sheet of sheets) {
      allTables.push({
        title: sheets.length > 1 ? `${fileLabel} — ${sheet.name}` : fileLabel,
        rows: sheet.rows.map((row) => row.map((cell) => formatCellValue(cell))),
      });
    }
  }

  throwIfAborted(signal);
  const { pdfBytes, pageCount } = await renderTablesToPdfBytes(
    allTables,
    {
      pageSize: options.pageSize ?? 'a4',
      orientation: options.orientation ?? 'auto',
      showGridlines: options.showGridlines ?? true,
      showSheetTitles: options.showSheetTitles ?? true,
    },
    onProgress,
    signal,
  );

  const blob = bytesToBlob(pdfBytes, 'application/pdf');
  const baseName = getBaseFileName(files[0].name);

  onProgress?.({
    phase: 'finalizing',
    current: pageCount,
    total: pageCount,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName: `${baseName}.pdf`,
        mimeType: 'application/pdf',
        blob,
      },
    ],
    pageCount,
  };
}
