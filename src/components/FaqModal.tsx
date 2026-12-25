import { ChevronDown, HelpCircle, X } from 'lucide-preact';
import { useEffect, useRef } from 'preact/hooks';
import { useI18n } from '../i18n/useI18n';
import { LOCALE_SEO_META } from '../seo/metadata';
import { useAnimatedModalClose } from './useAnimatedModalClose';
import { useBottomSheetDrag } from './useBottomSheetDrag';

export interface FaqModalProps {
  isOpen: boolean;
  triggerEl: HTMLElement | null;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), summary, input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Displays a Light Claymorphism second-layer modal/bottom sheet with localized
 * FAQ items, supported formats, and crawlable language links so the footer
 * itself remains minimal.
 */
export function FaqModal({ isOpen, triggerEl, onClose }: FaqModalProps) {
  const { locale, t } = useI18n();
  const seoMeta = LOCALE_SEO_META[locale];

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

  return (
    <div
      ref={backdropRef}
      data-testid="faq-modal-backdrop"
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
        aria-labelledby="faq-modal-title"
        data-testid="faq-modal"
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
            className="flex cursor-grab justify-center pt-3 pb-1.5 active:cursor-grabbing sm:hidden"
          >
            <span className="h-1.5 w-12 rounded-full bg-slate-300/90" />
          </div>

          <div className="flex items-center justify-between gap-3 px-5 pt-2 pb-3 sm:px-6 sm:pt-6">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100"
                aria-hidden="true"
              >
                <HelpCircle className="h-5 w-5" />
              </span>
              <h2
                id="faq-modal-title"
                className="min-w-0 truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
              >
                {seoMeta.faqHeading}
              </h2>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={startClose}
              aria-label={t.modal.closeAriaLabel}
              className="clay-pill clay-focus flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:text-slate-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:max-h-[70vh] sm:px-6 sm:pb-6">
          <div className="space-y-2.5" data-testid="faq-modal-list">
            {seoMeta.faq.map((item, idx) => (
              <details
                key={item.question}
                open={idx === 0}
                className="group rounded-2xl border border-white/85 bg-white/75 px-4 py-3 text-left transition-colors open:bg-white/95"
              >
                <summary className="clay-focus flex cursor-pointer list-none items-start justify-between gap-2 rounded-lg text-xs font-semibold leading-snug text-slate-800 [&::-webkit-details-marker]:hidden sm:text-sm">
                  <span>{item.question}</span>
                  <ChevronDown
                    className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 group-open:rotate-180 group-open:text-blue-600"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
