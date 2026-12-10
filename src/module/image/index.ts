import type { ConverterToolId } from '../../i18n/types';
import type { ConverterModule } from '../types';
import {
  convertRasterImage,
  getRasterFormatMeta,
  type RasterConversionOptions,
  type RasterFormat,
  type RasterSourceFormat,
} from './shared/imageConverter';
import {
  convertImageToPdf,
  type ImageToPdfOptions,
  type ImageToPdfSourceFormat,
} from './shared/imageToPdf';
import { createImageToPdfView } from './shared/ImageToPdfView';
import { createRasterImageView } from './shared/RasterImageView';

function createRasterModule(
  id: ConverterToolId,
  sourceFormat: RasterSourceFormat,
  targetFormat: RasterFormat,
): ConverterModule<RasterConversionOptions> {
  const sourceMeta = getRasterFormatMeta(sourceFormat);
  return {
    id,
    modulePath: `module/image/${sourceFormat}_to_${targetFormat}`,
    sourceFormat,
    targetFormat,
    accept: sourceMeta.accept,
    convert: (file, options, onProgress, signal) =>
      convertRasterImage(
        file,
        sourceFormat,
        targetFormat,
        options,
        onProgress,
        signal,
      ),
    View: createRasterImageView(sourceFormat, targetFormat),
  };
}

function createImageToPdfModule(
  id: ConverterToolId,
  sourceFormat: ImageToPdfSourceFormat,
): ConverterModule<ImageToPdfOptions> {
  const sourceMeta = getRasterFormatMeta(sourceFormat);
  return {
    id,
    modulePath: `module/image/${sourceFormat}_to_pdf`,
    sourceFormat,
    targetFormat: 'pdf',
    accept: sourceMeta.accept,
    convert: (file, options, onProgress, signal) =>
      convertImageToPdf(file, sourceFormat, options, onProgress, signal),
    View: createImageToPdfView(sourceFormat),
  };
}

export const jpgToPdfModule = createImageToPdfModule('jpg-to-pdf', 'jpg');
export const jpgToPngModule = createRasterModule('jpg-to-png', 'jpg', 'png');
export const jpgToWebpModule = createRasterModule('jpg-to-webp', 'jpg', 'webp');
export const jpgToAvifModule = createRasterModule('jpg-to-avif', 'jpg', 'avif');
export const pngToPdfModule = createImageToPdfModule('png-to-pdf', 'png');
export const pngToJpgModule = createRasterModule('png-to-jpg', 'png', 'jpg');
export const pngToWebpModule = createRasterModule('png-to-webp', 'png', 'webp');
export const pngToAvifModule = createRasterModule('png-to-avif', 'png', 'avif');
export const webpToJpgModule = createRasterModule('webp-to-jpg', 'webp', 'jpg');
export const webpToPngModule = createRasterModule('webp-to-png', 'webp', 'png');
export const avifToPdfModule = createImageToPdfModule('avif-to-pdf', 'avif');
export const avifToJpgModule = createRasterModule('avif-to-jpg', 'avif', 'jpg');
export const avifToPngModule = createRasterModule('avif-to-png', 'avif', 'png');
export const avifToWebpModule = createRasterModule('avif-to-webp', 'avif', 'webp');
