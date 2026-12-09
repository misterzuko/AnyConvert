import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import type { ConverterModuleViewProps } from '../../types';
import { PdfConverterShell } from '../shared/PdfConverterShell';
import { convertPdfsToDocs, convertPdfToDocs } from './convert';

export function PdfToDocsView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [preservePageBreaks, setPreservePageBreaks] = useState(true);

  return (
    <PdfConverterShell
      targetFormat="docx"
      multiple
      mergeable
      onConvert={(file, onProgress, signal) =>
        convertPdfToDocs(file, { preservePageBreaks }, onProgress, signal)
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertPdfsToDocs(
          files,
          { preservePageBreaks, merge: mergeOpts?.merge ?? true },
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <label className="clay-tile flex cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={preservePageBreaks}
            disabled={disabled}
            onChange={(event) =>
              setPreservePageBreaks(
                (event.currentTarget as HTMLInputElement).checked,
              )
            }
            className="clay-focus h-4 w-4 rounded accent-blue-600"
          />
          <span>{t.converter.pageBreaksLabel}</span>
        </label>
      )}
    />
  );
}
