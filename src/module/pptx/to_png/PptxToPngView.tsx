import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { ScaleSelector } from '../../pdf/shared/ScaleSelector';
import { runSequentialBatch } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { isLikelyPptxFile, PPTX_MIME_TYPE } from '../shared/pptxParser';
import { convertPptxToPng } from './convert';

export function PptxToPngView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [scale, setScale] = useState<number>(2);
  const [transparentBackground, setTransparentBackground] = useState(false);

  return (
    <ConverterShell
      sourceFormat="pptx"
      targetFormat="png"
      accept={`.pptx,${PPTX_MIME_TYPE}`}
      extensionsHint=".pptx"
      validateFile={isLikelyPptxFile}
      multiple
      showPageCountBadge
      onConvert={(file, onProgress, signal) =>
        convertPptxToPng(
          file,
          { scale, transparentBackground },
          onProgress,
          signal,
        )
      }
      onConvertMultiple={(files, onProgress, signal) =>
        runSequentialBatch(
          files,
          'png',
          (file, prog, sig) =>
            convertPptxToPng(
              file,
              { scale, transparentBackground },
              prog,
              sig,
            ),
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
          <ScaleSelector value={scale} disabled={disabled} onChange={setScale} />

          <label className="clay-tile flex h-[38px] cursor-pointer items-center gap-2.5 px-3 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={transparentBackground}
              disabled={disabled}
              onChange={(event) =>
                setTransparentBackground(
                  (event.currentTarget as HTMLInputElement).checked,
                )
              }
              className="clay-focus h-4 w-4 rounded accent-blue-600"
            />
            <span>{t.converter.transparentBgLabel}</span>
          </label>
        </div>
      )}
    />
  );
}
