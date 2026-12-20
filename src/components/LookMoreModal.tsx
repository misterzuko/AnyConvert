import { Check, X } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  EXTENSION_ASSETS,
  MAX_VISIBLE_FILE_TYPES,
  SOURCE_FILE_TYPE_GROUPS,
  toggleVisibleCategory,
} from '../data/converters';
import type { SourceCategory } from '../i18n/types';
import { useI18n } from '../i18n/useI18n';
import { ExtensionIcon } from './ExtensionIcon';
import { useAnimatedModalClose } from './useAnimatedModalClose';
import { useBottomSheetDrag } from './useBottomSheetDrag';

export interface LookMoreModalProps {
  isOpen: boolean;
  visibleCategories: readonly SourceCategory[];
  triggerEl: HTMLElement | null;
  onApplyCategories: (categories: SourceCategory[]) => void;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function LookMoreModal({
  isOpen,
  visibleCategories,
  triggerEl,
  onApplyCategories,
  onClose,
}: LookMoreModalProps) {
  const { t } = useI18n();
  const [draftCategories, setDraftCategories] = useState<SourceCategory[]>(() => [
    ...visibleCategories,
  ]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const dragZoneRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const { isClosing, hasEntered, markEntered, startClose, handleDialogAnimationEnd } =
    useAnimatedModalClose(isOpen, dialogRef, onClose);
  const { snap, sheetLayoutClasses, sheetStyle } =
    useBottomSheetDrag({
      isOpen,
      isClosing,
      dialogRef,
      backdropRef,
      dragZoneRef,
      onInteractionStart: markEntered,
      onDismiss: startClose,
    });

  useEffect(() => {
    if (isOpen) {
      setDraftCategories([...visibleCategories]);
      lastTriggerRef.current =
        triggerEl ?? (document.activeElement as HTMLElement | null);
      wasOpenRef.current = true;
      closeBtnRef.current?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      lastTriggerRef.current?.focus();
      lastTriggerRef.current = null;
    }
  }, [isOpen, triggerEl, visibleCategories]);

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

  const remaining = MAX_VISIBLE_FILE_TYPES - draftCategories.length;
  const isComplete = remaining === 0;

  const handleToggleExtension = (format: SourceCategory) => {
    const next = toggleVisibleCategory(draftCategories, format);
    setDraftCategories(next);
    if (next.length === MAX_VISIBLE_FILE_TYPES) {
      onApplyCategories(next);
    }
  };

  return (
    <div
      ref={backdropRef}
      data-testid="look-more-modal-backdrop"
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
        aria-labelledby="look-more-modal-title"
        data-testid="look-more-modal"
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

          <div className="flex items-start justify-between gap-3 px-4 pt-1.5 pb-3 sm:px-6 sm:pt-6">
            <div>
              <h2
                id="look-more-modal-title"
                className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
              >
                {t.lookMoreModal.title}
              </h2>
              <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                {t.lookMoreModal.subtitle}
              </p>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={startClose}
              aria-label={t.modal.closeAriaLabel}
              className="clay-pill clay-focus flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 sm:h-8 sm:w-8"
            >
              <X className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 pt-1 pb-4 sm:space-y-5 sm:px-6">
          {SOURCE_FILE_TYPE_GROUPS.map((group) => (
            <section
              key={group.id}
              aria-labelledby={`look-more-group-${group.id}`}
              data-testid={`look-more-group-${group.id}`}
            >
              <h3
                id={`look-more-group-${group.id}`}
                className="mb-2 px-0.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase"
              >
                {t.lookMoreModal.groups[group.id]}
              </h3>

              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                {group.formats.map((format) => {
                  const asset = EXTENSION_ASSETS[format];
                  const isChecked = draftCategories.includes(format);

                  return (
                    <button
                      key={format}
                      type="button"
                      role="checkbox"
                      aria-checked={isChecked}
                      data-extension-option={format}
                      onClick={() => handleToggleExtension(format)}
                      className={`clay-focus flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-2xl border px-2.5 py-2 text-left transition-all sm:gap-3 sm:px-3 sm:py-2.5 ${
                        isChecked
                          ? 'bg-white shadow-sm'
                          : 'border-white/80 bg-white/55 hover:bg-white/90'
                      }`}
                      style={{
                        borderColor: isChecked
                          ? `color-mix(in srgb, ${asset.fg} 42%, transparent)`
                          : undefined,
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                        <ExtensionIcon format={format} size="sm" decorative />
                        <div className="min-w-0">
                          <span className="block truncate text-xs font-bold tracking-wide text-slate-900 uppercase sm:text-sm">
                            {t.categories[format]}
                          </span>
                          {asset.imageComingSoon && (
                            <span className="mt-0.5 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                              {t.lookMoreModal.imageSoonBadge}
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          isChecked
                            ? 'text-white'
                            : 'border-slate-300 bg-slate-100/80 text-transparent'
                        }`}
                        style={
                          isChecked
                            ? { backgroundColor: asset.fg, borderColor: asset.fg }
                            : undefined
                        }
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2.75} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <div className="shrink-0 border-t border-slate-200/70 bg-[var(--surface-clay)] px-4 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:px-6 sm:py-3.5">
          <button
            type="button"
            disabled={!isComplete}
            onClick={startClose}
            className={`clay-pill clay-focus min-h-11 w-full rounded-xl px-5 py-2.5 text-sm font-semibold ${
              isComplete
                ? 'clay-pill-active cursor-pointer'
                : 'cursor-not-allowed opacity-50'
            }`}
          >
            {t.lookMoreModal.doneButton}
          </button>
        </div>
      </div>
    </div>
  );
}
