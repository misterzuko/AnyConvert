import type { ConverterToolId } from '../../i18n/types';
import type { RasterFormat } from '../image/shared/imageConverter';
import type { ConverterModule } from '../types';
import {
  convertSvgToRaster,
  type SvgConversionOptions,
} from './shared/svgConverter';
import { createSvgConverterView } from './shared/SvgConverterView';

function createSvgModule(
  id: ConverterToolId,
  targetFormat: RasterFormat,
): ConverterModule<SvgConversionOptions> {
  return {
    id,
    modulePath: `module/svg/to_${targetFormat}`,
    sourceFormat: 'svg',
    targetFormat,
    accept: '.svg,image/svg+xml',
    convert: (file, options, onProgress) =>
      convertSvgToRaster(file, targetFormat, options, onProgress),
    View: createSvgConverterView(targetFormat),
  };
}

export const svgToPngModule = createSvgModule('svg-to-png', 'png');
export const svgToJpgModule = createSvgModule('svg-to-jpg', 'jpg');
export const svgToWebpModule = createSvgModule('svg-to-webp', 'webp');
