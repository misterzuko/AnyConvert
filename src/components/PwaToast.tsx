import { RefreshCw, WifiOff, X } from 'lucide-preact';
import { useI18n } from '../i18n/useI18n';

export interface PwaToastProps {
  showOfflineToast: boolean;
  onDismissOffline: () => void;
  needRefresh: boolean;
  isUpdating: boolean;
  onUpdateNow: () => void;
  onDismissUpdate: () => void;
  hasBottomOffset?: boolean;
}

/**
 * Displays Light Claymorphism status toasts for offline mode and available app updates.
 */
export function PwaToast({
  showOfflineToast,
  onDismissOffline,
  needRefresh,
  isUpdating,
  onUpdateNow,
  onDismissUpdate,
  hasBottomOffset = false,
}: PwaToastProps) {
  const { t } = useI18n();

  if (!showOfflineToast && !needRefresh) return null;

  const primaryBottomClass = hasBottomOffset ? 'bottom-24' : 'bottom-6';
  const secondaryBottomClass = hasBottomOffset ? 'bottom-44' : 'bottom-24';

  return (
    <>
      {showOfflineToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-offline-toast"
          className={`clay-surface clay-toast-enter fixed ${
            needRefresh ? secondaryBottomClass : primaryBottomClass
          } left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm items-center justify-between gap-3 px-4 py-3`}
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

      {needRefresh && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-update-toast"
          className={`clay-surface clay-toast-enter fixed ${primaryBottomClass} left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md items-center justify-between gap-3 px-4 py-3`}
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
                {t.pwa.updateAvailableSubtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onUpdateNow}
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
    </>
  );
}
