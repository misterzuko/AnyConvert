import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { runSequentialBatch } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import { convertSvgToIco, isLikelySvgFile } from '../../svg/shared/svgConverter';
import type { ConverterModuleViewProps } from '../../types';
import {
  DEFAULT_ICO_SIZES,
  ICO_AVAILABLE_SIZES,
  convertRasterToIco,
} from './icoEncoder';
import {
  getRasterFormatMeta,
  isLikelyRasterFile,
  type RasterSourceFormat,
} from './imageConverter';

export type IcoSourceFormat = Extract<RasterSourceFormat, 'png' | 'jpg' | 'webp'> | 'svg';

export function createToIcoView(sourceFormat: IcoSourceFormat) {
  const isSvg = sourceFormat === 'svg';
  const accept = isSvg
    ? '.svg,image/svg+xml'
    : getRasterFormatMeta(sourceFormat).accept;
  const extensionsHint = isSvg
    ? '.svg'
    : getRasterFormatMeta(sourceFormat).extensionsHint;
  const validateFile = isSvg
    ? isLikelySvgFile
    : (file: File) => isLikelyRasterFile(file, sourceFormat);

  return function ToIcoView(_props: ConverterModuleViewProps) {
    const { t } = useI18n();
    const [sizes, setSizes] = useState<number[]>([...DEFAULT_ICO_SIZES]);
    const [transparentBackground, setTransparentBackground] =
      useState<boolean>(true);

    const toggleSize = (size: number) => {
      setSizes((prev) => {
        if (prev.includes(size)) {
          if (prev.length <= 1) return prev;
          return prev.filter((item) => item !== size);
        }
        return [...prev, size].sort((a, b) => a - b);
      });
    };

    const runConvert = (
      file: File,
      onProgress?: Parameters<typeof convertRasterToIco>[3],
      signal?: AbortSignal,
    ) => {
      const opts = { sizes, transparentBackground };
      return isSvg
        ? convertSvgToIco(file, opts, onProgress, signal)
        : convertRasterToIco(file, sourceFormat, opts, onProgress, signal);
    };

    return (
      <ConverterShell
        sourceFormat={sourceFormat}
        targetFormat="ico"
        accept={accept}
        extensionsHint={extensionsHint}
        validateFile={validateFile}
        multiple
        onConvert={runConvert}
        onConvertMultiple={(files, onProgress, signal) =>
          runSequentialBatch(files, 'ico', runConvert, onProgress, signal)
        }
        renderOptions={(disabled) => (
          <div className="space-y-3">
            <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
              <span>{t.converter.icoSizesLabel}</span>
              <div className="flex flex-wrap gap-2">
                {ICO_AVAILABLE_SIZES.map((size) => {
                  const active = sizes.includes(size);
                  return (
                    <button
                      key={size}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => toggleSize(size)}
                      className={`clay-pill clay-focus inline-flex h-[34px] cursor-pointer items-center justify-center px-3 text-xs font-semibold disabled:opacity-50 ${
                        active ? 'clay-pill-active' : 'text-slate-700'
                      }`}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] font-normal text-slate-500">
                {t.converter.icoSizesHint}
              </span>
            </div>

            {sourceFormat !== 'jpg' ? (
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
