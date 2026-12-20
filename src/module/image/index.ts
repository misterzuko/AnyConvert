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

import {
  convertRasterToIco,
  type IcoConversionOptions,
} from './shared/icoEncoder';
import {
  createToIcoView,
  type IcoSourceFormat,
} from './shared/IcoConverterView';

function createToIcoModule(
  id: ConverterToolId,
  sourceFormat: Exclude<IcoSourceFormat, 'svg'>,
): ConverterModule<IcoConversionOptions> {
  const sourceMeta = getRasterFormatMeta(sourceFormat);
  return {
    id,
    modulePath: `module/image/${sourceFormat}_to_ico`,
    sourceFormat,
    targetFormat: 'ico',
    accept: sourceMeta.accept,
    convert: (file, options, onProgress, signal) =>
      convertRasterToIco(file, sourceFormat, options, onProgress, signal),
    View: createToIcoView(sourceFormat),
  };
}

export const jpgToPdfModule = createImageToPdfModule('jpg-to-pdf', 'jpg');
export const jpgToPngModule = createRasterModule('jpg-to-png', 'jpg', 'png');
export const jpgToWebpModule = createRasterModule('jpg-to-webp', 'jpg', 'webp');
export const jpgToAvifModule = createRasterModule('jpg-to-avif', 'jpg', 'avif');
export const jpgToIcoModule = createToIcoModule('jpg-to-ico', 'jpg');
export const pngToPdfModule = createImageToPdfModule('png-to-pdf', 'png');
export const pngToJpgModule = createRasterModule('png-to-jpg', 'png', 'jpg');
export const pngToWebpModule = createRasterModule('png-to-webp', 'png', 'webp');
export const pngToAvifModule = createRasterModule('png-to-avif', 'png', 'avif');
export const pngToIcoModule = createToIcoModule('png-to-ico', 'png');
export const webpToPdfModule = createImageToPdfModule('webp-to-pdf', 'webp');
export const webpToJpgModule = createRasterModule('webp-to-jpg', 'webp', 'jpg');
export const webpToPngModule = createRasterModule('webp-to-png', 'webp', 'png');
export const webpToAvifModule = createRasterModule('webp-to-avif', 'webp', 'avif');
export const webpToIcoModule = createToIcoModule('webp-to-ico', 'webp');
export const avifToPdfModule = createImageToPdfModule('avif-to-pdf', 'avif');
export const avifToJpgModule = createRasterModule('avif-to-jpg', 'avif', 'jpg');
export const avifToPngModule = createRasterModule('avif-to-png', 'avif', 'png');
export const avifToWebpModule = createRasterModule('avif-to-webp', 'avif', 'webp');
export const bmpToPngModule = createRasterModule('bmp-to-png', 'bmp', 'png');
export const bmpToJpgModule = createRasterModule('bmp-to-jpg', 'bmp', 'jpg');
export const bmpToWebpModule = createRasterModule('bmp-to-webp', 'bmp', 'webp');
export const bmpToPdfModule = createImageToPdfModule('bmp-to-pdf', 'bmp');
export const tiffToPngModule = createRasterModule('tiff-to-png', 'tiff', 'png');
export const tiffToJpgModule = createRasterModule('tiff-to-jpg', 'tiff', 'jpg');
export const tiffToWebpModule = createRasterModule('tiff-to-webp', 'tiff', 'webp');
export const tiffToPdfModule = createImageToPdfModule('tiff-to-pdf', 'tiff');
export const heicToJpgModule = createRasterModule('heic-to-jpg', 'heic', 'jpg');
export const heicToPngModule = createRasterModule('heic-to-png', 'heic', 'png');
export const heicToWebpModule = createRasterModule('heic-to-webp', 'heic', 'webp');
export const heicToPdfModule = createImageToPdfModule('heic-to-pdf', 'heic');
