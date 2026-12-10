import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { convertFilesToTextWithMerge } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { convertMdToTxt, isLikelyMarkdownFile } from './convert';

export function MdToTxtView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [keepLinks, setKeepLinks] = useState<boolean>(false);

  return (
    <ConverterShell
      sourceFormat="md"
      targetFormat="txt"
      accept=".md,.markdown,text/markdown"
      extensionsHint=".md, .markdown"
      validateFile={isLikelyMarkdownFile}
      multiple
      mergeable
      onConvert={(file, onProgress) =>
        convertMdToTxt(file, { keepLinks }, onProgress)
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertFilesToTextWithMerge(
          files,
          'txt',
          'text/plain;charset=utf-8',
          mergeOpts?.merge ?? true,
          '\n\n',
          (file, prog) => convertMdToTxt(file, { keepLinks }, prog),
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={keepLinks}
            disabled={disabled}
            onChange={(event) =>
              setKeepLinks((event.currentTarget as HTMLInputElement).checked)
            }
            className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
          />
          <span>{t.converter.keepLinksLabel}</span>
        </label>
      )}
    />
  );
}
