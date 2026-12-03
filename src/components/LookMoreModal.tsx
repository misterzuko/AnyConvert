import { Check, X } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  ALL_SOURCE_FILE_TYPES,
  EXTENSION_ASSETS,
  MAX_VISIBLE_FILE_TYPES,
  toggleVisibleCategory,
} from '../data/converters';
import type { SourceCategory } from '../i18n/types';
import { useI18n } from '../i18n/useI18n';
import { ExtensionIcon } from './ExtensionIcon';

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
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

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
        onClose();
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
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const remaining = MAX_VISIBLE_FILE_TYPES - draftCategories.length;
  const isComplete = remaining === 0;
  const countLabel = t.lookMoreModal.selectionCount
    .replace('{count}', String(draftCategories.length))
    .replace('{max}', String(MAX_VISIBLE_FILE_TYPES));
  const hintLabel = isComplete
    ? t.lookMoreModal.replaceHint
    : t.lookMoreModal.selectMoreHint.replace('{remaining}', String(remaining));

  const handleToggleExtension = (format: SourceCategory) => {
    const next = toggleVisibleCategory(draftCategories, format);
    setDraftCategories(next);
    if (next.length === MAX_VISIBLE_FILE_TYPES) {
      onApplyCategories(next);
    }
  };

  return (
    <div
      data-testid="look-more-modal-backdrop"
      onClick={(event) => {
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
        aria-labelledby="look-more-modal-title"
        data-testid="look-more-modal"
        className="clay-surface clay-modal-enter relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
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
            onClick={onClose}
            aria-label={t.modal.closeAriaLabel}
            className="clay-pill clay-focus flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mx-5 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100/80 px-3.5 py-2 text-xs sm:mx-6">
          <span
            data-testid="look-more-count"
            className="font-bold text-slate-800"
          >
            {countLabel}
          </span>
          <span className="text-slate-500">{hintLabel}</span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 overflow-y-auto px-5 pb-4 sm:grid-cols-2 sm:gap-3 sm:px-6">
          {ALL_SOURCE_FILE_TYPES.map((format) => {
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
                className={`clay-focus flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 text-left transition-all ${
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
                <div className="flex min-w-0 items-center gap-3">
                  <ExtensionIcon format={format} size="sm" decorative />
                  <div className="min-w-0">
                    <span className="block text-sm font-bold tracking-wide text-slate-900 uppercase">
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

        <div className="border-t border-slate-200/70 px-5 py-3.5 sm:px-6">
          <button
            type="button"
            disabled={!isComplete}
            onClick={onClose}
            className={`clay-pill clay-focus w-full rounded-xl px-5 py-2.5 text-sm font-semibold ${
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
