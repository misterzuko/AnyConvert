import readXlsxFile, {
  InvalidInputError,
  InvalidSpreadsheetError,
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

/**
 * Read all sheets from an `.xlsx` File safely in browser or Node/Vitest.
 */
export async function readXlsxSheets(
  file: File,
  signal?: AbortSignal,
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

  let sheets: Sheet[];
  try {
    sheets = await readXlsxFile(buffer);
  } catch (error) {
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

  throwIfAborted(signal);

  const nonEmptySheets = sheets
    .map((s) => ({ name: s.sheet || 'Sheet', rows: s.data }))
    .filter((s) => s.rows.length > 0 && s.rows.some((r) => r.length > 0));

  if (nonEmptySheets.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'XLSX workbook contains no data');
  }

  return nonEmptySheets;
}
