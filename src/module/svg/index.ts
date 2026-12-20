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

import type { IcoConversionOptions } from '../image/shared/icoEncoder';
import { createToIcoView } from '../image/shared/IcoConverterView';
import {
  convertSvgToIco,
  convertSvgToPdf,
  type SvgToPdfOptions,
} from './shared/svgConverter';
import { SvgToPdfView } from './shared/SvgToPdfView';

export const svgToPngModule = createSvgModule('svg-to-png', 'png');
export const svgToJpgModule = createSvgModule('svg-to-jpg', 'jpg');
export const svgToWebpModule = createSvgModule('svg-to-webp', 'webp');
export const svgToAvifModule = createSvgModule('svg-to-avif', 'avif');

export const svgToPdfModule: ConverterModule<SvgToPdfOptions> = {
  id: 'svg-to-pdf',
  modulePath: 'module/svg/to_pdf',
  sourceFormat: 'svg',
  targetFormat: 'pdf',
  accept: '.svg,image/svg+xml',
  convert: convertSvgToPdf,
  View: SvgToPdfView,
};

export const svgToIcoModule: ConverterModule<IcoConversionOptions> = {
  id: 'svg-to-ico',
  modulePath: 'module/svg/to_ico',
  sourceFormat: 'svg',
  targetFormat: 'ico',
  accept: '.svg,image/svg+xml',
  convert: convertSvgToIco,
  View: createToIcoView('svg'),
};
