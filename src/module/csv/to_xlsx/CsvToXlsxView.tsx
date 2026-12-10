import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { ConverterShell } from '../../shared/ConverterShell';
import {
  type CsvDelimiterOption,
  isLikelyCsvFile,
} from '../../spreadsheet/shared/csvCodec';
import type { ConverterModuleViewProps } from '../../types';
import { convertCsvsToXlsx, convertCsvToXlsx } from './convert';

export function CsvToXlsxView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [delimiter, setDelimiter] = useState<CsvDelimiterOption>('auto');
  const [boldHeader, setBoldHeader] = useState<boolean>(true);
  const [detectTypes, setDetectTypes] = useState<boolean>(true);

  const delimiters: readonly { value: CsvDelimiterOption; label: string }[] = [
    { value: 'auto', label: t.converter.delimiterAuto },
    { value: ',', label: t.converter.delimiterComma },
    { value: ';', label: t.converter.delimiterSemicolon },
    { value: '\t', label: t.converter.delimiterTab },
  ];

  return (
    <ConverterShell
      sourceFormat="csv"
      targetFormat="xlsx"
      accept=".csv,text/csv,application/csv"
      extensionsHint=".csv"
      validateFile={isLikelyCsvFile}
      multiple
      mergeable
      onConvert={(file, onProgress, signal) =>
        convertCsvToXlsx(
          file,
          { delimiter, boldHeader, detectTypes },
          onProgress,
          signal,
        )
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertCsvsToXlsx(
          files,
          {
            delimiter,
            boldHeader,
            detectTypes,
            merge: mergeOpts?.merge ?? true,
          },
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <div className="space-y-3">
          <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            <span>{t.converter.delimiterLabel}</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {delimiters.map((opt) => {
                const active = delimiter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => setDelimiter(opt.value)}
                    className={`clay-pill clay-focus h-[38px] cursor-pointer px-2 text-xs font-semibold disabled:opacity-50 ${
                      active ? 'clay-pill-active' : 'text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={boldHeader}
              disabled={disabled}
              onChange={(event) =>
                setBoldHeader((event.currentTarget as HTMLInputElement).checked)
              }
              className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
            />
            <span>{t.converter.boldHeaderLabel}</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={detectTypes}
              disabled={disabled}
              onChange={(event) =>
                setDetectTypes((event.currentTarget as HTMLInputElement).checked)
              }
              className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
            />
            <span>{t.converter.autoDetectTypesLabel}</span>
          </label>
        </div>
      )}
    />
  );
}
