import type { ConverterModule } from '../../types';
import { convertDocxToMd, type DocxToMdOptions } from './convert';
import { DocxToMdView } from './DocxToMdView';

export const docxToMdModule: ConverterModule<DocxToMdOptions> = {
  id: 'docx-to-md',
  modulePath: 'module/docx/to_md',
  sourceFormat: 'docx',
  targetFormat: 'md',
  accept:
    '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  convert: convertDocxToMd,
  View: DocxToMdView,
};
