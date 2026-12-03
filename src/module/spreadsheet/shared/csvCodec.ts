import Papa from 'papaparse';
import type { CellValue } from 'read-excel-file/universal';
import { ConverterError } from '../../types';

export type CsvDelimiterOption = 'auto' | ',' | ';' | '\t';
export type CsvOutputDelimiter = ',' | ';' | '\t';

export function isLikelyCsvFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return (
    lower.endsWith('.csv') ||
    mime === 'text/csv' ||
    mime === 'application/csv'
  );
}

export function isLikelyXlsxFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return (
    lower.endsWith('.xlsx') ||
    mime ===
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}

/**
 * Normalize a spreadsheet cell value into a clean display string.
 */
export function formatCellValue(value: CellValue | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const iso = value.toISOString();
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.slice(0, 19).replace('T', ' ');
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  return String(value);
}

/**
 * Parse raw CSV text into normalized 2D string rows.
 */
export function parseCsvText(
  rawText: string,
  delimiter: CsvDelimiterOption = 'auto',
): string[][] {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  if (!cleaned.trim()) {
    throw new ConverterError('EMPTY_FILE', 'CSV file is empty');
  }

  const parsed = Papa.parse<string[]>(cleaned, {
    delimiter: delimiter === 'auto' ? '' : delimiter,
    skipEmptyLines: 'greedy',
  });

  const rows = parsed.data
    .map((row) => row.map((cell) => (cell === null || cell === undefined ? '' : String(cell))))
    .filter((row) => row.some((cell) => cell.length > 0));

  if (rows.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'CSV file contains no rows');
  }

  const maxCols = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (maxCols === 0) {
    throw new ConverterError('EMPTY_FILE', 'CSV file contains no columns');
  }

  return rows.map((row) => {
    if (row.length === maxCols) return row;
    return [...row, ...new Array<string>(maxCols - row.length).fill('')];
  });
}

/**
 * Serialize 2D spreadsheet rows into RFC-4180 CSV text.
 */
export function serializeRowsToCsv(
  rows: readonly (readonly (CellValue | null | undefined)[])[],
  delimiter: CsvOutputDelimiter = ',',
): string {
  const stringRows = rows.map((row) => row.map((cell) => formatCellValue(cell)));
  return Papa.unparse(stringRows, {
    delimiter,
    newline: '\r\n',
  });
}

/**
 * Detect whether a CSV string token represents a finite number or boolean.
 */
export function parseTypedCsvCell(
  raw: string,
  detectTypes: boolean,
): string | number | boolean | null {
  if (raw === '') return null;
  if (!detectTypes) return raw;

  const trimmed = raw.trim();
  if (/^(true|false)$/i.test(trimmed)) {
    return trimmed.toLowerCase() === 'true';
  }
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    // Avoid coercing values with significant leading zeros like ZIP codes ("01234")
    if (!/^[+-]?0\d+$/.test(trimmed)) {
      const num = Number(trimmed);
      if (Number.isFinite(num)) return num;
    }
  }
  return raw;
}
