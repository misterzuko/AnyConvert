import readXlsxFile, {
  InvalidInputError,
  InvalidSpreadsheetError,
  readSheet,
  type Sheet,
} from 'read-excel-file/universal';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import { ConverterError } from '../../types';
import { isLikelyXlsxFile } from './csvCodec';

export interface ParsedXlsxSheet {
  name: string;
  rows: Sheet['data'];
}

export interface ReadXlsxOptions {
  /** Only parse the first sheet (skips XML parsing of sheets 2..N unless sheet 1 is empty). */
  firstSheetOnly?: boolean;
}

/**
 * Read sheets from an `.xlsx` File safely in browser or Node/Vitest.
 */
export async function readXlsxSheets(
  file: File,
  signal?: AbortSignal,
  options?: ReadXlsxOptions,
): Promise<ParsedXlsxSheet[]> {
  if (!isLikelyXlsxFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected XLSX file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'XLSX file is empty');
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);

  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  try {
    // Fast path: when caller only wants the first sheet, parse sheet 1 directly
    // without unzipping/parsing sheets 2..N. Fall back to full scan only if sheet 1 is empty.
    if (options?.firstSheetOnly) {
      const firstRows = await readSheet(buffer, 1);
      throwIfAborted(signal);
      if (firstRows.length > 0 && firstRows.some((r) => r.length > 0)) {
        return [{ name: 'Sheet1', rows: firstRows }];
      }
    }

    const sheets: Sheet[] = await readXlsxFile(buffer);
    throwIfAborted(signal);

    const nonEmptySheets = sheets
      .map((s) => ({ name: s.sheet || 'Sheet', rows: s.data }))
      .filter((s) => s.rows.length > 0 && s.rows.some((r) => r.length > 0));

    if (nonEmptySheets.length === 0) {
      throw new ConverterError('EMPTY_FILE', 'XLSX workbook contains no data');
    }

    return options?.firstSheetOnly ? [nonEmptySheets[0]] : nonEmptySheets;
  } catch (error) {
    if (error instanceof ConverterError) {
      throw error;
    }
    if (
      error instanceof InvalidSpreadsheetError ||
      error instanceof InvalidInputError
    ) {
      throw new ConverterError('CONVERSION_FAILED', error.message);
    }
    throw new ConverterError(
      'CONVERSION_FAILED',
      error instanceof Error ? error.message : 'Failed to parse XLSX workbook',
    );
  }
}
