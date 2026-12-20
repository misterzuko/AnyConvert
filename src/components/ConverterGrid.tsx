import { SearchX } from 'lucide-preact';
import type { ConverterItem } from '../data/converters';
import { useI18n } from '../i18n/useI18n';
import { ConverterCard } from './ConverterCard';

export interface ConverterGridProps {
  items: readonly ConverterItem[];
  hasActiveSelection: boolean;
  onSelectConverter: (item: ConverterItem, triggerEl: HTMLButtonElement | null) => void;
  onResetFilters: () => void;
}

export function ConverterGrid({
  items,
  hasActiveSelection,
  onSelectConverter,
  onResetFilters,
}: ConverterGridProps) {
  const { t } = useI18n();

  if (!hasActiveSelection) {
    return (
      <p
        data-nosnippet=""
        className="mt-8 text-center text-xs font-medium text-slate-500 sm:text-sm"
      >
        {t.controls.selectFileTypeHint}
      </p>
    );
  }

  if (items.length === 0) {
    return (
      <div className="clay-surface mx-auto mt-8 max-w-md px-6 py-8 text-center">
        <span
          className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-blue-600"
          aria-hidden="true"
        >
          <SearchX className="h-5 w-5" />
        </span>
        <h2 className="text-base font-semibold text-slate-900">
          {t.emptyState.title}
        </h2>
        <button
          type="button"
          onClick={onResetFilters}
          className="clay-pill clay-pill-active clay-focus mt-4 inline-flex cursor-pointer items-center rounded-xl px-4 py-2 text-xs font-semibold"
        >
          {t.emptyState.resetAction}
        </button>
      </div>
    );
  }

  const shouldAnimateCards = items.length <= 8;

  return (
    <div
      data-testid="converter-results-grid"
      className="relative z-10 mt-8 flex flex-wrap justify-center gap-x-3 gap-y-4 sm:gap-x-4 sm:gap-y-6 md:mt-12 md:gap-x-5 md:gap-y-8"
    >
      {items.map((item, index) => (
        <div
          key={item.id}
          className={`clay-grid-item ${
            shouldAnimateCards ? 'clay-card-enter ' : ''
          }w-[calc(50%-0.375rem)] sm:w-[calc(33.333%-0.75rem)] md:w-[calc(25%-0.9375rem)]`}
          style={
            shouldAnimateCards ? { animationDelay: `${index * 45}ms` } : undefined
          }
        >
          <ConverterCard item={item} onSelect={onSelectConverter} />
        </div>
      ))}
    </div>
  );
}
