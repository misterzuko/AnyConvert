import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { runSequentialBatch } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import {
  type CsvOutputDelimiter,
  isLikelyXlsxFile,
} from '../../spreadsheet/shared/csvCodec';
import type { ConverterModuleViewProps } from '../../types';
import { convertXlsxToCsv } from './convert';

export function XlsxToCsvView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [delimiter, setDelimiter] = useState<CsvOutputDelimiter>(',');
  const [exportAllSheets, setExportAllSheets] = useState<boolean>(true);

  const delimiters: readonly { value: CsvOutputDelimiter; label: string }[] = [
    { value: ',', label: t.converter.delimiterComma },
    { value: ';', label: t.converter.delimiterSemicolon },
    { value: '\t', label: t.converter.delimiterTab },
  ];

  return (
    <ConverterShell
      sourceFormat="xlsx"
      targetFormat="csv"
      accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      extensionsHint=".xlsx"
      validateFile={isLikelyXlsxFile}
      multiple
      onConvert={(file, onProgress, signal) =>
        convertXlsxToCsv(
          file,
          { delimiter, exportAllSheets },
          onProgress,
          signal,
        )
      }
      onConvertMultiple={(files, onProgress, signal) =>
        runSequentialBatch(
          files,
          'csv',
          (file, prog, sig) =>
            convertXlsxToCsv(
              file,
              { delimiter, exportAllSheets },
              prog,
              sig,
            ),
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <div className="space-y-3">
          <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            <span>{t.converter.delimiterLabel}</span>
            <div className="grid grid-cols-3 gap-2">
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

          <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            <span>{t.converter.sheetExportLabel}</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={disabled}
                aria-pressed={exportAllSheets}
                onClick={() => setExportAllSheets(true)}
                className={`clay-pill clay-focus h-[38px] cursor-pointer px-2 text-xs font-semibold disabled:opacity-50 ${
                  exportAllSheets ? 'clay-pill-active' : 'text-slate-700'
                }`}
              >
                {t.converter.sheetAllZip}
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={!exportAllSheets}
                onClick={() => setExportAllSheets(false)}
                className={`clay-pill clay-focus h-[38px] cursor-pointer px-2 text-xs font-semibold disabled:opacity-50 ${
                  !exportAllSheets ? 'clay-pill-active' : 'text-slate-700'
                }`}
              >
                {t.converter.sheetFirstOnly}
              </button>
            </div>
          </div>
        </div>
      )}
    />
  );
}
