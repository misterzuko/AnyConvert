import type { ConverterModule } from '../../types';
import { convertPdfToJpg, type PdfToJpgOptions } from './convert';
import { PdfToJpgView } from './PdfToJpgView';

export { convertPdfToJpg, type PdfToJpgOptions, PdfToJpgView };

export const pdfToJpgModule: ConverterModule<PdfToJpgOptions> = {
  id: 'pdf-to-jpg',
  modulePath: 'module/pdf/to_jpg',
  sourceFormat: 'pdf',
  targetFormat: 'jpg',
  accept: '.pdf,application/pdf',
  convert: convertPdfToJpg,
  View: PdfToJpgView,
};
