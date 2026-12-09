import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { ConverterShell } from '../../shared/ConverterShell';
import {
  type CsvDelimiterOption,
  isLikelyCsvFile,
} from '../../spreadsheet/shared/csvCodec';
import type {
  TablePdfOrientation,
  TablePdfPageSize,
} from '../../spreadsheet/shared/tableToPdf';
import type { ConverterModuleViewProps } from '../../types';
import { convertCsvsToPdf, convertCsvToPdf } from './convert';

export function CsvToPdfView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [delimiter, setDelimiter] = useState<CsvDelimiterOption>('auto');
  const [pageSize, setPageSize] = useState<TablePdfPageSize>('a4');
  const [orientation, setOrientation] = useState<TablePdfOrientation>('auto');
  const [showGridlines, setShowGridlines] = useState<boolean>(true);

  const delimiters: readonly { value: CsvDelimiterOption; label: string }[] = [
    { value: 'auto', label: t.converter.delimiterAuto },
    { value: ',', label: t.converter.delimiterComma },
    { value: ';', label: t.converter.delimiterSemicolon },
    { value: '\t', label: t.converter.delimiterTab },
  ];

  const orientations: readonly { value: TablePdfOrientation; label: string }[] = [
    { value: 'auto', label: t.converter.orientationAuto },
    { value: 'portrait', label: t.converter.orientationPortrait },
    { value: 'landscape', label: t.converter.orientationLandscape },
  ];

  const pageSizes: readonly { value: TablePdfPageSize; label: string }[] = [
    { value: 'a4', label: 'A4' },
    { value: 'letter', label: 'Letter' },
  ];

  return (
    <ConverterShell
      sourceFormat="csv"
      targetFormat="pdf"
      accept=".csv,text/csv,application/csv"
      extensionsHint=".csv"
      validateFile={isLikelyCsvFile}
      multiple
      mergeable
      showPageCountBadge
      onConvert={(file, onProgress, signal) =>
        convertCsvToPdf(
          file,
          { delimiter, pageSize, orientation, showGridlines },
          onProgress,
          signal,
        )
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertCsvsToPdf(
          files,
          {
            delimiter,
            pageSize,
            orientation,
            showGridlines,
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

          <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            <span>{t.converter.orientationLabel}</span>
            <div className="grid grid-cols-3 gap-2">
              {orientations.map((opt) => {
                const active = orientation === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => setOrientation(opt.value)}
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
            <span>{t.converter.pageSizeLabel}</span>
            <div className="grid grid-cols-2 gap-2">
              {pageSizes.map((opt) => {
                const active = pageSize === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => setPageSize(opt.value)}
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
              checked={showGridlines}
              disabled={disabled}
              onChange={(event) =>
                setShowGridlines(
                  (event.currentTarget as HTMLInputElement).checked,
                )
              }
              className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
            />
            <span>{t.converter.gridlinesLabel}</span>
          </label>
        </div>
      )}
    />
  );
}
