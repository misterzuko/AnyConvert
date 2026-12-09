import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { runSequentialBatch } from '../../shared/batchUtils';
import { readBlobAsText } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  type CsvDelimiterOption,
  isLikelyCsvFile,
  parseCsvText,
} from '../../spreadsheet/shared/csvCodec';
import {
  renderTablesToPdfBytes,
  type TablePdfOrientation,
  type TablePdfPageSize,
  type TableSheetInput,
} from '../../spreadsheet/shared/tableToPdf';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';

export interface CsvToPdfOptions {
  delimiter?: CsvDelimiterOption;
  pageSize?: TablePdfPageSize;
  orientation?: TablePdfOrientation;
  showGridlines?: boolean;
}

export interface CsvToPdfBatchOptions extends CsvToPdfOptions {
  /** Merge all CSV tables into a single PDF document (default true). */
  merge?: boolean;
}

export async function convertCsvToPdf(
  file: File,
  options: CsvToPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelyCsvFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected CSV file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'CSV file is empty');
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const raw = await readBlobAsText(file);
  throwIfAborted(signal);

  const rows = parseCsvText(raw, options.delimiter ?? 'auto');
  const { pdfBytes, pageCount } = await renderTablesToPdfBytes(
    [{ rows }],
    {
      pageSize: options.pageSize ?? 'a4',
      orientation: options.orientation ?? 'auto',
      showGridlines: options.showGridlines ?? true,
      showSheetTitles: false,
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

export async function convertCsvsToPdf(
  files: readonly File[],
  options: CsvToPdfBatchOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No CSV files provided');
  }
  const merge = options.merge ?? true;
  if (!merge || files.length === 1) {
    return runSequentialBatch(
      files,
      'pdf',
      (file, prog, sig) => convertCsvToPdf(file, options, prog, sig),
      onProgress,
      signal,
    );
  }

  const tables: TableSheetInput[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (!isLikelyCsvFile(file)) {
      throw new ConverterError('INVALID_FILE_TYPE', 'Expected CSV file');
    }
    if (file.size === 0) {
      throw new ConverterError('EMPTY_FILE', 'CSV file is empty');
    }
    assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
    throwIfAborted(signal);

    onProgress?.({
      phase: i === 0 ? 'loading' : 'processing',
      current: i + 1,
      total: files.length,
      percent: Math.round(10 + (i / files.length) * 30),
    });

    const raw = await readBlobAsText(file);
    throwIfAborted(signal);
    const rows = parseCsvText(raw, options.delimiter ?? 'auto');
    tables.push({ title: getBaseFileName(file.name), rows });
  }

  const { pdfBytes, pageCount } = await renderTablesToPdfBytes(
    tables,
    {
      pageSize: options.pageSize ?? 'a4',
      orientation: options.orientation ?? 'auto',
      showGridlines: options.showGridlines ?? true,
      showSheetTitles: true,
    },
    onProgress,
    signal,
  );

  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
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
