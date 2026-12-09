import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { runSequentialBatch } from '../../shared/batchUtils';
import type { ConverterModuleViewProps } from '../../types';
import { PdfConverterShell } from '../shared/PdfConverterShell';
import { ScaleSelector } from '../shared/ScaleSelector';
import { convertPdfToJpg } from './convert';

export function PdfToJpgView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [scale, setScale] = useState<number>(2);
  const [quality, setQuality] = useState<number>(0.92);

  return (
    <PdfConverterShell
      targetFormat="jpg"
      multiple
      onConvert={(file, onProgress, signal) =>
        convertPdfToJpg(file, { scale, quality }, onProgress, signal)
      }
      onConvertMultiple={(files, onProgress, signal) =>
        runSequentialBatch(
          files,
          'jpg',
          (file, prog, sig) =>
            convertPdfToJpg(file, { scale, quality }, prog, sig),
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
          <ScaleSelector value={scale} disabled={disabled} onChange={setScale} />

          <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            <span className="flex items-center justify-between">
              <span>{t.converter.qualityLabel}</span>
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
                    Number((event.currentTarget as HTMLInputElement).value) /
                      100,
                  )
                }
                className="clay-focus h-1.5 w-full cursor-pointer accent-blue-600 disabled:opacity-50"
              />
            </div>
          </label>
        </div>
      )}
    />
  );
}
