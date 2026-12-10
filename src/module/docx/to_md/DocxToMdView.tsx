import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { convertFilesToTextWithMerge } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { isLikelyDocxFile } from '../shared/docxParser';
import { convertDocxToMd } from './convert';

export function DocxToMdView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [includePageDividers, setIncludePageDividers] = useState<boolean>(true);

  return (
    <ConverterShell
      sourceFormat="docx"
      targetFormat="md"
      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      extensionsHint=".docx"
      validateFile={isLikelyDocxFile}
      multiple
      mergeable
      onConvert={(file, onProgress, signal) =>
        convertDocxToMd(file, { includePageDividers }, onProgress, signal)
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertFilesToTextWithMerge(
          files,
          'md',
          'text/markdown;charset=utf-8',
          mergeOpts?.merge ?? true,
          includePageDividers ? '\n\n---\n\n' : '\n\n',
          (file, prog, sig) =>
            convertDocxToMd(file, { includePageDividers }, prog, sig),
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={includePageDividers}
            disabled={disabled}
            onChange={(event) =>
              setIncludePageDividers(
                (event.currentTarget as HTMLInputElement).checked,
              )
            }
            className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
          />
          <span>{t.converter.pageDividersLabel}</span>
        </label>
      )}
    />
  );
}
