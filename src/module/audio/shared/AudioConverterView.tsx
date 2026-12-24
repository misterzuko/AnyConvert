import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import type { Mp3Bitrate } from '../../mp4/to_mp3/convert';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import {
  EXPANDED_AUDIO_META,
  type ExpandedAudioSource,
  type ExpandedAudioTarget,
  convertExpandedAudio,
  isLikelyAudioSourceFile,
} from './audioConverter';

const MP3_BITRATES: readonly Mp3Bitrate[] = [128, 192, 320];

export function createAudioConverterView(
  source: ExpandedAudioSource,
  target: ExpandedAudioTarget,
) {
  const meta = EXPANDED_AUDIO_META[source];

  return function AudioConverterView(_props: ConverterModuleViewProps) {
    const { t } = useI18n();
    const [bitrate, setBitrate] = useState<Mp3Bitrate>(192);

    const renderOptions =
      target === 'mp3'
        ? (disabled: boolean) => (
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
              <span>{t.converter.bitrateLabel}</span>
              <select
                value={bitrate}
                disabled={disabled}
                onChange={(event) =>
                  setBitrate(Number((event.currentTarget as HTMLSelectElement).value) as Mp3Bitrate)
                }
                className="clay-recessed clay-focus rounded-xl px-3 py-2 text-xs text-slate-900 disabled:opacity-50"
              >
                {MP3_BITRATES.map((rate) => (
                  <option key={rate} value={rate}>
                    {rate} kbps
                  </option>
                ))}
              </select>
            </label>
          )
        : undefined;

    return (
      <ConverterShell
        sourceFormat={source}
        targetFormat={target}
        accept={meta.accept}
        extensionsHint={meta.extensionsHint}
        validateFile={(file) => isLikelyAudioSourceFile(file, source)}
        onConvert={(file, onProgress, signal) =>
          convertExpandedAudio(file, source, target, { bitrate }, onProgress, signal)
        }
        renderOptions={renderOptions}
      />
    );
  };
}
