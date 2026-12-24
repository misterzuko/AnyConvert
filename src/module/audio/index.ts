import type { ConverterModule } from '../types';
import {
  EXPANDED_AUDIO_META,
  type ExpandedAudioOptions,
  convertExpandedAudio,
} from './shared/audioConverter';
import { createAudioConverterView } from './shared/AudioConverterView';

export const mp4ToWavModule: ConverterModule<ExpandedAudioOptions> = {
  id: 'mp4-to-wav',
  modulePath: 'module/audio/mp4_to_wav',
  sourceFormat: 'mp4',
  targetFormat: 'wav',
  accept: EXPANDED_AUDIO_META.mp4.accept,
  convert: (file, options, onProgress, signal) =>
    convertExpandedAudio(file, 'mp4', 'wav', options, onProgress, signal),
  View: createAudioConverterView('mp4', 'wav'),
};

export const wavToFlacModule: ConverterModule<ExpandedAudioOptions> = {
  id: 'wav-to-flac',
  modulePath: 'module/audio/wav_to_flac',
  sourceFormat: 'wav',
  targetFormat: 'flac',
  accept: EXPANDED_AUDIO_META.wav.accept,
  convert: (file, options, onProgress, signal) =>
    convertExpandedAudio(file, 'wav', 'flac', options, onProgress, signal),
  View: createAudioConverterView('wav', 'flac'),
};

export const m4aToMp3Module: ConverterModule<ExpandedAudioOptions> = {
  id: 'm4a-to-mp3',
  modulePath: 'module/audio/m4a_to_mp3',
  sourceFormat: 'm4a',
  targetFormat: 'mp3',
  accept: EXPANDED_AUDIO_META.m4a.accept,
  convert: (file, options, onProgress, signal) =>
    convertExpandedAudio(file, 'm4a', 'mp3', options, onProgress, signal),
  View: createAudioConverterView('m4a', 'mp3'),
};

export const m4aToWavModule: ConverterModule<ExpandedAudioOptions> = {
  id: 'm4a-to-wav',
  modulePath: 'module/audio/m4a_to_wav',
  sourceFormat: 'm4a',
  targetFormat: 'wav',
  accept: EXPANDED_AUDIO_META.m4a.accept,
  convert: (file, options, onProgress, signal) =>
    convertExpandedAudio(file, 'm4a', 'wav', options, onProgress, signal),
  View: createAudioConverterView('m4a', 'wav'),
};

export const flacToMp3Module: ConverterModule<ExpandedAudioOptions> = {
  id: 'flac-to-mp3',
  modulePath: 'module/audio/flac_to_mp3',
  sourceFormat: 'flac',
  targetFormat: 'mp3',
  accept: EXPANDED_AUDIO_META.flac.accept,
  convert: (file, options, onProgress, signal) =>
    convertExpandedAudio(file, 'flac', 'mp3', options, onProgress, signal),
  View: createAudioConverterView('flac', 'mp3'),
};

export const flacToWavModule: ConverterModule<ExpandedAudioOptions> = {
  id: 'flac-to-wav',
  modulePath: 'module/audio/flac_to_wav',
  sourceFormat: 'flac',
  targetFormat: 'wav',
  accept: EXPANDED_AUDIO_META.flac.accept,
  convert: (file, options, onProgress, signal) =>
    convertExpandedAudio(file, 'flac', 'wav', options, onProgress, signal),
  View: createAudioConverterView('flac', 'wav'),
};

export const oggToMp3Module: ConverterModule<ExpandedAudioOptions> = {
  id: 'ogg-to-mp3',
  modulePath: 'module/audio/ogg_to_mp3',
  sourceFormat: 'ogg',
  targetFormat: 'mp3',
  accept: EXPANDED_AUDIO_META.ogg.accept,
  convert: (file, options, onProgress, signal) =>
    convertExpandedAudio(file, 'ogg', 'mp3', options, onProgress, signal),
  View: createAudioConverterView('ogg', 'mp3'),
};

export const oggToWavModule: ConverterModule<ExpandedAudioOptions> = {
  id: 'ogg-to-wav',
  modulePath: 'module/audio/ogg_to_wav',
  sourceFormat: 'ogg',
  targetFormat: 'wav',
  accept: EXPANDED_AUDIO_META.ogg.accept,
  convert: (file, options, onProgress, signal) =>
    convertExpandedAudio(file, 'ogg', 'wav', options, onProgress, signal),
  View: createAudioConverterView('ogg', 'wav'),
};
