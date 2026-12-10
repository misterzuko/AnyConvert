import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import {
  type ArchiveFormat,
  convertMultipleArchives,
  convertSingleArchive,
  getArchiveFormatMeta,
  isLikelyRarFile,
  isLikelyTarFile,
  isLikelyZipFile,
} from './archiveConverter';

export function createArchiveConverterView(
  sourceFormat: ArchiveFormat,
  targetFormat: ArchiveFormat,
) {
  const sourceMeta = getArchiveFormatMeta(sourceFormat);

  const validateFile =
    sourceFormat === 'zip'
      ? isLikelyZipFile
      : sourceFormat === 'tar'
        ? isLikelyTarFile
        : isLikelyRarFile;

  return function ArchiveConverterView(_props: ConverterModuleViewProps) {
    const { t } = useI18n();
    const [password, setPassword] = useState('');

    const renderOptions =
      sourceFormat === 'rar'
        ? (disabled: boolean) => (
            <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
              <label htmlFor="rar-password-input">
                {t.converter.passwordOptionalLabel}
              </label>
              <input
                id="rar-password-input"
                type="password"
                value={password}
                disabled={disabled}
                placeholder={t.converter.passwordPlaceholder}
                onInput={(event) =>
                  setPassword((event.currentTarget as HTMLInputElement).value)
                }
                className="clay-recessed clay-focus rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 disabled:opacity-50"
              />
            </div>
          )
        : targetFormat === 'rar'
          ? () => (
              <p className="text-xs leading-relaxed text-slate-600">
                {t.converter.rarStoreNotice}
              </p>
            )
          : undefined;

    return (
      <ConverterShell
        sourceFormat={sourceFormat}
        targetFormat={targetFormat}
        accept={sourceMeta.accept}
        extensionsHint={sourceMeta.extensionsHint}
        validateFile={validateFile}
        multiple
        mergeable
        onConvert={(file, onProgress, signal) =>
          convertSingleArchive(
            file,
            sourceFormat,
            targetFormat,
            sourceFormat === 'rar' ? { password } : {},
            onProgress,
            signal,
          )
        }
        onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
          convertMultipleArchives(
            files,
            sourceFormat,
            targetFormat,
            {
              ...(sourceFormat === 'rar' ? { password } : {}),
              merge: mergeOpts?.merge ?? true,
            },
            onProgress,
            signal,
          )
        }
        renderOptions={renderOptions}
      />
    );
  };
}
