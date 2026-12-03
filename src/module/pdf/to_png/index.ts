import type { ConverterModule } from '../../types';
import { convertPdfToPng, type PdfToPngOptions } from './convert';
import { PdfToPngView } from './PdfToPngView';

export { convertPdfToPng, type PdfToPngOptions, PdfToPngView };

export const pdfToPngModule: ConverterModule<PdfToPngOptions> = {
  id: 'pdf-to-png',
  modulePath: 'module/pdf/to_png',
  sourceFormat: 'pdf',
  targetFormat: 'png',
  accept: '.pdf,application/pdf',
  convert: convertPdfToPng,
  View: PdfToPngView,
};
