import { Clock, X } from 'lucide-preact';
import type { ConverterItem } from '../data/converters';
import { useI18n } from '../i18n/useI18n';

export interface ComingSoonToastProps {
  item: ConverterItem | null;
  onDismiss: () => void;
}

export function ComingSoonToast({ item, onDismiss }: ComingSoonToastProps) {
  const { t } = useI18n();

  if (!item) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="coming-soon-toast"
      className="clay-surface clay-toast-enter fixed bottom-[calc(6.5rem+env(safe-area-inset-bottom,0px))] left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm items-center justify-between gap-3 px-4 py-3 sm:bottom-6"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600"
          aria-hidden="true"
        >
          <Clock className="h-4 w-4" />
        </span>
        <div className="min-w-0 text-left">
          <p className="truncate text-sm font-semibold text-slate-900">
            {item.label}
          </p>
          <p className="text-xs font-medium text-slate-500">
            {t.status.comingSoon}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onDismiss}
        aria-label={t.modal.closeAriaLabel}
        className="clay-focus shrink-0 cursor-pointer rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
