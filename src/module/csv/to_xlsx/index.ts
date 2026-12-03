import type { ConverterModule } from '../../types';
import { convertCsvToXlsx, type CsvToXlsxOptions } from './convert';
import { CsvToXlsxView } from './CsvToXlsxView';

export const csvToXlsxModule: ConverterModule<CsvToXlsxOptions> = {
  id: 'csv-to-xlsx',
  modulePath: 'module/csv/to_xlsx',
  sourceFormat: 'csv',
  targetFormat: 'xlsx',
  accept: '.csv,text/csv,application/csv',
  convert: convertCsvToXlsx,
  View: CsvToXlsxView,
};

export { convertCsvToXlsx, type CsvToXlsxOptions, CsvToXlsxView };
