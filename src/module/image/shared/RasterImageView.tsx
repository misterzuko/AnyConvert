import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { runSequentialBatch } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import {
  convertRasterImage,
  getRasterFormatMeta,
  isLikelyRasterFile,
  type RasterFormat,
  type RasterSourceFormat,
} from './imageConverter';

const BG_PRESETS = [
  { label: 'White', value: '#ffffff' },
  { label: 'Light', value: '#f8fafc' },
  { label: 'Black', value: '#000000' },
] as const;

export function createRasterImageView(
  sourceFormat: RasterSourceFormat,
  targetFormat: RasterFormat,
) {
  const sourceMeta = getRasterFormatMeta(sourceFormat);
  const supportsQuality =
    targetFormat === 'jpg' ||
    targetFormat === 'webp' ||
    targetFormat === 'avif';
  const supportsBackground =
    targetFormat === 'jpg' && sourceFormat !== 'jpg';

  return function RasterImageView(_props: ConverterModuleViewProps) {
    const { t } = useI18n();
    const [quality, setQuality] = useState<number>(0.92);
    const [backgroundColor, setBackgroundColor] = useState<string>('#ffffff');

    return (
      <ConverterShell
        sourceFormat={sourceFormat}
        targetFormat={targetFormat}
        accept={sourceMeta.accept}
        extensionsHint={sourceMeta.extensionsHint}
        validateFile={(file) => isLikelyRasterFile(file, sourceFormat)}
        multiple
        onConvert={(file, onProgress, signal) =>
          convertRasterImage(
            file,
            sourceFormat,
            targetFormat,
            { quality, backgroundColor },
            onProgress,
            signal,
          )
        }
        onConvertMultiple={(files, onProgress, signal) =>
          runSequentialBatch(
            files,
            targetFormat,
            (file, prog, sig) =>
              convertRasterImage(
                file,
                sourceFormat,
                targetFormat,
                { quality, backgroundColor },
                prog,
                sig,
              ),
            onProgress,
            signal,
          )
        }
        renderOptions={
          supportsQuality || supportsBackground
            ? (disabled) => (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                  {supportsQuality ? (
                    <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                      <span className="flex items-center justify-between">
                        <span>{t.converter.imageQualityLabel}</span>
                        <span className="font-bold text-blue-700">
                          {Math.round(quality * 100)}%
                        </span>
                      </span>
                      <div className="clay-tile flex h-[38px] items-center px-3">
                        <input
                          type="range"
                          min={50}
                          max={100}
                          step={2}
                          value={Math.round(quality * 100)}
                          disabled={disabled}
                          onInput={(event) =>
                            setQuality(
                              Number(
                                (event.currentTarget as HTMLInputElement).value,
                              ) / 100,
                            )
                          }
                          className="clay-focus h-1.5 w-full cursor-pointer accent-blue-600 disabled:opacity-50"
                        />
                      </div>
                    </label>
                  ) : null}

                  {supportsBackground ? (
                    <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                      <span>{t.converter.backgroundColorLabel}</span>
                      <div className="flex items-center gap-2">
                        {BG_PRESETS.map((preset) => {
                          const active = backgroundColor === preset.value;
                          return (
                            <button
                              key={preset.value}
                              type="button"
                              disabled={disabled}
                              aria-pressed={active}
                              onClick={() => setBackgroundColor(preset.value)}
                              className={`clay-pill clay-focus inline-flex h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 px-2.5 text-xs font-semibold disabled:opacity-50 ${
                                active ? 'clay-pill-active' : 'text-slate-700'
                              }`}
                            >
                              <span
                                className="h-3.5 w-3.5 rounded-full border border-slate-300"
                                style={{ backgroundColor: preset.value }}
                                aria-hidden="true"
                              />
                              <span>{preset.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              )
            : undefined
        }
      />
    );
  };
}
