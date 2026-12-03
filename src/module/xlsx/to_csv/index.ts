import type { ConverterModule } from '../../types';
import { convertXlsxToCsv, type XlsxToCsvOptions } from './convert';
import { XlsxToCsvView } from './XlsxToCsvView';

export const xlsxToCsvModule: ConverterModule<XlsxToCsvOptions> = {
  id: 'xlsx-to-csv',
  modulePath: 'module/xlsx/to_csv',
  sourceFormat: 'xlsx',
  targetFormat: 'csv',
  accept:
    '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  convert: convertXlsxToCsv,
  View: XlsxToCsvView,
};

export { convertXlsxToCsv, type XlsxToCsvOptions, XlsxToCsvView };
