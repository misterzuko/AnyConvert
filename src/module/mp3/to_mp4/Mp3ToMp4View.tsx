import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import {
  convertMp3ToMp4,
  isLikelyMp3File,
  type VideoResolutionPreset,
} from './convert';

export function Mp3ToMp4View(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [resolution, setResolution] = useState<VideoResolutionPreset>('720p');

  return (
    <ConverterShell
      sourceFormat="mp3"
      targetFormat="mp4"
      accept=".mp3,audio/mpeg,audio/mp3"
      extensionsHint=".mp3"
      validateFile={isLikelyMp3File}
      onConvert={(file, onProgress, signal) =>
        convertMp3ToMp4(file, { resolution }, onProgress, signal)
      }
      renderOptions={(disabled) => (
        <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
          <span>{t.converter.resolutionLabel}</span>
          <div className="grid grid-cols-2 gap-2">
            {(['480p', '720p'] as const).map((preset) => {
              const active = resolution === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  onClick={() => setResolution(preset)}
                  className={`clay-pill clay-focus h-[38px] cursor-pointer px-3 text-xs font-semibold disabled:opacity-50 ${
                    active ? 'clay-pill-active' : 'text-slate-700'
                  }`}
                >
                  {preset === '720p' ? 'HD 720p (1280×720)' : 'SD 480p (854×480)'}
                </button>
              );
            })}
          </div>
        </div>
      )}
    />
  );
}
