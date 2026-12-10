import { Image as ImageIcon, ScanLine } from 'lucide-preact';
import { useState } from 'preact/hooks';
import { useI18n } from '../../../i18n/useI18n';
import { ConverterShell } from '../../shared/ConverterShell';
import type { ConverterModuleViewProps } from '../../types';
import { getRasterFormatMeta, isLikelyRasterFile } from './imageConverter';
import {
  convertImagesToPdf,
  type ImagePdfColorMode,
  type ImagePdfPageSize,
  type ImageToPdfSourceFormat,
} from './imageToPdf';

/**
 * Factory creating the modal view for JPG/PNG/AVIF-to-PDF converters.
 */
export function createImageToPdfView(sourceFormat: ImageToPdfSourceFormat) {
  const sourceMeta = getRasterFormatMeta(sourceFormat);

  return function ImageToPdfView(_props: ConverterModuleViewProps) {
    const { t } = useI18n();
    const [colorMode, setColorMode] = useState<ImagePdfColorMode>('normal');
    const [pageSize, setPageSize] = useState<ImagePdfPageSize>('auto');

    const colorModeOptions: readonly {
      value: ImagePdfColorMode;
      label: string;
      icon: typeof ImageIcon;
    }[] = [
      {
        value: 'normal',
        label: t.converter.scanModeNormal,
        icon: ImageIcon,
      },
      {
        value: 'bw-scanner',
        label: t.converter.scanModeBwScanner,
        icon: ScanLine,
      },
    ];

    const pageSizeOptions: readonly {
      value: ImagePdfPageSize;
      label: string;
    }[] = [
      { value: 'auto', label: t.converter.pageSizeMatchImage },
      { value: 'a4', label: 'A4' },
      { value: 'letter', label: 'Letter' },
    ];

    return (
      <ConverterShell
        sourceFormat={sourceFormat}
        targetFormat="pdf"
        accept={sourceMeta.accept}
        extensionsHint={sourceMeta.extensionsHint}
        validateFile={(file) => isLikelyRasterFile(file, sourceFormat)}
        multiple
        mergeable
        showPageCountBadge
        onConvertMultiple={(files, onProgress, signal, mergeOpts) =>
          convertImagesToPdf(
            files,
            sourceFormat,
            { colorMode, pageSize, merge: mergeOpts?.merge ?? true },
            onProgress,
            signal,
          )
        }
        renderOptions={(disabled) => (
          <div className="space-y-3">
            <div className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
              <span>{t.converter.scanModeLabel}</span>
              <div className="grid grid-cols-2 gap-2">
                {colorModeOptions.map((opt) => {
                  const active = colorMode === opt.value;
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => setColorMode(opt.value)}
                      className={`clay-pill clay-focus inline-flex h-[38px] cursor-pointer items-center justify-center gap-1.5 px-2.5 text-xs font-semibold disabled:opacity-50 ${
                        active ? 'clay-pill-active' : 'text-slate-700'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] font-normal text-slate-500">
                {colorMode === 'bw-scanner'
                  ? t.converter.scanModeBwScannerHint
                  : t.converter.scanModeNormalHint}
              </p>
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
  };
}
