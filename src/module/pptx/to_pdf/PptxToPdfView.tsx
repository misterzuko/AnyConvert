import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { convertFilesToPdfWithMerge } from '../../shared/batchUtils';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { isLikelyPptxFile, PPTX_MIME_TYPE } from '../shared/pptxParser';
import {
  convertPptxToPdf,
  type PptxPdfPageSize,
  type PptxPdfQuality,
} from './convert';

export function PptxToPdfView(_props: ConverterModuleViewProps) {
  const { t } = useI18n();
  const [quality, setQuality] = useState<PptxPdfQuality>('high');
  const [pageSize, setPageSize] = useState<PptxPdfPageSize>('auto');

  const qualityOptions: readonly { value: PptxPdfQuality; label: string }[] = [
    { value: 'standard', label: t.converter.qualityStandard },
    { value: 'high', label: t.converter.qualityHigh },
    { value: 'lossless', label: t.converter.qualityLossless },
  ];

  const pageSizeOptions: readonly { value: PptxPdfPageSize; label: string }[] = [
    { value: 'auto', label: t.converter.pageSizeMatchSlide },
    { value: 'a4', label: 'A4' },
    { value: 'letter', label: 'Letter' },
  ];

  return (
    <ConverterShell
      sourceFormat="pptx"
      targetFormat="pdf"
      accept={`.pptx,${PPTX_MIME_TYPE}`}
      extensionsHint=".pptx"
      validateFile={isLikelyPptxFile}
      multiple
      mergeable
      showPageCountBadge
      onConvert={(file, onProgress, signal) =>
        convertPptxToPdf(file, { quality, pageSize }, onProgress, signal)
      }
      onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
        convertFilesToPdfWithMerge(
          files,
          mergeOpts?.merge ?? true,
          (file, prog, sig) =>
            convertPptxToPdf(file, { quality, pageSize }, prog, sig),
          onProgress,
          signal,
        )
      }
      renderOptions={(disabled) => (
        <div className="space-y-3">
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
        </div>
      )}
    />
  );
}
