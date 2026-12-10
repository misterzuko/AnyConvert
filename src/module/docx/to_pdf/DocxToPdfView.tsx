import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { convertFilesToPdfWithMerge } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { isLikelyDocxFile } from '../shared/docxParser';
import {
  convertDocxToPdf,
  type DocxPdfOutputMode,
  type DocxPdfQuality,
  type PdfPageSize,
} from './convert';

export function DocxToPdfView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [outputMode, setOutputMode] = useState<DocxPdfOutputMode>('vector');
  const [quality, setQuality] = useState<DocxPdfQuality>('high');
  const [pageSize, setPageSize] = useState<PdfPageSize>('auto');
  const [preservePageBreaks, setPreservePageBreaks] = useState<boolean>(true);

  const outputModeOptions: readonly { value: DocxPdfOutputMode; label: string }[] = [
    { value: 'vector', label: t.converter.outputModeVector },
    { value: 'visual', label: t.converter.outputModeVisual },
  ];

  const qualityOptions: readonly { value: DocxPdfQuality; label: string }[] = [
    { value: 'standard', label: t.converter.qualityStandard },
    { value: 'high', label: t.converter.qualityHigh },
    { value: 'lossless', label: t.converter.qualityLossless },
  ];

  const pageSizeOptions: readonly { value: PdfPageSize; label: string }[] = [
    { value: 'auto', label: t.converter.pageSizeAuto },
    { value: 'a4', label: 'A4' },
    { value: 'letter', label: 'Letter' },
  ];

  return (
    <ConverterShell
      sourceFormat="docx"
      targetFormat="pdf"
      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      extensionsHint=".docx"
      validateFile={isLikelyDocxFile}
      multiple
      mergeable
      showPageCountBadge
      onConvert={(file, onProgress, signal) =>
        convertDocxToPdf(
          file,
          { outputMode, quality, pageSize, preservePageBreaks },
          onProgress,
          signal,
        )
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertFilesToPdfWithMerge(
          files,
          mergeOpts?.merge ?? true,
          (file, prog, sig) =>
            convertDocxToPdf(
              file,
              { outputMode, quality, pageSize, preservePageBreaks },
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
            <span>{t.converter.outputModeLabel}</span>
            <div className="grid grid-cols-2 gap-2">
              {outputModeOptions.map((opt) => {
                const active = outputMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => setOutputMode(opt.value)}
                    className={`clay-pill clay-focus h-[38px] cursor-pointer px-2 text-xs font-semibold disabled:opacity-50 ${
                      active ? 'clay-pill-active' : 'text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] font-normal text-slate-500">
              {outputMode === 'vector'
                ? t.converter.outputModeVectorHint
                : t.converter.outputModeVisualHint}
            </p>
          </div>

          <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
            <span>{t.converter.renderQualityLabel}</span>
            <div className="grid grid-cols-3 gap-2">
              {qualityOptions.map((opt) => {
                const active = quality === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => setQuality(opt.value)}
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
            <div className="grid grid-cols-3 gap-2">
              {pageSizeOptions.map((opt) => {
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
              checked={preservePageBreaks}
              disabled={disabled}
              onChange={(event) =>
                setPreservePageBreaks(
                  (event.currentTarget as HTMLInputElement).checked,
                )
              }
              className="clay-focus h-4 w-4 cursor-pointer rounded accent-blue-600"
            />
            <span>{t.converter.pageBreaksLabel}</span>
          </label>
        </div>
      )}
    />
  );
}
