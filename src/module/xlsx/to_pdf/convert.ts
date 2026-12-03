import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { formatCellValue } from '../../spreadsheet/shared/csvCodec';
import {
  renderTablesToPdfBytes,
  type TablePdfOrientation,
  type TablePdfPageSize,
} from '../../spreadsheet/shared/tableToPdf';
import { readXlsxSheets } from '../../spreadsheet/shared/xlsxReader';
import type { ConversionResult, ProgressCallback } from '../../types';

export interface XlsxToPdfOptions {
  pageSize?: TablePdfPageSize;
  orientation?: TablePdfOrientation;
  showGridlines?: boolean;
  showSheetTitles?: boolean;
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

  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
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
