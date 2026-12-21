import {
  Download,
  Globe,
  Monitor,
  Smartphone,
  X,
} from 'lucide-preact';
import { useEffect, useRef } from 'preact/hooks';
import { useI18n } from '../i18n/useI18n';
import { useAnimatedModalClose } from './useAnimatedModalClose';
import { useBottomSheetDrag } from './useBottomSheetDrag';

export interface InstallAppModalProps {
  isOpen: boolean;
  canTriggerNativeInstall: boolean;
  isIosInstallHint: boolean;
  isInstalling: boolean;
  triggerEl: HTMLElement | null;
  onInstallBrowser: () => void;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Displays a Light Claymorphism modal/bottom sheet letting users choose how
 * to install AnyConvert: Browser (active PWA install), Google Play Store
 * (coming soon), or Windows .exe (coming soon).
 */
export function InstallAppModal({
  isOpen,
  canTriggerNativeInstall,
  isIosInstallHint,
  isInstalling,
  triggerEl,
  onInstallBrowser,
  onClose,
}: InstallAppModalProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const dragZoneRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  const { isClosing, hasEntered, markEntered, startClose, handleDialogAnimationEnd } =
    useAnimatedModalClose(isOpen, dialogRef, onClose);

  const { snap, sheetLayoutClasses, sheetStyle } = useBottomSheetDrag({
    isOpen,
    isClosing,
    dialogRef,
    backdropRef,
    dragZoneRef,
    fitContentOnMobile: true,
    onInteractionStart: markEntered,
    onDismiss: startClose,
  });

  useEffect(() => {
    if (isOpen) {
      lastTriggerRef.current =
        triggerEl ?? (document.activeElement as HTMLElement | null);
      wasOpenRef.current = true;
      closeBtnRef.current?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      lastTriggerRef.current?.focus();
      lastTriggerRef.current = null;
    }
  }, [isOpen, triggerEl]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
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
  }, [isOpen, startClose]);

  if (!isOpen) {
    return null;
  }

  const browserSubtitle = isIosInstallHint
    ? t.pwa.installIosSubtitle
    : t.pwa.installBrowserDesc;

  return (
    <div
      ref={backdropRef}
      data-testid="install-app-modal-backdrop"
      onClick={(event) => {
        if (isClosing) return;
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
        aria-labelledby="install-app-modal-title"
        data-testid="install-app-modal"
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
            data-testid="install-sheet-drag-handle"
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
                <Download className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2
                  id="install-app-modal-title"
                  className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
                >
                  {t.pwa.installModalTitle}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                  {t.pwa.installModalSubtitle}
                </p>
              </div>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={startClose}
              aria-label={t.modal.closeAriaLabel}
              className="clay-pill clay-focus flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 sm:h-8 sm:w-8"
            >
              <X className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5 px-5 pt-1 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:px-6 sm:pb-6">
          {/* Option 1: Browser / PWA Install (Active) */}
          <button
            type="button"
            data-testid="install-option-browser"
            onClick={canTriggerNativeInstall ? onInstallBrowser : undefined}
            disabled={isInstalling || (!canTriggerNativeInstall && !isIosInstallHint)}
            aria-disabled={!canTriggerNativeInstall && isIosInstallHint}
            className="clay-focus flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-blue-200/80 bg-white px-3.5 py-3 text-left shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50/40 disabled:cursor-not-allowed disabled:opacity-65"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="clay-tile flex h-10 w-10 shrink-0 items-center justify-center text-blue-600"
                aria-hidden="true"
              >
                <Globe className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">
                  {t.pwa.installBrowserTitle}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  {browserSubtitle}
                </p>
              </div>
            </div>

            {canTriggerNativeInstall && (
              <span className="shrink-0 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white">
                {isInstalling
                  ? t.pwa.installingButton
                  : t.pwa.installBrowserAction}
              </span>
            )}
          </button>

          {/* Option 2: Google Play Store (Coming soon) */}
          <div
            data-testid="install-option-playstore"
            aria-disabled="true"
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/55 px-3.5 py-3 text-left opacity-75"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="clay-tile flex h-10 w-10 shrink-0 items-center justify-center text-emerald-600"
                aria-hidden="true"
              >
                <Smartphone className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-sm font-bold text-slate-800">
                    {t.pwa.installPlayStoreTitle}
                  </p>
                  <span className="inline-flex items-center rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {t.status.comingSoon}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  {t.pwa.installPlayStoreDesc}
                </p>
              </div>
            </div>
          </div>

          {/* Option 3: Windows .exe (Coming soon) */}
          <div
            data-testid="install-option-windows"
            aria-disabled="true"
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/55 px-3.5 py-3 text-left opacity-75"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="clay-tile flex h-10 w-10 shrink-0 items-center justify-center text-slate-600"
                aria-hidden="true"
              >
                <Monitor className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-sm font-bold text-slate-800">
                    {t.pwa.installWindowsTitle}
                  </p>
                  <span className="inline-flex items-center rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {t.status.comingSoon}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  {t.pwa.installWindowsDesc}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
