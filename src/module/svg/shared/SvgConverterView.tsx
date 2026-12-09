import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import type { RasterFormat } from '../../image/shared/imageConverter';
import { ScaleSelector } from '../../pdf/shared/ScaleSelector';
import { runSequentialBatch } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { convertSvgToRaster, isLikelySvgFile } from './svgConverter';

export function createSvgConverterView(targetFormat: RasterFormat) {
  const supportsQuality = targetFormat === 'jpg' || targetFormat === 'webp';
  const supportsTransparency = targetFormat === 'png' || targetFormat === 'webp';

  return function SvgConverterView(_props: ConverterModuleViewProps) {
    const { t } = useI18n();
    const [scale, setScale] = useState<number>(2);
    const [quality, setQuality] = useState<number>(0.92);
    const [transparentBackground, setTransparentBackground] =
      useState<boolean>(true);

    return (
      <ConverterShell
        sourceFormat="svg"
        targetFormat={targetFormat}
        accept=".svg,image/svg+xml"
        extensionsHint=".svg"
        validateFile={isLikelySvgFile}
        multiple
        onConvert={(file, onProgress, signal) =>
          convertSvgToRaster(
            file,
            targetFormat,
            { scale, quality, transparentBackground },
            onProgress,
            signal,
          )
        }
        onConvertMultiple={(files, onProgress, signal) =>
          runSequentialBatch(
            files,
            targetFormat,
            (file, prog, sig) =>
              convertSvgToRaster(
                file,
                targetFormat,
                { scale, quality, transparentBackground },
                prog,
                sig,
              ),
            onProgress,
            signal,
          )
        }
        renderOptions={(disabled) => (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
              <ScaleSelector
                value={scale}
                disabled={disabled}
                onChange={setScale}
              />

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
            </div>

            {supportsTransparency ? (
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={transparentBackground}
                  disabled={disabled}
                  onChange={(event) =>
                    setTransparentBackground(
                      (event.currentTarget as HTMLInputElement).checked,
                    )
                  }
                  className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
                />
                <span>{t.converter.transparentBgLabel}</span>
              </label>
            ) : null}
          </div>
        )}
      />
    );
  };
}
