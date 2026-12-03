import type { ConverterModule } from '../../types';
import { convertMp4ToMp3, type Mp4ToMp3Options } from './convert';
import { Mp4ToMp3View } from './Mp4ToMp3View';

export const mp4ToMp3Module: ConverterModule<Mp4ToMp3Options> = {
  id: 'mp4-to-mp3',
  modulePath: 'module/mp4/to_mp3',
  sourceFormat: 'mp4',
  targetFormat: 'mp3',
  accept: '.mp4,.m4v,video/mp4',
  convert: convertMp4ToMp3,
  View: Mp4ToMp3View,
};
