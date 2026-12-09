import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import {
  assertTotalBatchSizeLimit,
  runSequentialBatch,
} from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import { MAX_MEDIA_FILE_BYTES } from '../../shared/limits';
import type { ConverterModuleViewProps } from '../../types';
import { isLikelyMp3File } from '../to_mp4/convert';
import {
  convertMp3ToWav,
  type WavBitDepth,
  type WavChannelMode,
} from './convert';

export function Mp3ToWavView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [channelMode, setChannelMode] = useState<WavChannelMode>('original');
  const [bitDepth, setBitDepth] = useState<WavBitDepth>(16);

  return (
    <ConverterShell
      sourceFormat="mp3"
      targetFormat="wav"
      accept=".mp3,audio/mpeg,audio/mp3"
      extensionsHint=".mp3"
      validateFile={isLikelyMp3File}
      multiple
      onConvert={(file, onProgress, signal) =>
        convertMp3ToWav(file, { channelMode, bitDepth }, onProgress, signal)
      }
      onConvertMultiple={(files, onProgress, signal) => {
        assertTotalBatchSizeLimit(files, MAX_MEDIA_FILE_BYTES);
        return runSequentialBatch(
          files,
          'wav',
          (file, prog, sig) =>
            convertMp3ToWav(file, { channelMode, bitDepth }, prog, sig),
          onProgress,
          signal,
        );
      }}
      renderOptions={(disabled) => (
        <div className="space-y-3">
          <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            <span>{t.converter.channelsLabel}</span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'original', label: t.converter.channelsOriginal },
                  { value: 'mono', label: t.converter.channelsMono },
                ] as const
              ).map((opt) => {
                const active = channelMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => setChannelMode(opt.value)}
                    className={`clay-pill clay-focus h-[38px] cursor-pointer px-2 text-xs font-semibold disabled:opacity-50 ${
                      active ? 'clay-pill-active' : 'text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            <span>{t.converter.sampleFormatLabel}</span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 16, label: t.converter.sample16Bit },
                  { value: 32, label: t.converter.sample32Float },
                ] as const
              ).map((opt) => {
                const active = bitDepth === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => setBitDepth(opt.value)}
                    className={`clay-pill clay-focus h-[38px] cursor-pointer px-2 text-xs font-semibold disabled:opacity-50 ${
                      active ? 'clay-pill-active' : 'text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    />
  );
}
