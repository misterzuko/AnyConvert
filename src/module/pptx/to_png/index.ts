import type { ConverterModule } from '../../types';
import { PPTX_MIME_TYPE } from '../shared/pptxParser';
import { convertPptxToPng, type PptxToPngOptions } from './convert';
import { PptxToPngView } from './PptxToPngView';

export const pptxToPngModule: ConverterModule<PptxToPngOptions> = {
  id: 'pptx-to-png',
  modulePath: 'module/pptx/to_png',
  sourceFormat: 'pptx',
  targetFormat: 'png',
  accept: `.pptx,${PPTX_MIME_TYPE}`,
  convert: convertPptxToPng,
  View: PptxToPngView,
};

export { convertPptxToPng, PptxToPngView };
export type { PptxToPngOptions };
