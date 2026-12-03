import writeXlsxFile, { type Row, type SheetData } from 'write-excel-file/universal';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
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

export async function convertCsvToXlsx(
  file: File,
  options: CsvToXlsxOptions = {},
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

  const delimiter: CsvDelimiterOption = options.delimiter ?? 'auto';
  const boldHeader = options.boldHeader ?? true;
  const detectTypes = options.detectTypes ?? true;

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 20 });
  const raw = await readBlobAsText(file);
  throwIfAborted(signal);

  const rows = parseCsvText(raw, delimiter);
  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 55 });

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

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 85 });

  const baseName = getBaseFileName(file.name);
  const xlsxBlob = await writeXlsxFile(sheetData, {
    sheet: baseName.slice(0, 31) || 'Sheet1',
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
    blockCount: rows.length,
  };
}
