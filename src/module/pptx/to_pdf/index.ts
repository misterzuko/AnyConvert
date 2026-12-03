import type { ConverterModule } from '../../types';
import { PPTX_MIME_TYPE } from '../shared/pptxParser';
import { convertPptxToPdf, type PptxToPdfOptions } from './convert';
import { PptxToPdfView } from './PptxToPdfView';

export const pptxToPdfModule: ConverterModule<PptxToPdfOptions> = {
  id: 'pptx-to-pdf',
  modulePath: 'module/pptx/to_pdf',
  sourceFormat: 'pptx',
  targetFormat: 'pdf',
  accept: `.pptx,${PPTX_MIME_TYPE}`,
  convert: convertPptxToPdf,
  View: PptxToPdfView,
};

export { convertPptxToPdf, PptxToPdfView };
export type { PptxToPdfOptions };
