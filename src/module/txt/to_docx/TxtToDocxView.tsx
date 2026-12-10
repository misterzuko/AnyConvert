import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { isLikelyTxtFile } from '../to_md/convert';
import { convertTxtsToDocx, convertTxtToDocx } from './convert';

export function TxtToDocxView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [detectHeadings, setDetectHeadings] = useState<boolean>(true);
  const [preserveLineBreaks, setPreserveLineBreaks] = useState<boolean>(true);

  return (
    <ConverterShell
      sourceFormat="txt"
      targetFormat="docx"
      accept=".txt,text/plain"
      extensionsHint=".txt"
      validateFile={isLikelyTxtFile}
      multiple
      mergeable
      onConvert={(file, onProgress, signal) =>
        convertTxtToDocx(
          file,
          { detectHeadings, preserveLineBreaks },
          onProgress,
          signal,
        )
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertTxtsToDocx(
          files,
          {
            detectHeadings,
            preserveLineBreaks,
            merge: mergeOpts?.merge ?? true,
          },
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <div className="space-y-2.5">
          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={detectHeadings}
              disabled={disabled}
              onChange={(event) =>
                setDetectHeadings(
                  (event.currentTarget as HTMLInputElement).checked,
                )
              }
              className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
            />
            <span>{t.converter.detectHeadingsLabel}</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={preserveLineBreaks}
              disabled={disabled}
              onChange={(event) =>
                setPreserveLineBreaks(
                  (event.currentTarget as HTMLInputElement).checked,
                )
              }
              className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
            />
            <span>{t.converter.preserveLineBreaksLabel}</span>
          </label>
        </div>
      )}
    />
  );
}
