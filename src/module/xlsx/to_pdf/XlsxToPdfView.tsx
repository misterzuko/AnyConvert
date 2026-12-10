import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { convertFilesToPdfWithMerge } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import { isLikelyXlsxFile } from '../../spreadsheet/shared/csvCodec';
import type {
  TablePdfOrientation,
  TablePdfPageSize,
} from '../../spreadsheet/shared/tableToPdf';
import type { ConverterModuleViewProps } from '../../types';
import { convertXlsxToPdf } from './convert';

export function XlsxToPdfView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [pageSize, setPageSize] = useState<TablePdfPageSize>('a4');
  const [orientation, setOrientation] = useState<TablePdfOrientation>('auto');
  const [showGridlines, setShowGridlines] = useState<boolean>(true);
  const [showSheetTitles, setShowSheetTitles] = useState<boolean>(true);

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
      sourceFormat="xlsx"
      targetFormat="pdf"
      accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      extensionsHint=".xlsx"
      validateFile={isLikelyXlsxFile}
      multiple
      mergeable
      showPageCountBadge
      onConvert={(file, onProgress, signal) =>
        convertXlsxToPdf(
          file,
          { pageSize, orientation, showGridlines, showSheetTitles },
          onProgress,
          signal,
        )
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertFilesToPdfWithMerge(
          files,
          mergeOpts?.merge ?? true,
          (file, prog, sig) =>
            convertXlsxToPdf(
              file,
              { pageSize, orientation, showGridlines, showSheetTitles },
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

          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={showSheetTitles}
              disabled={disabled}
              onChange={(event) =>
                setShowSheetTitles(
                  (event.currentTarget as HTMLInputElement).checked,
                )
              }
              className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
            />
            <span>{t.converter.sheetTitlesLabel}</span>
          </label>
        </div>
      )}
    />
  );
}
