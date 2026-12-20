import { MoreHorizontal, SlidersHorizontal } from 'lucide-preact';
import { EXTENSION_ASSETS, SOURCE_FILE_TYPES } from '../data/converters';
import type { SourceCategory } from '../i18n/types';
import { useI18n } from '../i18n/useI18n';
import { ExtensionIcon } from './ExtensionIcon';

export interface FileTypeSelectorProps {
  visibleCategories?: readonly SourceCategory[];
  selectedCategory: SourceCategory | null;
  onSelectCategory: (category: SourceCategory | null) => void;
  onMoreClick?: (triggerEl: HTMLElement | null) => void;
}

export function FileTypeSelector({
  visibleCategories = SOURCE_FILE_TYPES,
  selectedCategory,
  onSelectCategory,
  onMoreClick,
}: FileTypeSelectorProps) {
  const { t } = useI18n();
  const activeIndex = selectedCategory
    ? visibleCategories.indexOf(selectedCategory)
    : -1;

  return (
    <div data-nosnippet="" className="mx-auto mt-6 w-full max-w-2xl md:mt-7">
      <div
        role="group"
        aria-label={t.controls.fileTypeGroupLabel}
        className="relative grid w-full grid-cols-5 items-stretch gap-1.5 md:grid-cols-4 md:gap-4"
      >
        {/* Sliding active card indicator for tablet/desktop */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-0 bottom-0 left-0 hidden rounded-[15px] border-2 bg-white transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:block ${
            activeIndex >= 0 ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
          }`}
          style={{
            width: 'calc((100% - 3rem) / 4)',
            transform: `translateX(calc(${Math.max(0, activeIndex)} * (100% + 1rem)))`,
            borderColor: selectedCategory
              ? `color-mix(in srgb, ${EXTENSION_ASSETS[selectedCategory].fg} 38%, transparent)`
              : 'transparent',
            boxShadow: selectedCategory
              ? `0 12px 26px -8px ${EXTENSION_ASSETS[selectedCategory].bg}, var(--shadow-clay-hover)`
              : 'var(--shadow-clay-hover)',
          }}
        />

        {visibleCategories.map((type) => {
          const asset = EXTENSION_ASSETS[type];
          const isSelected = selectedCategory === type;

          return (
            <button
              key={type}
              type="button"
              aria-pressed={isSelected}
              data-file-type={type}
              onClick={() => onSelectCategory(isSelected ? null : type)}
              className={`clay-focus group relative z-10 flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-center transition-colors md:clay-card md:min-h-0 md:flex-col md:gap-3 md:px-4 md:py-4 ${
                isSelected
                  ? 'bg-white shadow-xs md:!border-0 md:!bg-transparent md:!shadow-none md:!transform-none'
                  : 'border-white/80 bg-[#f8fbff] hover:bg-white md:hover:bg-white'
              }`}
              style={{
                borderColor: isSelected
                  ? `color-mix(in srgb, ${asset.fg} 45%, transparent)`
                  : undefined,
              }}
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full md:hidden"
                style={{ backgroundColor: asset.fg }}
              />
              <ExtensionIcon
                format={type}
                size="md"
                decorative
                className="hidden transition-transform duration-200 group-hover:scale-105 md:flex"
              />
              <span
                className="truncate text-[11px] font-bold tracking-wide uppercase transition-colors duration-200 sm:text-xs"
                style={{ color: isSelected ? asset.fg : 'var(--text-primary)' }}
              >
                {t.categories[type]}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          data-file-type="more"
          aria-haspopup="dialog"
          onClick={(event) => onMoreClick?.(event.currentTarget)}
          className="clay-focus relative z-10 flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/80 bg-[#e2eaf4]/80 px-1.5 py-2 text-center text-[11px] font-semibold text-slate-700 transition-colors hover:bg-white hover:text-slate-900 sm:text-xs md:hidden"
        >
          <MoreHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{t.controls.moreFormats}</span>
        </button>
      </div>

      {selectedCategory === null && (
        <div className="mt-4 hidden justify-center md:flex">
          <button
            type="button"
            data-testid="look-more-button"
            aria-haspopup="dialog"
            onClick={(event) => onMoreClick?.(event.currentTarget)}
            className="clay-pill clay-focus inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <SlidersHorizontal
              className="h-3.5 w-3.5 text-blue-600"
              aria-hidden="true"
            />
            <span>{t.controls.lookMore}</span>
          </button>
        </div>
      )}
    </div>
  );
}
