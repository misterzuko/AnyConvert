import type { ConverterModule } from '../../types';
import {
  buildMarkdownFromExtracted,
  convertPdfToMd,
  type PdfToMdOptions,
} from './convert';
import { PdfToMdView } from './PdfToMdView';

export {
  buildMarkdownFromExtracted,
  convertPdfToMd,
  type PdfToMdOptions,
  PdfToMdView,
};

export const pdfToMdModule: ConverterModule<PdfToMdOptions> = {
  id: 'pdf-to-md',
  modulePath: 'module/pdf/to_md',
  sourceFormat: 'pdf',
  targetFormat: 'md',
  accept: '.pdf,application/pdf',
  convert: convertPdfToMd,
  View: PdfToMdView,
};
