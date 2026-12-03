import type { ConverterModule } from '../../types';
import { convertMp3ToWav, type Mp3ToWavOptions } from './convert';
import { Mp3ToWavView } from './Mp3ToWavView';

export const mp3ToWavModule: ConverterModule<Mp3ToWavOptions> = {
  id: 'mp3-to-wav',
  modulePath: 'module/mp3/to_wav',
  sourceFormat: 'mp3',
  targetFormat: 'wav',
  accept: '.mp3,audio/mpeg,audio/mp3',
  convert: convertMp3ToWav,
  View: Mp3ToWavView,
};

export { convertMp3ToWav, type Mp3ToWavOptions, Mp3ToWavView };
