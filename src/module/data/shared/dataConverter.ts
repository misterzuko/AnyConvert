import Papa from 'papaparse';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { readBlobAsText } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';

export type DataFormat = 'json' | 'yaml' | 'xml' | 'csv' | 'xlsx';
export type JsonIndentOption = '2' | '4' | 'minify';
export type CsvDelimiterOption = 'auto' | ',' | ';' | '\t';

export interface DataConversionOptions {
  jsonIndent?: JsonIndentOption;
  csvDelimiter?: CsvDelimiterOption;
}

export interface DataFormatMeta {
  accept: string;
  extensionsHint: string;
  mimeType: string;
  extensions: readonly string[];
}

export const DATA_FORMAT_META: Record<DataFormat, DataFormatMeta> = {
  json: {
    accept: '.json,application/json',
    extensionsHint: '.json',
    mimeType: 'application/json',
    extensions: ['.json'],
  },
  yaml: {
    accept: '.yaml,.yml,application/x-yaml,text/yaml',
    extensionsHint: '.yaml, .yml',
    mimeType: 'application/x-yaml',
    extensions: ['.yaml', '.yml'],
  },
  xml: {
    accept: '.xml,application/xml,text/xml',
    extensionsHint: '.xml',
    mimeType: 'application/xml',
    extensions: ['.xml'],
  },
  csv: {
    accept: '.csv,text/csv',
    extensionsHint: '.csv',
    mimeType: 'text/csv',
    extensions: ['.csv'],
  },
  xlsx: {
    accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extensionsHint: '.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extensions: ['.xlsx'],
  },
};

export function isLikelyDataFile(file: File, format: DataFormat): boolean {
  const lowerName = file.name.toLowerCase();
  const meta = DATA_FORMAT_META[format];
  if (meta.extensions.some((ext) => lowerName.endsWith(ext))) {
    return true;
  }
  if (file.type && meta.accept.includes(file.type.toLowerCase())) {
    return true;
  }
  return false;
}

function formatJson(value: unknown, indent: JsonIndentOption): string {
  if (indent === 'minify') return JSON.stringify(value);
  return JSON.stringify(value, null, indent === '4' ? 4 : 2);
}

function ensureRecordArray(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    if (value.length === 0) return [];
    return value.map((item) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        return flattenRecord(item as Record<string, unknown>);
      }
      return { value: item };
    });
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const arrayKey = Object.keys(obj).find((k) => Array.isArray(obj[k]));
    if (arrayKey && Object.keys(obj).length === 1) {
      return ensureRecordArray(obj[arrayKey]);
    }
    return [flattenRecord(obj)];
  }
  return [{ value }];
}

function flattenRecord(obj: Record<string, unknown>, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      Object.assign(out, flattenRecord(val as Record<string, unknown>, nextKey));
    } else if (Array.isArray(val)) {
      out[nextKey] = val.every((item) => item === null || typeof item !== 'object')
        ? val.join(', ')
        : JSON.stringify(val);
    } else {
      out[nextKey] = val;
    }
  }
  return out;
}

function parseJsonStrict(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new ConverterError('EMPTY_FILE', 'JSON file is empty');
  }
  try {
    return JSON.parse(trimmed);
  } catch (err) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

async function parseYaml(text: string): Promise<unknown> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new ConverterError('EMPTY_FILE', 'YAML file is empty');
  }
  const yaml = await import('js-yaml');
  try {
    return yaml.load(trimmed);
  } catch (err) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      `Invalid YAML: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

async function serializeYaml(data: unknown): Promise<string> {
  const yaml = await import('js-yaml');
  return yaml.dump(data, { noRefs: true, lineWidth: 120 });
}

function coerceScalar(raw: string): string | number | boolean {
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed !== '' && !Number.isNaN(Number(trimmed)) && /^-?\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  return trimmed;
}

function domElementToObject(el: Element): unknown {
  const result: Record<string, unknown> = {};

  for (const attr of Array.from(el.attributes)) {
    result[`@_${attr.name}`] = coerceScalar(attr.value);
  }

  const childElements = Array.from(el.children);
  if (childElements.length === 0) {
    const text = el.textContent?.trim() ?? '';
    if (Object.keys(result).length === 0) {
      return text === '' ? '' : coerceScalar(text);
    }
    if (text !== '') {
      result['#text'] = coerceScalar(text);
    }
    return result;
  }

  for (const child of childElements) {
    const key = child.tagName;
    const value = domElementToObject(child);
    if (Object.prototype.hasOwnProperty.call(result, key)) {
      const existing = result[key];
      if (Array.isArray(existing)) {
        existing.push(value);
      } else {
        result[key] = [existing, value];
      }
    } else {
      result[key] = value;
    }
  }

  return result;
}

function restoreDollarKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(restoreDollarKeys);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const nextKey = k.startsWith('__dollar__') ? `$${k.slice('__dollar__'.length)}` : k;
      out[nextKey] = restoreDollarKeys(v);
    }
    return out;
  }
  return value;
}

function sanitizeXmlKey(key: string): string {
  if (key.startsWith('@_') || key === '#text') return key;
  // XML 1.0 NameStartChar must begin with letter, underscore, or colon.
  // Preserve '$' keys reversibly for JSON->XML->JSON roundtrips.
  if (key.startsWith('$')) {
    return `__dollar__${key.slice(1).replace(/[^A-Za-z0-9_.:-]/g, '_')}`;
  }
  let sanitized = key.replace(/[^A-Za-z0-9_.:-]/g, '_');
  if (!/^[A-Za-z_:]/.test(sanitized)) {
    sanitized = `_${sanitized}`;
  }
  return sanitized;
}

function sanitizeDataForXml(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeDataForXml);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[sanitizeXmlKey(k)] = sanitizeDataForXml(v);
    }
    return out;
  }
  return value;
}

async function parseXml(text: string): Promise<unknown> {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) {
    throw new ConverterError('EMPTY_FILE', 'XML file is empty');
  }

  // Reversibly normalize non-standard `<$tag>` / `</$tag>` (e.g. `<$schema>`)
  // so legacy JSON->XML outputs still convert cleanly back to JSON.
  const hasDollarTags = /<\/?\$[A-Za-z_]/.test(clean);
  const normalized = hasDollarTags
    ? clean.replace(/(<\/?)\$([A-Za-z_][A-Za-z0-9_.:-]*)/g, '$1__dollar__$2')
    : clean;
  const shouldRestoreDollar = hasDollarTags || normalized.includes('__dollar__');

  const { XMLParser, XMLValidator } = await import('fast-xml-parser');
  const parserOptions = {
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: true,
    parseAttributeValue: true,
    trimValues: true,
    allowBooleanAttributes: true,
    processEntities: true,
  };

  let fxpError: string | null = null;
  const validation = XMLValidator.validate(normalized, {
    allowBooleanAttributes: true,
  });

  if (validation === true) {
    try {
      const parsed = new XMLParser(parserOptions).parse(normalized);
      return shouldRestoreDollar ? restoreDollarKeys(parsed) : parsed;
    } catch (err) {
      fxpError = err instanceof Error ? err.message : String(err);
    }
  } else {
    fxpError =
      typeof validation === 'object' && validation.err?.msg
        ? validation.err.msg
        : 'Malformed XML';
  }

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(normalized, 'application/xml');
    const errNode = doc.querySelector('parsererror');
    if (!errNode && doc.documentElement) {
      console.warn(
        '[AnyConvert] fast-xml-parser rejected XML; using native DOMParser fallback:',
        fxpError,
      );
      const parsed = {
        [doc.documentElement.tagName]: domElementToObject(doc.documentElement),
      };
      return shouldRestoreDollar ? restoreDollarKeys(parsed) : parsed;
    }
    const domError = errNode?.textContent?.trim();
    throw new ConverterError(
      'CONVERSION_FAILED',
      `Invalid XML: ${fxpError ?? domError ?? 'Malformed XML'}`,
    );
  }

  throw new ConverterError(
    'CONVERSION_FAILED',
    `Invalid XML: ${fxpError ?? 'Malformed XML'}`,
  );
}

async function serializeXml(data: unknown): Promise<string> {
  const { XMLBuilder } = await import('fast-xml-parser');
  const builder = new XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    format: true,
    indentBy: '  ',
  });
  const sanitized = sanitizeDataForXml(data);
  const wrapped =
    sanitized &&
    typeof sanitized === 'object' &&
    !Array.isArray(sanitized) &&
    Object.keys(sanitized).length === 1
      ? sanitized
      : { root: Array.isArray(sanitized) ? { item: sanitized } : sanitized };
  return `<?xml version="1.0" encoding="UTF-8"?>\n${builder.build(wrapped)}`;
}

function parseCsvToRecords(text: string, delimiter: CsvDelimiterOption): Record<string, unknown>[] {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new ConverterError('EMPTY_FILE', 'CSV file is empty');
  }
  const parsed = Papa.parse<Record<string, unknown>>(trimmed, {
    header: true,
    skipEmptyLines: true,
    dynamicTyping: true,
    delimiter: delimiter === 'auto' ? '' : delimiter,
  });
  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new ConverterError('CONVERSION_FAILED', parsed.errors[0].message);
  }
  return parsed.data;
}

function serializeRecordsToCsv(
  records: Record<string, unknown>[],
  delimiter: CsvDelimiterOption,
): string {
  const effectiveDelimiter = delimiter === 'auto' ? ',' : delimiter;
  return Papa.unparse(records, { delimiter: effectiveDelimiter });
}

async function parseXlsxToRecords(file: File): Promise<Record<string, unknown>[]> {
  const mod = await import('read-excel-file/browser');
  const readXlsxFile = mod.default;
  const result = await readXlsxFile(file);
  const firstSheet = Array.isArray(result) ? result[0] : undefined;
  const rows: unknown[][] =
    firstSheet && typeof firstSheet === 'object' && 'data' in firstSheet
      ? (firstSheet.data as unknown[][])
      : ((result as unknown as unknown[][]) ?? []);
  if (!rows || rows.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'XLSX workbook is empty');
  }
  const headerRow = rows[0].map((cell, idx) =>
    cell !== null && cell !== undefined && String(cell).trim()
      ? String(cell).trim()
      : `column_${idx + 1}`,
  );
  const records: Record<string, unknown>[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((c) => c === null || c === undefined || c === '')) {
      continue;
    }
    const rec: Record<string, unknown> = {};
    headerRow.forEach((col, colIdx) => {
      const val = row[colIdx];
      rec[col] = val instanceof Date ? val.toISOString() : (val ?? null);
    });
    records.push(rec);
  }
  return records;
}

async function serializeRecordsToXlsxBlob(records: Record<string, unknown>[]): Promise<Blob> {
  const mod = await import('write-excel-file/browser');
  const writeXlsxFile = mod.default;
  const keys = Array.from(
    records.reduce((set, rec) => {
      for (const k of Object.keys(rec)) set.add(k);
      return set;
    }, new Set<string>()),
  );
  const headerCells = keys.map((k) => ({ value: k, fontWeight: 'bold' as const }));
  const dataRows = records.map((rec) =>
    keys.map((k) => {
      const val = rec[k];
      if (val === null || val === undefined) return { value: '' };
      if (typeof val === 'number' || typeof val === 'boolean') return { value: val };
      if (typeof val === 'object') return { value: JSON.stringify(val) };
      return { value: String(val) };
    }),
  );
  const sheetData = [headerCells, ...dataRows];
  const output = await writeXlsxFile(sheetData, { sheet: 'Sheet1' });
  if (output instanceof Blob) return output;
  return new Blob([output as unknown as BlobPart], {
    type: DATA_FORMAT_META.xlsx.mimeType,
  });
}

export async function convertDataFile(
  file: File,
  sourceFormat: DataFormat,
  targetFormat: DataFormat,
  options: DataConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelyDataFile(file, sourceFormat)) {
    throw new ConverterError(
      'INVALID_FILE_TYPE',
      `Expected ${sourceFormat.toUpperCase()} file`,
    );
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', `${sourceFormat.toUpperCase()} file is empty`);
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);

  const jsonIndent: JsonIndentOption = options.jsonIndent ?? '2';
  const csvDelimiter: CsvDelimiterOption = options.csvDelimiter ?? 'auto';

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 20 });

  let parsed: unknown;
  if (sourceFormat === 'xlsx') {
    parsed = await parseXlsxToRecords(file);
  } else {
    const text = await readBlobAsText(file);
    throwIfAborted(signal);
    if (sourceFormat === 'json') parsed = parseJsonStrict(text);
    else if (sourceFormat === 'yaml') parsed = await parseYaml(text);
    else if (sourceFormat === 'xml') parsed = await parseXml(text);
    else parsed = parseCsvToRecords(text, csvDelimiter);
  }
  throwIfAborted(signal);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 60 });

  const baseName = getBaseFileName(file.name);
  const targetMeta = DATA_FORMAT_META[targetFormat];
  let blob: Blob;
  let previewText: string | undefined;

  if (targetFormat === 'xlsx') {
    const records = ensureRecordArray(parsed);
    blob = await serializeRecordsToXlsxBlob(records);
  } else {
    let outputText: string;
    if (targetFormat === 'json') {
      outputText = formatJson(parsed, jsonIndent);
    } else if (targetFormat === 'yaml') {
      outputText = await serializeYaml(parsed);
    } else if (targetFormat === 'xml') {
      outputText = await serializeXml(parsed);
    } else {
      outputText = serializeRecordsToCsv(ensureRecordArray(parsed), csvDelimiter);
    }
    blob = new Blob([outputText], { type: `${targetMeta.mimeType};charset=utf-8` });
    previewText = outputText.slice(0, 1200);
  }

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName: `${baseName}.${targetFormat}`,
        mimeType: targetMeta.mimeType,
        blob,
      },
    ],
    pageCount: 1,
    previewText,
    hasText: Boolean(previewText),
  };
}
