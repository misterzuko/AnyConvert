import { Flame, ScanLine, Search, X } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  FREQUENT_SHORTCUTS,
  type FrequentShortcut,
} from '../data/frequentShortcuts';
import { useI18n } from '../i18n/useI18n';
import { ExtensionIcon } from './ExtensionIcon';

export interface SearchBarProps {
  query: string;
  onQueryChange: (query: string) => void;
  onSelectShortcut?: (
    shortcut: FrequentShortcut,
    triggerEl: HTMLElement | null,
  ) => void;
}

export function SearchBar({
  query,
  onQueryChange,
  onSelectShortcut,
}: SearchBarProps) {
  const { t } = useI18n();
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isShortcutsOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const root = containerRef.current;
      if (root && !root.contains(event.target as Node)) {
        setIsShortcutsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsShortcutsOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isShortcutsOpen]);

  const handleShortcutClick = (
    shortcut: FrequentShortcut,
    triggerEl: HTMLElement | null,
  ) => {
    setIsShortcutsOpen(false);
    onSelectShortcut?.(shortcut, triggerEl);
  };

  return (
    <div
      ref={containerRef}
      data-nosnippet=""
      className="relative mx-auto w-full max-w-2xl"
    >
      <form
        role="search"
        className="relative z-10"
        onSubmit={(event) => {
          event.preventDefault();
          setIsShortcutsOpen(false);
        }}
      >
        <div className="clay-recessed flex items-center gap-2 rounded-2xl p-1.5 sm:p-2">
          <label htmlFor="converter-search" className="sr-only">
            {t.controls.searchLabel}
          </label>

          <Search
            className="ml-3 h-4 w-4 shrink-0 text-slate-400"
            aria-hidden="true"
          />

          <input
            id="converter-search"
            type="text"
            value={query}
            onInput={(event) => {
              setIsShortcutsOpen(false);
              onQueryChange((event.target as HTMLInputElement).value);
            }}
            placeholder={t.controls.searchPlaceholder}
            className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm text-slate-900 placeholder-slate-500 focus:outline-none"
          />

          {query.length > 0 && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label={t.controls.clearSearchLabel}
              className="clay-focus shrink-0 cursor-pointer rounded-xl p-1.5 text-slate-500 hover:text-slate-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            aria-expanded={isShortcutsOpen}
            aria-controls="frequent-search-panel"
            onClick={() => setIsShortcutsOpen((prev) => !prev)}
            className="clay-pill clay-pill-active clay-focus shrink-0 cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold sm:px-5 sm:text-sm"
          >
            {t.controls.searchAction}
          </button>
        </div>
      </form>

      {isShortcutsOpen && (
        <div
          id="frequent-search-panel"
          data-testid="frequent-search-panel"
          role="region"
          aria-label={t.frequentSearch.title}
          className="clay-surface clay-modal-enter absolute inset-x-0 top-full z-[60] mt-2.5 max-h-[62dvh] overflow-y-auto rounded-2xl p-3 text-left sm:p-4"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-800 uppercase sm:text-[13px]">
              <Flame
                className="h-3.5 w-3.5 shrink-0 text-blue-600"
                aria-hidden="true"
              />
              <span>{t.frequentSearch.title}</span>
            </p>

            <button
              type="button"
              onClick={() => setIsShortcutsOpen(false)}
              aria-label={t.frequentSearch.closeLabel}
              className="clay-pill clay-focus flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:text-slate-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <ul className="grid grid-cols-2 gap-1.5 sm:gap-2">
            {FREQUENT_SHORTCUTS.map((shortcut) => {
              const copy = t.frequentSearch.items[shortcut.id];
              return (
                <li
                  key={shortcut.id}
                  className={shortcut.desktopOnly ? 'hidden sm:block' : undefined}
                >
                  <button
                    type="button"
                    data-testid={`frequent-shortcut-${shortcut.id}`}
                    onClick={(event) =>
                      handleShortcutClick(shortcut, event.currentTarget)
                    }
                    className="clay-pill clay-focus flex min-h-[48px] w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left sm:gap-2.5"
                  >
                    {shortcut.isScanner ? (
                      <span
                        aria-hidden="true"
                        className="clay-tile flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 sm:h-9 sm:w-9"
                      >
                        <ScanLine className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                      </span>
                    ) : (
                      <ExtensionIcon
                        format={shortcut.sourceFormats[0]}
                        size="sm"
                        decorative
                        className="h-8 w-8 p-1.5 sm:h-9 sm:w-9"
                      />
                    )}

                    <span className="min-w-0 flex-1 truncate text-xs font-bold text-slate-900 sm:text-[13px]">
                      {copy.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
