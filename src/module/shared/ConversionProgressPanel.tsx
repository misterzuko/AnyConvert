import { useEffect, useRef } from 'preact/hooks';
import { AlertTriangle, Loader2, XCircle } from 'lucide-preact';
import { useI18n } from '../../i18n/useI18n';
import type { ConversionProgress } from '../types';
import type { CancelConfirmMode } from './useConversionLifecycle';

export interface ConversionProgressPanelProps {
  progress: ConversionProgress;
  progressText: string;
  cancelConfirmMode: CancelConfirmMode;
  onRequestCancel: () => void;
  onConfirmCancel: () => void;
  onDismissCancel: () => void;
}

/**
 * Shared progress bar with explicit Cancel button and heuristic-guided
 * confirmation prompt (safe-default focus, progress status, soft Claymorphism).
 */
export function ConversionProgressPanel({
  progress,
  progressText,
  cancelConfirmMode,
  onRequestCancel,
  onConfirmCancel,
  onDismissCancel,
}: ConversionProgressPanelProps) {
  const { t } = useI18n();
  const keepButtonRef = useRef<HTMLButtonElement>(null);
  const isConfirmOpen = cancelConfirmMode !== 'none';

  useEffect(() => {
    if (isConfirmOpen) {
      keepButtonRef.current?.focus();
    }
  }, [isConfirmOpen]);

  const confirmBodyText = t.converter.cancelConfirmBody.replace(
    '{percent}',
    String(progress.percent),
  );

  return (
    <div
      data-testid="converter-progress"
      className="clay-recessed space-y-2.5 px-4 py-3.5"
    >
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700">
        <span className="inline-flex min-w-0 items-center gap-2">
          <Loader2
            className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600 motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span className="truncate">{progressText}</span>
        </span>
        <div className="flex shrink-0 items-center gap-2.5">
          <span>{progress.percent}%</span>
          {!isConfirmOpen ? (
            <button
              type="button"
              onClick={onRequestCancel}
              data-testid="cancel-convert-button"
              className="clay-pill clay-focus inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-red-700"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.converter.cancelButton}</span>
            </button>
          ) : null}
        </div>
      </div>

      <div
        role="progressbar"
        aria-label={progressText}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        className="h-2 w-full overflow-hidden rounded-full bg-white/80"
      >
        <div
          className="h-full rounded-full bg-blue-600 transition-all duration-200"
          style={{ width: `${Math.max(4, progress.percent)}%` }}
        />
      </div>

      {isConfirmOpen ? (
        <div
          role="alertdialog"
          aria-labelledby="cancel-confirm-title"
          aria-describedby="cancel-confirm-body"
          data-testid="cancel-confirm-dialog"
          className="clay-tile flex flex-wrap items-center justify-between gap-3 border-amber-200/70 bg-amber-50/60 px-3.5 py-3 text-xs"
        >
          <div className="flex min-w-0 items-start gap-2">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p
                id="cancel-confirm-title"
                className="font-bold text-slate-900"
              >
                {t.converter.cancelConfirmTitle}
              </p>
              <p id="cancel-confirm-body" className="text-slate-600">
                {confirmBodyText}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              ref={keepButtonRef}
              type="button"
              onClick={onDismissCancel}
              data-testid="cancel-confirm-keep"
              className="clay-pill clay-pill-active clay-focus cursor-pointer px-3 py-1.5 text-[11px] font-semibold"
            >
              {t.converter.cancelConfirmNo}
            </button>
            <button
              type="button"
              onClick={onConfirmCancel}
              data-testid="cancel-confirm-abort"
              className="clay-pill clay-pill-danger clay-focus cursor-pointer px-3 py-1.5 text-[11px] font-semibold"
            >
              {t.converter.cancelConfirmYes}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
