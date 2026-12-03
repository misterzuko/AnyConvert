import type { ConverterModule } from '../../types';
import {
  buildDocxDocument,
  convertPdfToDocs,
  type PdfToDocsOptions,
} from './convert';
import { PdfToDocsView } from './PdfToDocsView';

export {
  buildDocxDocument,
  convertPdfToDocs,
  type PdfToDocsOptions,
  PdfToDocsView,
};

export const pdfToDocsModule: ConverterModule<PdfToDocsOptions> = {
  id: 'pdf-to-docs',
  modulePath: 'module/pdf/to_docs',
  sourceFormat: 'pdf',
  targetFormat: 'docx',
  accept: '.pdf,application/pdf',
  convert: convertPdfToDocs,
  View: PdfToDocsView,
};
