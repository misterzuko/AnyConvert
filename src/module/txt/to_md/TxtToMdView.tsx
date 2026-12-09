import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { convertFilesToTextWithMerge } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { convertTxtToMd, isLikelyTxtFile } from './convert';

export function TxtToMdView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [detectHeadings, setDetectHeadings] = useState<boolean>(true);
  const [detectLists, setDetectLists] = useState<boolean>(true);
  const [autoLinkUrls, setAutoLinkUrls] = useState<boolean>(true);

  return (
    <ConverterShell
      sourceFormat="txt"
      targetFormat="md"
      accept=".txt,text/plain"
      extensionsHint=".txt"
      validateFile={isLikelyTxtFile}
      multiple
      mergeable
      onConvert={(file, onProgress) =>
        convertTxtToMd(
          file,
          { detectHeadings, detectLists, autoLinkUrls },
          onProgress,
        )
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertFilesToTextWithMerge(
          files,
          'md',
          'text/markdown;charset=utf-8',
          mergeOpts?.merge ?? true,
          '\n\n---\n\n',
          (file, prog) =>
            convertTxtToMd(
              file,
              { detectHeadings, detectLists, autoLinkUrls },
              prog,
            ),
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
              checked={detectLists}
              disabled={disabled}
              onChange={(event) =>
                setDetectLists(
                  (event.currentTarget as HTMLInputElement).checked,
                )
              }
              className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
            />
            <span>{t.converter.detectListsLabel}</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={autoLinkUrls}
              disabled={disabled}
              onChange={(event) =>
                setAutoLinkUrls(
                  (event.currentTarget as HTMLInputElement).checked,
                )
              }
              className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
            />
            <span>{t.converter.autoLinkUrlsLabel}</span>
          </label>
        </div>
      )}
    />
  );
}
