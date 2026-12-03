import type { ConverterModule } from '../../types';
import { convertXlsxToPdf, type XlsxToPdfOptions } from './convert';
import { XlsxToPdfView } from './XlsxToPdfView';

export const xlsxToPdfModule: ConverterModule<XlsxToPdfOptions> = {
  id: 'xlsx-to-pdf',
  modulePath: 'module/xlsx/to_pdf',
  sourceFormat: 'xlsx',
  targetFormat: 'pdf',
  accept:
    '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  convert: convertXlsxToPdf,
  View: XlsxToPdfView,
};

export { convertXlsxToPdf, type XlsxToPdfOptions, XlsxToPdfView };
