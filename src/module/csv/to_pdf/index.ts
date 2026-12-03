import type { ConverterModule } from '../../types';
import { convertCsvToPdf, type CsvToPdfOptions } from './convert';
import { CsvToPdfView } from './CsvToPdfView';

export const csvToPdfModule: ConverterModule<CsvToPdfOptions> = {
  id: 'csv-to-pdf',
  modulePath: 'module/csv/to_pdf',
  sourceFormat: 'csv',
  targetFormat: 'pdf',
  accept: '.csv,text/csv,application/csv',
  convert: convertCsvToPdf,
  View: CsvToPdfView,
};

export { convertCsvToPdf, type CsvToPdfOptions, CsvToPdfView };
