import { ArrowRight, X } from 'lucide-preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ConverterItem } from '../data/converters';
import { useI18n } from '../i18n/useI18n';
import { ModalConversionContext } from '../module/shared/conversionContext';
import type { ConverterModule } from '../module/types';
import { ExtensionIcon } from './ExtensionIcon';

export interface ConverterModalProps {
  item: ConverterItem | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  module: ConverterModule<any> | null;
  triggerEl: HTMLElement | null;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ConverterModal({
  item,
  module,
  triggerEl,
  onClose,
}: ConverterModalProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const closeGuardRef = useRef<(() => void) | null>(null);
  const [isConverting, setIsConverting] = useState(false);

  const isOpen = item !== null && module !== null;

  const requestClose = useCallback(() => {
    if (isConverting && closeGuardRef.current) {
      closeGuardRef.current();
      return;
    }
    onClose();
  }, [isConverting, onClose]);

  const coordinator = useMemo(
    () => ({
      setIsConverting,
      registerCloseGuard: (handler: (() => void) | null) => {
        closeGuardRef.current = handler;
      },
      closeModal: onClose,
    }),
    [onClose],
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

  if (!item || !module) {
    return null;
  }

  const ModuleView = module.View;

  return (
    <div
      data-testid="converter-modal-backdrop"
      onClick={(event) => {
        if (isConverting) return;
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="converter-modal-title"
        data-testid="converter-modal"
        className="clay-surface clay-modal-enter relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex shrink-0 items-center gap-2">
              <ExtensionIcon format={item.sourceFormat} size="md" decorative />
              <ArrowRight
                className="h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <ExtensionIcon format={item.targetFormat} size="md" decorative />
            </div>

            <h2
              id="converter-modal-title"
              className="truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
            >
              {item.label}
            </h2>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={requestClose}
            aria-label={t.modal.closeAriaLabel}
            className="clay-pill clay-focus flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 pt-2 pb-5 sm:px-6 sm:pb-6">
          <ModalConversionContext.Provider value={coordinator}>
            <ModuleView key={item.id} onClose={onClose} />
          </ModalConversionContext.Provider>
        </div>
      </div>
    </div>
  );
}
