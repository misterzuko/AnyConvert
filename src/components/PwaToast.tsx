import {
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  Share,
  WifiOff,
  X,
} from 'lucide-preact';
import { useI18n } from '../i18n/useI18n';
import type { OfflinePrefetchProgress } from '../pwa/offlineCache';

import { formatVersionLabel } from '../pwa/releaseNotes';

export interface PwaToastProps {
  showOfflineToast: boolean;
  onDismissOffline: () => void;
  needRefresh: boolean;
  isUpdating: boolean;
  onUpdateNow: () => void;
  onDismissUpdate: () => void;
  onOpenUpdateModal?: () => void;
  isUpdateModalOpen?: boolean;
  updateVersion?: string | null;
  hasBottomOffset?: boolean;
  showInstallPrompt?: boolean;
  isIosInstallHint?: boolean;
  isInstalling?: boolean;
  isCachingOffline?: boolean;
  cachingProgress?: OfflinePrefetchProgress | null;
  offlineReady?: boolean;
  onInstallApp?: () => void;
  onDismissInstall?: () => void;
  showOfflineReadyToast?: boolean;
  onDismissOfflineReady?: () => void;
}

const BOTTOM_SLOT_CLASSES = [
  'bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:bottom-6',
  'bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:bottom-24',
  'bottom-[calc(10.5rem+env(safe-area-inset-bottom,0px))] sm:bottom-44',
  'bottom-[calc(15.25rem+env(safe-area-inset-bottom,0px))] sm:bottom-64',
] as const;

/**
 * Displays Light Claymorphism status toasts for PWA installation,
 * offline resource readiness, offline mode, and available app updates.
 */
export function PwaToast({
  showOfflineToast,
  onDismissOffline,
  needRefresh,
  isUpdating,
  onUpdateNow,
  onDismissUpdate,
  onOpenUpdateModal,
  isUpdateModalOpen = false,
  updateVersion = null,
  hasBottomOffset = false,
  showInstallPrompt = false,
  isIosInstallHint = false,
  isInstalling = false,
  isCachingOffline = false,
  cachingProgress = null,
  offlineReady = false,
  onInstallApp,
  onDismissInstall,
  showOfflineReadyToast = false,
  onDismissOfflineReady,
}: PwaToastProps) {
  const { t } = useI18n();

  const shouldShowUpdateToast = needRefresh && !isUpdateModalOpen;
  const shouldShowCachingToast =
    isCachingOffline &&
    !showInstallPrompt &&
    !showOfflineToast &&
    !showOfflineReadyToast;
  const shouldShowOfflineReady =
    showOfflineReadyToast &&
    !showInstallPrompt &&
    !showOfflineToast &&
    !shouldShowCachingToast;

  if (
    !showOfflineToast &&
    !shouldShowUpdateToast &&
    !showInstallPrompt &&
    !shouldShowCachingToast &&
    !shouldShowOfflineReady
  ) {
    return null;
  }

  let nextSlot = hasBottomOffset ? 1 : 0;
  const getBottomClass = () => {
    const cls =
      BOTTOM_SLOT_CLASSES[
        Math.min(nextSlot, BOTTOM_SLOT_CLASSES.length - 1)
      ];
    nextSlot += 1;
    return cls;
  };

  const updateBottomClass = shouldShowUpdateToast ? getBottomClass() : '';
  const installBottomClass = showInstallPrompt ? getBottomClass() : '';
  const offlineBottomClass = showOfflineToast ? getBottomClass() : '';
  const cachingBottomClass = shouldShowCachingToast ? getBottomClass() : '';
  const offlineReadyBottomClass = shouldShowOfflineReady ? getBottomClass() : '';

  const installSubtitle = isIosInstallHint
    ? t.pwa.installIosSubtitle
    : isCachingOffline
      ? t.pwa.installSubtitleCaching
      : offlineReady
        ? t.pwa.installSubtitleReady
        : t.pwa.installSubtitle;

  const updateSubtitle = updateVersion
    ? t.pwa.updateAvailableVersionSubtitle.replace(
        '{version}',
        formatVersionLabel(updateVersion),
      )
    : t.pwa.updateAvailableSubtitle;

  return (
    <>
      {shouldShowUpdateToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-update-toast"
          className={`clay-surface clay-toast-enter fixed ${updateBottomClass} left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md items-center justify-between gap-3 px-4 py-3`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600"
              aria-hidden="true"
            >
              <RefreshCw
                className={`h-4 w-4 ${isUpdating ? 'animate-spin' : ''}`}
              />
            </span>
            <div className="min-w-0 text-left">
              <p className="truncate text-sm font-semibold text-slate-900">
                {t.pwa.updateAvailableTitle}
              </p>
              <p className="text-xs font-medium text-slate-500">
                {updateSubtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenUpdateModal ?? onUpdateNow}
              disabled={isUpdating}
              className="clay-focus cursor-pointer rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isUpdating ? t.pwa.updatingButton : t.pwa.updateNowButton}
            </button>
            <button
              type="button"
              onClick={onDismissUpdate}
              aria-label={t.modal.closeAriaLabel}
              className="clay-focus cursor-pointer rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {showInstallPrompt && (
        <div
          role="region"
          aria-label={t.pwa.installTitle}
          data-testid="pwa-install-toast"
          className={`clay-toast-enter fixed ${installBottomClass} left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md items-center justify-between gap-3 rounded-2xl border border-white/85 bg-[#f8fbff]/95 px-4 py-3 shadow-[0_6px_18px_rgba(139,161,189,0.2)] sm:border-white/70 sm:bg-[#f8fbff]/65 sm:shadow-[0_8px_24px_rgba(139,161,189,0.18),inset_0_1px_2px_rgba(255,255,255,0.75)] sm:backdrop-blur-md`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/80 text-slate-600 ring-1 ring-white/80 sm:bg-white/55 sm:ring-white/70"
              aria-hidden="true"
            >
              {isIosInstallHint ? (
                <Share className="h-4 w-4" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0 text-left">
              <p className="truncate text-sm font-semibold text-slate-800">
                {t.pwa.installTitle}
              </p>
              <p className="text-xs font-medium text-slate-500">
                {installSubtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!isIosInstallHint && onInstallApp && (
              <button
                type="button"
                onClick={onInstallApp}
                disabled={isInstalling}
                data-testid="pwa-install-button"
                className="clay-focus cursor-pointer rounded-xl border border-slate-300/70 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-white/90 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60 sm:border-slate-300/60 sm:bg-white/65 sm:backdrop-blur-xs"
              >
                {isInstalling ? t.pwa.installingButton : t.pwa.installButton}
              </button>
            )}
            {onDismissInstall && (
              <button
                type="button"
                onClick={onDismissInstall}
                aria-label={t.modal.closeAriaLabel}
                className="clay-focus cursor-pointer rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-white/55 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {showOfflineToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-offline-toast"
          className={`clay-surface clay-toast-enter fixed ${offlineBottomClass} left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm items-center justify-between gap-3 px-4 py-3`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600"
              aria-hidden="true"
            >
              <WifiOff className="h-4 w-4" />
            </span>
            <div className="min-w-0 text-left">
              <p className="truncate text-sm font-semibold text-slate-900">
                {t.pwa.offlineTitle}
              </p>
              <p className="text-xs font-medium text-slate-500">
                {t.pwa.offlineSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismissOffline}
            aria-label={t.modal.closeAriaLabel}
            className="clay-focus shrink-0 cursor-pointer rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {shouldShowCachingToast && (() => {
        const hasProgress =
          cachingProgress !== null && cachingProgress.total > 0;
        const percent = hasProgress
          ? Math.min(
              100,
              Math.round(
                (cachingProgress.completed / cachingProgress.total) * 100,
              ),
            )
          : 0;
        return (
          <div
            role="status"
            aria-live="polite"
            data-testid="pwa-caching-toast"
            className={`clay-surface clay-toast-enter fixed ${cachingBottomClass} left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm items-center gap-2.5 px-4 py-3`}
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600"
              aria-hidden="true"
            >
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
            </span>
            <div className="min-w-0 flex-1 text-left">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {t.pwa.downloadingResourcesTitle}
                </p>
                {hasProgress && (
                  <span
                    data-testid="pwa-caching-percent"
                    className="shrink-0 text-xs font-semibold tabular-nums text-blue-600"
                  >
                    {percent}%
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-slate-500">
                {t.pwa.installSubtitleCaching}
                {hasProgress
                  ? ` (${cachingProgress.completed}/${cachingProgress.total})`
                  : ''}
              </p>
              {hasProgress && (
                <div
                  className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-blue-600 transition-[width] duration-150 ease-out"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {shouldShowOfflineReady && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-offline-ready-toast"
          className={`clay-surface clay-toast-enter fixed ${offlineReadyBottomClass} left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm items-center justify-between gap-3 px-4 py-3`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"
              aria-hidden="true"
            >
              <CheckCircle2 className="h-4 w-4" />
            </span>
            <div className="min-w-0 text-left">
              <p className="truncate text-sm font-semibold text-slate-900">
                {t.pwa.offlineReadyTitle}
              </p>
              <p className="text-xs font-medium text-slate-500">
                {t.pwa.offlineReadySubtitle}
              </p>
            </div>
          </div>

          {onDismissOfflineReady && (
            <button
              type="button"
              onClick={onDismissOfflineReady}
              aria-label={t.modal.closeAriaLabel}
              className="clay-focus shrink-0 cursor-pointer rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </>
  );
}
