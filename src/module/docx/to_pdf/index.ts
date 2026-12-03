import type { ConverterModule } from '../../types';
import { convertDocxToPdf, type DocxToPdfOptions } from './convert';
import { DocxToPdfView } from './DocxToPdfView';

export const docxToPdfModule: ConverterModule<DocxToPdfOptions> = {
  id: 'docx-to-pdf',
  modulePath: 'module/docx/to_pdf',
  sourceFormat: 'docx',
  targetFormat: 'pdf',
  accept:
    '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  convert: convertDocxToPdf,
  View: DocxToPdfView,
};
