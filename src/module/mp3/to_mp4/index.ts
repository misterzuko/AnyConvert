import type { ConverterModule } from '../../types';
import { convertMp3ToMp4, type Mp3ToMp4Options } from './convert';
import { Mp3ToMp4View } from './Mp3ToMp4View';

export const mp3ToMp4Module: ConverterModule<Mp3ToMp4Options> = {
  id: 'mp3-to-mp4',
  modulePath: 'module/mp3/to_mp4',
  sourceFormat: 'mp3',
  targetFormat: 'mp4',
  accept: '.mp3,audio/mpeg,audio/mp3',
  convert: convertMp3ToMp4,
  View: Mp3ToMp4View,
};
