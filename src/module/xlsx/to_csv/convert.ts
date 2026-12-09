import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { throwIfAborted } from '../../shared/yieldToMain';
import type {
  ConversionResult,
  ConvertedArtifact,
  ProgressCallback,
} from '../../types';
import {
  type CsvOutputDelimiter,
  serializeRowsToCsv,
} from '../../spreadsheet/shared/csvCodec';
import { readXlsxSheets } from '../../spreadsheet/shared/xlsxReader';

export interface XlsxToCsvOptions {
  /** CSV field delimiter (default ','). */
  delimiter?: CsvOutputDelimiter;
  /** Export all non-empty sheets when workbook has multiple sheets (default true). */
  exportAllSheets?: boolean;
}

function sanitizeSheetFileSuffix(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'sheet';
}

function extractFirstNLines(text: string, maxLines: number): string {
  let count = 0;
  let pos = 0;
  while (count < maxLines) {
    const nl = text.indexOf('\n', pos);
    if (nl === -1) {
      return text;
    }
    count++;
    if (count === maxLines) {
      const end = nl > 0 && text.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
      return text.slice(0, end);
    }
    pos = nl + 1;
  }
  return '';
}

export async function convertXlsxToCsv(
  file: File,
  options: XlsxToCsvOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const delimiter: CsvOutputDelimiter = options.delimiter ?? ',';
  const exportAllSheets = options.exportAllSheets ?? true;

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const sheets = await readXlsxSheets(file, signal, {
    firstSheetOnly: !exportAllSheets,
  });

  const selectedSheets = exportAllSheets ? sheets : [sheets[0]];
  const baseName = getBaseFileName(file.name);
  const artifacts: ConvertedArtifact[] = [];
  let firstCsvPreview = '';

  for (let i = 0; i < selectedSheets.length; i++) {
    throwIfAborted(signal);
    const sheet = selectedSheets[i];
    const csvText = serializeRowsToCsv(sheet.rows, delimiter);
    if (i === 0) {
      firstCsvPreview = extractFirstNLines(csvText, 120);
    }

    const fileName =
      selectedSheets.length === 1
        ? `${baseName}.csv`
        : `${baseName}_${sanitizeSheetFileSuffix(sheet.name)}.csv`;

    artifacts.push({
      fileName,
      mimeType: 'text/csv;charset=utf-8',
      blob: new Blob(['\uFEFF', csvText], { type: 'text/csv;charset=utf-8' }),
    });

    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total: selectedSheets.length,
      percent: Math.round(35 + ((i + 1) / selectedSheets.length) * 55),
    });
  }

  onProgress?.({
    phase: 'finalizing',
    current: selectedSheets.length,
    total: selectedSheets.length,
    percent: 100,
  });

  return {
    artifacts,
    pageCount: selectedSheets.length,
    previewText: firstCsvPreview,
    zipFileName: `${baseName}_csv.zip`,
  };
}
