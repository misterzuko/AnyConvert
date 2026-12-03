import type { ConverterToolId } from '../../i18n/types';
import type { ConverterModule } from '../types';
import {
  convertRasterImage,
  getRasterFormatMeta,
  type RasterConversionOptions,
  type RasterFormat,
} from './shared/imageConverter';
import { createRasterImageView } from './shared/RasterImageView';

function createRasterModule(
  id: ConverterToolId,
  sourceFormat: RasterFormat,
  targetFormat: RasterFormat,
): ConverterModule<RasterConversionOptions> {
  const sourceMeta = getRasterFormatMeta(sourceFormat);
  return {
    id,
    modulePath: `module/image/${sourceFormat}_to_${targetFormat}`,
    sourceFormat,
    targetFormat,
    accept: sourceMeta.accept,
    convert: (file, options, onProgress) =>
      convertRasterImage(file, sourceFormat, targetFormat, options, onProgress),
    View: createRasterImageView(sourceFormat, targetFormat),
  };
}

export const jpgToPngModule = createRasterModule('jpg-to-png', 'jpg', 'png');
export const jpgToWebpModule = createRasterModule('jpg-to-webp', 'jpg', 'webp');
export const pngToJpgModule = createRasterModule('png-to-jpg', 'png', 'jpg');
export const pngToWebpModule = createRasterModule('png-to-webp', 'png', 'webp');
export const webpToJpgModule = createRasterModule('webp-to-jpg', 'webp', 'jpg');
export const webpToPngModule = createRasterModule('webp-to-png', 'webp', 'png');
