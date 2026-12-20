import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-preact';
import { useEffect, useRef } from 'preact/hooks';
import { useI18n } from '../i18n/useI18n';
import { formatVersionLabel, type ReleaseNotes } from '../pwa/releaseNotes';
import type {
  UpdateErrorKind,
  UpdateProgress,
  UpdateStage,
} from '../pwa/usePwaStatus';
import { useAnimatedModalClose } from './useAnimatedModalClose';
import { useBottomSheetDrag } from './useBottomSheetDrag';

export interface UpdateModalProps {
  isOpen: boolean;
  currentVersion: string;
  releaseNotes: ReleaseNotes | null;
  updateStage: UpdateStage;
  updateProgress: UpdateProgress | null;
  updateErrorKind: UpdateErrorKind;
  onStartUpdate: () => void;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isActiveUpdateStage(stage: UpdateStage): boolean {
  return (
    stage === 'preparing' ||
    stage === 'downloading' ||
    stage === 'activating' ||
    stage === 'reloading'
  );
}

/**
 * Displays a dedicated What's New layer when a PWA update is available.
 * Shows target version details and changelog highlights first, then switches
 * to a live progress bar only after the user explicitly clicks Update.
 */
export function UpdateModal({
  isOpen,
  currentVersion,
  releaseNotes,
  updateStage,
  updateProgress,
  updateErrorKind,
  onStartUpdate,
  onClose,
}: UpdateModalProps) {
  const { t, locale } = useI18n();
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const dragZoneRef = useRef<HTMLDivElement>(null);
  const primaryBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  const isInProgress = isActiveUpdateStage(updateStage);

  const { isClosing, hasEntered, markEntered, startClose, handleDialogAnimationEnd } =
    useAnimatedModalClose(isOpen, dialogRef, onClose);

  const requestClose = () => {
    if (isInProgress) return;
    startClose();
  };

  const { snap, sheetLayoutClasses, sheetStyle } = useBottomSheetDrag({
    isOpen,
    isClosing,
    dialogRef,
    backdropRef,
    dragZoneRef,
    fitContentOnMobile: true,
    onInteractionStart: markEntered,
    onDismiss: requestClose,
  });

  useEffect(() => {
    if (isOpen) {
      lastTriggerRef.current = document.activeElement as HTMLElement | null;
      wasOpenRef.current = true;
      primaryBtnRef.current?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      lastTriggerRef.current?.focus();
      lastTriggerRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isInProgress) return;
        event.preventDefault();
        startClose();
        return;
      }

      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => {
          if (el.hasAttribute('hidden')) return false;
          const style = window.getComputedStyle(el);
          return style.display !== 'none' && style.visibility !== 'hidden';
        });

        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isInProgress, isOpen, startClose]);

  if (!isOpen) {
    return null;
  }

  const formattedCurrent = formatVersionLabel(currentVersion);
  const formattedTarget = releaseNotes?.version
    ? formatVersionLabel(releaseNotes.version)
    : '';
  const hasVersionTransition =
    Boolean(formattedTarget) &&
    Boolean(formattedCurrent) &&
    formattedTarget !== formattedCurrent;

  const versionBadgeText = hasVersionTransition
    ? t.pwa.updateModalVersionTransition
        .replace('{from}', formattedCurrent)
        .replace('{to}', formattedTarget)
    : formattedTarget
      ? t.pwa.updateModalVersionLabel.replace('{version}', formattedTarget)
      : formattedCurrent
        ? t.pwa.updateModalVersionLabel.replace('{version}', formattedCurrent)
        : '';

  const localizedHighlights =
    releaseNotes?.highlights?.[locale] &&
    releaseNotes.highlights[locale].length > 0
      ? releaseNotes.highlights[locale]
      : releaseNotes?.highlights?.en && releaseNotes.highlights.en.length > 0
        ? releaseNotes.highlights.en
        : [];

  const percent = Math.max(
    0,
    Math.min(100, Math.round(updateProgress?.percent ?? 0)),
  );

  const stageLabel =
    updateStage === 'downloading'
      ? t.pwa.updateStageDownloading
      : updateStage === 'activating'
        ? t.pwa.updateStageActivating
        : updateStage === 'reloading'
          ? t.pwa.updateStageReloading
          : t.pwa.updateStagePreparing;

  const hasAssetCounts =
    updateStage === 'downloading' &&
    typeof updateProgress?.completed === 'number' &&
    typeof updateProgress?.total === 'number' &&
    updateProgress.total > 0;

  return (
    <div
      ref={backdropRef}
      data-testid="update-modal-backdrop"
      onClick={(event) => {
        if (isClosing || isInProgress) return;
        if (event.target === event.currentTarget) {
          startClose();
        }
      }}
      className={`clay-backdrop-transition fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:bg-slate-900/35 sm:p-4 sm:backdrop-blur-xs ${
        isClosing
          ? 'clay-backdrop-exit pointer-events-none'
          : hasEntered
            ? ''
            : 'clay-backdrop-enter'
      }`}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-modal-title"
        data-testid="update-modal"
        data-sheet-snap={snap}
        onAnimationEnd={handleDialogAnimationEnd}
        style={sheetStyle}
        className={`clay-surface clay-sheet-transition relative flex w-full max-w-md flex-col overflow-hidden ${sheetLayoutClasses} ${
          isClosing
            ? 'clay-modal-exit clay-sheet-exit'
            : hasEntered
              ? ''
              : 'clay-modal-enter clay-sheet-enter'
        }`}
      >
        <div
          ref={dragZoneRef}
          className="shrink-0 touch-none select-none sm:touch-auto sm:select-auto"
        >
          <div
            aria-hidden="true"
            data-testid="update-sheet-drag-handle"
            className="flex cursor-grab justify-center pt-3 pb-1.5 active:cursor-grabbing sm:hidden"
          >
            <span className="h-1.5 w-12 rounded-full bg-slate-300/90" />
          </div>

          <div className="flex items-start justify-between gap-3 px-5 pt-2 pb-3 sm:px-6 sm:pt-6">
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100"
                aria-hidden="true"
              >
                {updateStage === 'reloading' ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                ) : isInProgress ? (
                  <RefreshCw className="h-5 w-5 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Sparkles className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-0">
                <h2
                  id="update-modal-title"
                  className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
                >
                  {isInProgress
                    ? t.pwa.updateProgressTitle
                    : t.pwa.updateModalTitle}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                  {t.pwa.updateModalSubtitle}
                </p>
              </div>
            </div>

            {!isInProgress && (
              <button
                type="button"
                onClick={requestClose}
                aria-label={t.modal.closeAriaLabel}
                className="clay-pill clay-focus flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 sm:h-8 sm:w-8"
              >
                <X className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="px-5 pb-5 sm:px-6 sm:pb-6">
          {(versionBadgeText || releaseNotes?.releaseDate) && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              {versionBadgeText && (
                <span
                  data-testid="update-modal-version"
                  className="inline-flex items-center rounded-full border border-blue-200/80 bg-blue-50 px-3 py-1 text-xs font-bold tracking-tight text-blue-700"
                >
                  {versionBadgeText}
                </span>
              )}
              {releaseNotes?.releaseDate && (
                <span className="text-xs font-medium text-slate-400">
                  {t.pwa.updateModalReleasedOn.replace(
                    '{date}',
                    releaseNotes.releaseDate,
                  )}
                </span>
              )}
            </div>
          )}

          {isInProgress ? (
            <div
              data-testid="update-modal-progress"
              role="status"
              aria-live="polite"
              className="clay-recessed rounded-2xl p-4"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {updateStage !== 'reloading' && (
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin text-blue-600 motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  )}
                  <p className="truncate text-xs font-semibold text-slate-700 sm:text-sm">
                    {stageLabel}
                    {hasAssetCounts
                      ? ` (${updateProgress.completed}/${updateProgress.total})`
                      : ''}
                  </p>
                </div>
                <span
                  data-testid="update-modal-percent"
                  className="shrink-0 text-xs font-bold tabular-nums text-blue-600 sm:text-sm"
                >
                  {percent}%
                </span>
              </div>

              <div
                className="h-2.5 w-full overflow-hidden rounded-full bg-white/80"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-label={t.pwa.updateProgressTitle}
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-200 ease-out ${
                    updateStage === 'reloading' ? 'bg-emerald-500' : 'bg-blue-600'
                  }`}
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          ) : (
            <>
              <div className="clay-recessed rounded-2xl p-4">
                <h3 className="text-xs font-bold tracking-wide text-slate-700 uppercase">
                  {t.pwa.updateModalWhatsNewHeading}
                </h3>

                {localizedHighlights.length > 0 ? (
                  <ul
                    data-testid="update-modal-highlights"
                    className="mt-2.5 space-y-2 text-sm leading-relaxed text-slate-600"
                  >
                    {localizedHighlights.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p
                    data-testid="update-modal-fallback-note"
                    className="mt-2 text-sm leading-relaxed text-slate-600"
                  >
                    {t.pwa.updateModalFallbackNote}
                  </p>
                )}
              </div>

              {updateStage === 'error' && (
                <div
                  role="alert"
                  data-testid="update-modal-error"
                  className="mt-3 flex items-start gap-2 rounded-xl border border-red-200/80 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {updateErrorKind === 'offline'
                      ? t.pwa.updateOfflineErrorMessage
                      : t.pwa.updateErrorMessage}
                  </span>
                </div>
              )}

              <div className="mt-5 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={requestClose}
                  className="clay-pill clay-focus cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
                >
                  {t.pwa.updateLaterButton}
                </button>
                <button
                  ref={primaryBtnRef}
                  type="button"
                  onClick={onStartUpdate}
                  data-testid="update-modal-start-button"
                  className="clay-focus inline-flex cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {updateStage === 'error'
                      ? t.pwa.updateModalRetryButton
                      : t.pwa.updateModalStartButton}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
