import type { ConverterModule } from '../../types';
import { convertMp4ToWebp, type Mp4ToWebpOptions } from './convert';
import { Mp4ToWebpView } from './Mp4ToWebpView';

export const mp4ToWebpModule: ConverterModule<Mp4ToWebpOptions> = {
  id: 'mp4-to-webp',
  modulePath: 'module/mp4/to_webp',
  sourceFormat: 'mp4',
  targetFormat: 'webp',
  accept: '.mp4,.m4v,video/mp4',
  convert: convertMp4ToWebp,
  View: Mp4ToWebpView,
};

export { convertMp4ToWebp, type Mp4ToWebpOptions, Mp4ToWebpView };
