import type { ConverterModule } from '../../types';
import { convertWavToMp3, type WavToMp3Options } from './convert';
import { WavToMp3View } from './WavToMp3View';

export const wavToMp3Module: ConverterModule<WavToMp3Options> = {
  id: 'wav-to-mp3',
  modulePath: 'module/wav/to_mp3',
  sourceFormat: 'wav',
  targetFormat: 'mp3',
  accept: '.wav,audio/wav,audio/wave,audio/x-wav',
  convert: convertWavToMp3,
  View: WavToMp3View,
};

export { convertWavToMp3, type WavToMp3Options, WavToMp3View };
