import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { convertMp4ToMp3, isLikelyMp4File, type Mp3Bitrate } from './convert';

const BITRATES: readonly Mp3Bitrate[] = [128, 192, 256, 320];

export function Mp4ToMp3View(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [bitrate, setBitrate] = useState<Mp3Bitrate>(192);

  return (
    <ConverterShell
      sourceFormat="mp4"
      targetFormat="mp3"
      accept=".mp4,.m4v,video/mp4"
      extensionsHint=".mp4"
      validateFile={isLikelyMp4File}
      onConvert={(file, onProgress, signal) =>
        convertMp4ToMp3(file, { bitrate }, onProgress, signal)
      }
      renderOptions={(disabled) => (
        <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
          <span>{t.converter.bitrateLabel}</span>
          <div className="grid grid-cols-4 gap-2">
            {BITRATES.map((rate) => {
              const active = bitrate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  onClick={() => setBitrate(rate)}
                  className={`clay-pill clay-focus h-[38px] cursor-pointer px-2 text-xs font-semibold disabled:opacity-50 ${
                    active ? 'clay-pill-active' : 'text-slate-700'
                  }`}
                >
                  {rate}k
                </button>
              );
            })}
          </div>
        </div>
      )}
    />
  );
}
