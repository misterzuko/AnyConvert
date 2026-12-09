import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import type { ConverterModuleViewProps } from '../../types';
import { PdfConverterShell } from '../shared/PdfConverterShell';
import { convertPdfsToMd, convertPdfToMd } from './convert';

export function PdfToMdView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [includePageDividers, setIncludePageDividers] = useState(true);

  return (
    <PdfConverterShell
      targetFormat="md"
      multiple
      mergeable
      onConvert={(file, onProgress, signal) =>
        convertPdfToMd(file, { includePageDividers }, onProgress, signal)
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertPdfsToMd(
          files,
          { includePageDividers, merge: mergeOpts?.merge ?? true },
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <label className="clay-tile flex cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={includePageDividers}
            disabled={disabled}
            onChange={(event) =>
              setIncludePageDividers(
                (event.currentTarget as HTMLInputElement).checked,
              )
            }
            className="clay-focus h-4 w-4 rounded accent-blue-600"
          />
          <span>{t.converter.pageDividersLabel}</span>
        </label>
      )}
    />
  );
}
