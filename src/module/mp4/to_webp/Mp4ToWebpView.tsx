import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { isLikelyMp4File } from '../to_mp3/convert';
import {
  convertMp4ToWebp,
  type WebpFps,
  type WebpMaxWidth,
  type WebpOutputMode,
  type WebpQualityPreset,
} from './convert';

const FPS_OPTIONS: readonly WebpFps[] = [5, 10, 15];
const WIDTH_OPTIONS: readonly WebpMaxWidth[] = [320, 480, 640];

export function Mp4ToWebpView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<WebpOutputMode>('animated');
  const [fps, setFps] = useState<WebpFps>(10);
  const [maxWidth, setMaxWidth] = useState<WebpMaxWidth>(480);
  const [quality, setQuality] = useState<WebpQualityPreset>('high');

  return (
    <ConverterShell
      sourceFormat="mp4"
      targetFormat="webp"
      accept=".mp4,.m4v,video/mp4"
      extensionsHint=".mp4"
      validateFile={isLikelyMp4File}
      onConvert={(file, onProgress, signal) =>
        convertMp4ToWebp(
          file,
          { mode, fps, maxWidth, quality },
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <div className="space-y-3">
          <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            <span>{t.converter.webpModeLabel}</span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'animated', label: t.converter.webpModeAnimated },
                  { value: 'poster', label: t.converter.webpModePoster },
                ] as const
              ).map((opt) => {
                const active = mode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => setMode(opt.value)}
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

          {mode === 'animated' ? (
            <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
              <span>{t.converter.fpsLabel}</span>
              <div className="grid grid-cols-3 gap-2">
                {FPS_OPTIONS.map((rate) => {
                  const active = fps === rate;
                  return (
                    <button
                      key={rate}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => setFps(rate)}
                      className={`clay-pill clay-focus h-[38px] cursor-pointer px-2 text-xs font-semibold disabled:opacity-50 ${
                        active ? 'clay-pill-active' : 'text-slate-700'
                      }`}
                    >
                      {rate} FPS
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
              <span>{t.converter.maxWidthLabel}</span>
              <div className="grid grid-cols-3 gap-1.5">
                {WIDTH_OPTIONS.map((w) => {
                  const active = maxWidth === w;
                  return (
                    <button
                      key={w}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => setMaxWidth(w)}
                      className={`clay-pill clay-focus h-[38px] cursor-pointer px-1 text-xs font-semibold disabled:opacity-50 ${
                        active ? 'clay-pill-active' : 'text-slate-700'
                      }`}
                    >
                      {w}px
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
              <span>{t.converter.imageQualityLabel}</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { value: 'standard', label: t.converter.qualityStandard },
                    { value: 'high', label: t.converter.qualityHigh },
                  ] as const
                ).map((opt) => {
                  const active = quality === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => setQuality(opt.value)}
                      className={`clay-pill clay-focus h-[38px] cursor-pointer px-1 text-xs font-semibold disabled:opacity-50 ${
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
        </div>
      )}
    />
  );
}
