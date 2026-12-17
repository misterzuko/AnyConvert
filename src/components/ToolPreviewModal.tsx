import { ArrowRight, X } from 'lucide-preact';
import { useEffect, useRef } from 'preact/hooks';
import type { ConverterItem } from '../data/converters';
import { useI18n } from '../i18n/useI18n';
import { ExtensionIcon } from './ExtensionIcon';

export interface ToolPreviewModalProps {
  item: ConverterItem | null;
  triggerEl: HTMLElement | null;
  onClose: () => void;
}

export function ToolPreviewModal({ item, triggerEl, onClose }: ToolPreviewModalProps) {
  const { t } = useI18n();
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const dismissBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (item) {
      lastTriggerRef.current =
        triggerEl ?? (document.activeElement as HTMLElement | null);
      wasOpenRef.current = true;
      closeBtnRef.current?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      lastTriggerRef.current?.focus();
      lastTriggerRef.current = null;
    }
  }, [item, triggerEl]);

  useEffect(() => {
    if (!item) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key === 'Tab') {
        const focusables = [closeBtnRef.current, dismissBtnRef.current].filter(
          (el): el is HTMLButtonElement => el !== null,
        );
        if (focusables.length < 2) return;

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
  }, [item, onClose]);

  if (!item) {
    return null;
  }

  return (
    <div
      data-testid="tool-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 sm:bg-slate-900/35 sm:backdrop-blur-xs"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tool-preview-title"
        aria-describedby="tool-preview-note"
        className="clay-surface relative w-full max-w-sm p-6 text-center"
      >
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label={t.modal.closeAriaLabel}
          className="clay-pill clay-focus absolute top-4 right-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:text-slate-900"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="mt-2 flex items-center justify-center gap-3.5">
          <ExtensionIcon format={item.sourceFormat} size="lg" />
          <ArrowRight className="h-5 w-5 text-slate-400" aria-hidden="true" />
          <ExtensionIcon format={item.targetFormat} size="lg" />
        </div>

        <h2
          id="tool-preview-title"
          className="mt-5 text-xl font-bold tracking-tight text-slate-900"
        >
          {item.label}
        </h2>

        <span className="mt-2 inline-block rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
          {item.status === 'available' ? t.status.available : t.status.comingSoon}
        </span>

        <p id="tool-preview-note" className="mt-3 text-sm text-slate-600">
          {t.modal.comingSoonNote}
        </p>

        <button
          ref={dismissBtnRef}
          type="button"
          onClick={onClose}
          className="clay-pill clay-pill-active clay-focus mt-6 w-full cursor-pointer rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          {t.modal.dismissButton}
        </button>
      </div>
    </div>
  );
}
