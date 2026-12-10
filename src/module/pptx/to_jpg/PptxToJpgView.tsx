import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { ScaleSelector } from '../../pdf/shared/ScaleSelector';
import { runSequentialBatch } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { isLikelyPptxFile, PPTX_MIME_TYPE } from '../shared/pptxParser';
import { convertPptxToJpg } from './convert';

export function PptxToJpgView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [scale, setScale] = useState<number>(2);
  const [quality, setQuality] = useState<number>(0.92);

  return (
    <ConverterShell
      sourceFormat="pptx"
      targetFormat="jpg"
      accept={`.pptx,${PPTX_MIME_TYPE}`}
      extensionsHint=".pptx"
      validateFile={isLikelyPptxFile}
      multiple
      showPageCountBadge
      onConvert={(file, onProgress, signal) =>
        convertPptxToJpg(file, { scale, quality }, onProgress, signal)
      }
      onConvertMultiple={(files, onProgress, signal) =>
        runSequentialBatch(
          files,
          'jpg',
          (file, prog, sig) =>
            convertPptxToJpg(file, { scale, quality }, prog, sig),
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
