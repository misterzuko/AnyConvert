import type { ConverterModule } from '../../types';
import { PPTX_MIME_TYPE } from '../shared/pptxParser';
import { convertPptxToJpg, type PptxToJpgOptions } from './convert';
import { PptxToJpgView } from './PptxToJpgView';

export const pptxToJpgModule: ConverterModule<PptxToJpgOptions> = {
  id: 'pptx-to-jpg',
  modulePath: 'module/pptx/to_jpg',
  sourceFormat: 'pptx',
  targetFormat: 'jpg',
  accept: `.pptx,${PPTX_MIME_TYPE}`,
  convert: convertPptxToJpg,
  View: PptxToJpgView,
};

export { convertPptxToJpg, PptxToJpgView };
export type { PptxToJpgOptions };
