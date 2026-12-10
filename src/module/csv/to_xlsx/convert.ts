import writeXlsxFile, {
  type Row,
  type Sheet,
  type SheetData,
} from 'write-excel-file/universal';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { runSequentialBatch } from '../../shared/batchUtils';
import {
  readBlobAsArrayBuffer,
  readBlobAsText,
} from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  type CsvDelimiterOption,
  isLikelyCsvFile,
  parseCsvText,
  parseTypedCsvCell,
} from '../../spreadsheet/shared/csvCodec';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface CsvToXlsxOptions {
  delimiter?: CsvDelimiterOption;
  boldHeader?: boolean;
  detectTypes?: boolean;
}

export interface CsvToXlsxBatchOptions extends CsvToXlsxOptions {
  /** Merge all CSV files into one multi-sheet XLSX workbook (default true). */
  merge?: boolean;
}

function makeUniqueSheetName(rawBase: string, usedNames: Set<string>): string {
  const cleaned = rawBase.replace(/[[\]:*?/\\]/g, '_').trim() || 'Sheet';
  let candidate = cleaned.slice(0, 31);
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const tag = ` (${suffix++})`;
    candidate = `${cleaned.slice(0, Math.max(1, 31 - tag.length))}${tag}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

async function buildCsvSheetData(
  file: File,
  options: CsvToXlsxOptions,
  signal?: AbortSignal,
): Promise<{
  sheetData: SheetData;
  colWidths: number[];
  rowCount: number;
}> {
  if (!isLikelyCsvFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected CSV file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'CSV file is empty');
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);

  const delimiter: CsvDelimiterOption = options.delimiter ?? 'auto';
  const boldHeader = options.boldHeader ?? true;
  const detectTypes = options.detectTypes ?? true;

  const raw = await readBlobAsText(file);
  throwIfAborted(signal);

  const rows = parseCsvText(raw, delimiter);
  const colCount = rows[0]?.length ?? 0;
  const colWidths = new Array<number>(colCount).fill(10);

  const sheetData: SheetData = rows.map((row, rowIndex) => {
    const isHeader = boldHeader && rowIndex === 0;
    const outRow: Row = row.map((rawCell, colIdx) => {
      const len = rawCell.length + 3;
      if (len > colWidths[colIdx]) {
        colWidths[colIdx] = Math.min(48, len);
      }

      if (isHeader) {
        return {
          value: rawCell,
          type: String,
          fontWeight: 'bold',
          backgroundColor: '#EEF4FF',
        };
      }

      const typed = parseTypedCsvCell(rawCell, detectTypes);
      if (typed === null) return null;
      if (typeof typed === 'number') return { value: typed, type: Number };
      if (typeof typed === 'boolean') return { value: typed, type: Boolean };
      return { value: typed, type: String };
    });
    return outRow;
  });

  return { sheetData, colWidths, rowCount: rows.length };
}

export async function convertCsvToXlsx(
  file: File,
  options: CsvToXlsxOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 20 });
  const { sheetData, colWidths, rowCount } = await buildCsvSheetData(
    file,
    options,
    signal,
  );
  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 55 });

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 85 });

  const baseName = getBaseFileName(file.name);
  const xlsxBlob = await writeXlsxFile(sheetData, {
    sheet: makeUniqueSheetName(baseName, new Set()),
    columns: colWidths.map((width) => ({ width })),
  }).toBlob();

  throwIfAborted(signal);
  const buffer = await readBlobAsArrayBuffer(xlsxBlob);
  const typedBlob = new Blob([buffer], { type: XLSX_MIME });

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName: `${baseName}.xlsx`,
        mimeType: XLSX_MIME,
        blob: typedBlob,
      },
    ],
    pageCount: 1,
    blockCount: rowCount,
  };
}

export async function convertCsvsToXlsx(
  files: readonly File[],
  options: CsvToXlsxBatchOptions = {},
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
      'xlsx',
      (file, prog, sig) => convertCsvToXlsx(file, options, prog, sig),
      onProgress,
      signal,
    );
  }

  const usedNames = new Set<string>();
  const sheets: Sheet<File>[] = [];
  let totalRows = 0;

  for (let i = 0; i < files.length; i++) {
    onProgress?.({
      phase: i === 0 ? 'loading' : 'processing',
      current: i + 1,
      total: files.length,
      percent: Math.round(15 + (i / files.length) * 60),
    });

    const file = files[i];
    const { sheetData, colWidths, rowCount } = await buildCsvSheetData(
      file,
      options,
      signal,
    );
    totalRows += rowCount;
    sheets.push({
      data: sheetData,
      sheet: makeUniqueSheetName(getBaseFileName(file.name), usedNames),
      columns: colWidths.map((width) => ({ width })),
    });
  }

  throwIfAborted(signal);
  onProgress?.({
    phase: 'finalizing',
    current: files.length,
    total: files.length,
    percent: 85,
  });

  const xlsxBlob = await writeXlsxFile(
    sheets as Sheet<Blob>[],
  ).toBlob();
  throwIfAborted(signal);

  const buffer = await readBlobAsArrayBuffer(xlsxBlob);
  const typedBlob = new Blob([buffer], { type: XLSX_MIME });
  const baseName = getBaseFileName(files[0].name);

  onProgress?.({
    phase: 'finalizing',
    current: files.length,
    total: files.length,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName: `${baseName}.xlsx`,
        mimeType: XLSX_MIME,
        blob: typedBlob,
      },
    ],
    pageCount: sheets.length,
    blockCount: totalRows,
  };
}
