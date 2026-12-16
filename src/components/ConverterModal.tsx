import { AlertCircle, ArrowRight, Loader2, RefreshCw, X } from 'lucide-preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ConverterItem } from '../data/converters';
import type { ConverterToolId } from '../i18n/types';
import { useI18n } from '../i18n/useI18n';
import {
  getCachedConverterModule,
  loadConverterModule,
  type AnyConverterModule,
} from '../module/registry';
import { ModalConversionContext } from '../module/shared/conversionContext';
import type { ImageToPdfPreset } from '../module/types';
import { ExtensionIcon } from './ExtensionIcon';
import { useAnimatedModalClose } from './useAnimatedModalClose';
import { useBottomSheetDrag } from './useBottomSheetDrag';

export interface ConverterModalProps {
  item: ConverterItem | null;
  preset?: ImageToPdfPreset;
  module?: AnyConverterModule | null;
  loadModule?: (id: ConverterToolId) => Promise<AnyConverterModule | null>;
  triggerEl: HTMLElement | null;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ConverterModal({
  item,
  preset,
  module: propModule,
  loadModule = loadConverterModule,
  triggerEl,
  onClose,
}: ConverterModalProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const dragZoneRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const closeGuardRef = useRef<(() => void) | null>(null);
  const [isConverting, setIsConverting] = useState(false);

  const initialCachedModule =
    propModule ??
    (item && loadModule === loadConverterModule
      ? getCachedConverterModule(item.id)
      : null);

  const [resolvedModule, setResolvedModule] =
    useState<AnyConverterModule | null>(initialCachedModule);
  const [isLoadingModule, setIsLoadingModule] = useState<boolean>(
    Boolean(item && !initialCachedModule),
  );
  const [loadFailed, setLoadFailed] = useState<boolean>(false);
  const [retryNonce, setRetryNonce] = useState<number>(0);

  const isOpen = item !== null;
  const { isClosing, hasEntered, markEntered, startClose, handleDialogAnimationEnd } =
    useAnimatedModalClose(isOpen, dialogRef, onClose);

  useEffect(() => {
    if (!item) {
      setResolvedModule(null);
      setIsLoadingModule(false);
      setLoadFailed(false);
      return;
    }

    if (propModule) {
      setResolvedModule(propModule);
      setIsLoadingModule(false);
      setLoadFailed(false);
      return;
    }

    if (loadModule === loadConverterModule) {
      const cached = getCachedConverterModule(item.id);
      if (cached) {
        setResolvedModule(cached);
        setIsLoadingModule(false);
        setLoadFailed(false);
        return;
      }
    }

    let cancelled = false;
    setResolvedModule(null);
    setLoadFailed(false);
    setIsLoadingModule(true);

    void loadModule(item.id)
      .then((mod) => {
        if (cancelled) return;
        if (!mod) {
          setLoadFailed(true);
          setIsLoadingModule(false);
          return;
        }
        setResolvedModule(mod);
        setIsLoadingModule(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadFailed(true);
        setIsLoadingModule(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item, propModule, loadModule, retryNonce]);

  const requestClose = useCallback(() => {
    if (isConverting && closeGuardRef.current) {
      closeGuardRef.current();
      return;
    }
    startClose();
  }, [isConverting, startClose]);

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

  const coordinator = useMemo(
    () => ({
      setIsConverting,
      registerCloseGuard: (handler: (() => void) | null) => {
        closeGuardRef.current = handler;
      },
      closeModal: startClose,
    }),
    [startClose],
  );

  useEffect(() => {
    if (!isOpen) {
      setIsConverting(false);
    }
  }, [isOpen]);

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
        requestClose();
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
  }, [isOpen, requestClose]);

  if (!item) {
    return null;
  }

  const ModuleView = resolvedModule?.View ?? null;

  return (
    <div
      ref={backdropRef}
      data-testid="converter-modal-backdrop"
      onClick={(event) => {
        if (isConverting || isClosing) return;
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
        aria-labelledby="converter-modal-title"
        data-testid="converter-modal"
        data-sheet-snap={snap}
        onAnimationEnd={handleDialogAnimationEnd}
        style={sheetStyle}
        className={`clay-surface clay-sheet-transition relative flex w-full max-w-lg flex-col overflow-hidden ${sheetLayoutClasses} ${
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
            data-testid="sheet-drag-handle"
            className="flex cursor-grab justify-center pt-3 pb-1.5 active:cursor-grabbing sm:hidden"
          >
            <span className="h-1.5 w-12 rounded-full bg-slate-300/90" />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 pt-1.5 pb-3 sm:px-6 sm:pt-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex shrink-0 items-center gap-1.5">
                {preset?.acceptFormats && preset.acceptFormats.length > 1 ? (
                  preset.acceptFormats.map((fmt) => (
                    <ExtensionIcon
                      key={fmt}
                      format={fmt}
                      size="sm"
                      decorative
                    />
                  ))
                ) : (
                  <ExtensionIcon format={item.sourceFormat} size="md" decorative />
                )}
                <ArrowRight
                  className="h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <ExtensionIcon
                  format={item.targetFormat}
                  size={
                    preset?.acceptFormats && preset.acceptFormats.length > 1
                      ? 'sm'
                      : 'md'
                  }
                  decorative
                />
              </div>

              <h2
                id="converter-modal-title"
                className="truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
              >
                {preset?.titleOverride ?? item.label}
              </h2>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={requestClose}
              aria-label={t.modal.closeAriaLabel}
              className="clay-pill clay-focus flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 sm:h-8 sm:w-8"
            >
              <X className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          data-testid="converter-modal-body"
          className="flex flex-1 flex-col overflow-y-auto px-4 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:px-6 sm:pb-6"
        >
          <div className="my-auto w-full">
            {isLoadingModule ? (
              <div
                role="status"
                aria-live="polite"
                data-testid="converter-loading"
                className="clay-recessed flex flex-col items-center justify-center gap-3 px-6 py-12 text-center"
              >
                <Loader2
                  className="h-6 w-6 animate-spin text-blue-600 motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold text-slate-700">
                  {t.modal.loadingConverter}
                </p>
              </div>
            ) : loadFailed || !ModuleView ? (
              <div
                role="alert"
                data-testid="converter-load-error"
                className="clay-recessed flex flex-col items-center justify-center gap-3 px-6 py-10 text-center"
              >
                <span
                  className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-red-600"
                  aria-hidden="true"
                >
                  <AlertCircle className="h-5 w-5" />
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">
                    {t.modal.loadFailedTitle}
                  </p>
                  <p className="text-xs text-slate-600">
                    {t.modal.loadFailedOffline}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="converter-retry-button"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="clay-pill clay-pill-active clay-focus mt-1 inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-xs font-semibold"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.modal.retryButton}</span>
                </button>
              </div>
            ) : (
              <ModalConversionContext.Provider value={coordinator}>
                <ModuleView
                  key={`${item.id}:${preset?.presetKey ?? 'default'}`}
                  onClose={onClose}
                  preset={preset}
                />
              </ModalConversionContext.Provider>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
