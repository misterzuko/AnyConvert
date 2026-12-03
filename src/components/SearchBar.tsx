import { Search, X } from 'lucide-preact';
import { useI18n } from '../i18n/useI18n';

export interface SearchBarProps {
  query: string;
  onQueryChange: (query: string) => void;
}

export function SearchBar({ query, onQueryChange }: SearchBarProps) {
  const { t } = useI18n();

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
      }}
      className="mx-auto w-full max-w-2xl"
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
          onInput={(event) => onQueryChange((event.target as HTMLInputElement).value)}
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
          type="submit"
          className="clay-pill clay-pill-active clay-focus shrink-0 cursor-pointer rounded-xl px-5 py-2 text-xs font-semibold sm:text-sm"
        >
          {t.controls.searchAction}
        </button>
      </div>
    </form>
  );
}
