import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { convertFilesToPdfWithMerge } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { isLikelyTxtFile } from '../to_md/convert';
import {
  convertTxtToPdf,
  type TxtPdfFontFamily,
  type TxtPdfFontSize,
  type TxtPdfPageSize,
} from './convert';

const FONT_SIZES: readonly TxtPdfFontSize[] = [10, 11, 12];

export function TxtToPdfView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [pageSize, setPageSize] = useState<TxtPdfPageSize>('a4');
  const [fontFamily, setFontFamily] = useState<TxtPdfFontFamily>('sans');
  const [fontSize, setFontSize] = useState<TxtPdfFontSize>(11);

  return (
    <ConverterShell
      sourceFormat="txt"
      targetFormat="pdf"
      accept=".txt,text/plain"
      extensionsHint=".txt"
      validateFile={isLikelyTxtFile}
      multiple
      mergeable
      showPageCountBadge
      onConvert={(file, onProgress, signal) =>
        convertTxtToPdf(
          file,
          { pageSize, fontFamily, fontSize },
          onProgress,
          signal,
        )
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertFilesToPdfWithMerge(
          files,
          mergeOpts?.merge ?? true,
          (file, prog, sig) =>
            convertTxtToPdf(
              file,
              { pageSize, fontFamily, fontSize },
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
            <span>{t.converter.pageSizeLabel}</span>
            <div className="grid grid-cols-2 gap-2">
              {(['a4', 'letter'] as const).map((size) => {
                const active = pageSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => setPageSize(size)}
                    className={`clay-pill clay-focus h-[38px] cursor-pointer px-2 text-xs font-semibold disabled:opacity-50 ${
                      active ? 'clay-pill-active' : 'text-slate-700'
                    }`}
                  >
                    {size === 'a4' ? 'A4' : 'Letter'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
              <span>{t.converter.fontFamilyLabel}</span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: 'sans', label: t.converter.fontSans },
                    { value: 'mono', label: t.converter.fontMono },
                  ] as const
                ).map((opt) => {
                  const active = fontFamily === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => setFontFamily(opt.value)}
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
              <span>{t.converter.fontSizeLabel}</span>
              <div className="grid grid-cols-3 gap-1.5">
                {FONT_SIZES.map((sz) => {
                  const active = fontSize === sz;
                  return (
                    <button
                      key={sz}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => setFontSize(sz)}
                      className={`clay-pill clay-focus h-[38px] cursor-pointer px-1 text-xs font-semibold disabled:opacity-50 ${
                        active ? 'clay-pill-active' : 'text-slate-700'
                      }`}
                    >
                      {sz}pt
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    />
  );
}
