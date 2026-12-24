import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/preact';
import { I18nProvider, LOCALE_STORAGE_KEY, useI18n } from './useI18n';

function LocaleProbe() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="tagline">{t.hero.tagline}</span>
      <button type="button" onClick={() => setLocale('id')}>
        Switch ID
      </button>
      <button type="button" onClick={() => setLocale('en')}>
        Switch EN
      </button>
    </div>
  );
}

describe('useI18n', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = '';
    vi.restoreAllMocks();
  });

  it('defaults to en when storage is empty and syncs document lang', () => {
    render(
      <I18nProvider>
        <LocaleProbe />
      </I18nProvider>,
    );

    expect(screen.getByTestId('locale').textContent).toBe('en');
    expect(screen.getByTestId('tagline').textContent).toBe(
      'This App is Yours, A Personal Converter',
    );
    expect(document.documentElement.lang).toBe('en');
  });

  it('restores saved id preference from localStorage on mount', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'id');

    render(
      <I18nProvider>
        <LocaleProbe />
      </I18nProvider>,
    );

    expect(screen.getByTestId('locale').textContent).toBe('id');
    expect(screen.getByTestId('tagline').textContent).toBe(
      'Aplikasi Ini Milik Anda, Konverter Pribadimu',
    );
    expect(document.documentElement.lang).toBe('id');
  });

  it('toggles between en and id and persists selection', () => {
    render(
      <I18nProvider>
        <LocaleProbe />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByText('Switch ID'));
    expect(screen.getByTestId('locale').textContent).toBe('id');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('id');
    expect(document.documentElement.lang).toBe('id');

    fireEvent.click(screen.getByText('Switch EN'));
    expect(screen.getByTestId('locale').textContent).toBe('en');
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('falls back safely to en when stored locale is invalid', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'fr');

    render(
      <I18nProvider>
        <LocaleProbe />
      </I18nProvider>,
    );

    expect(screen.getByTestId('locale').textContent).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('falls back gracefully when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Blocked storage');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Blocked storage');
    });

    render(
      <I18nProvider>
        <LocaleProbe />
      </I18nProvider>,
    );

    expect(screen.getByTestId('locale').textContent).toBe('en');
    fireEvent.click(screen.getByText('Switch ID'));
    expect(screen.getByTestId('locale').textContent).toBe('id');
    expect(document.documentElement.lang).toBe('id');
  });
});
import { de } from './de';
import { en } from './en';
import { fil } from './fil';
import { hi } from './hi';
import { id } from './id';
import { ja } from './ja';
import { ru } from './ru';
import { zh } from './zh';
import type { Locale, TranslationDictionary } from './types';

function collectLeafEntries(
  obj: Record<string, unknown>,
  prefix = '',
): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      entries.push([path, value]);
    } else if (value && typeof value === 'object') {
      entries.push(...collectLeafEntries(value as Record<string, unknown>, path));
    }
  }
  return entries;
}

function extractPlaceholders(text: string): string[] {
  return [...text.matchAll(/\{[a-zA-Z0-9_]+\}/g)].map((m) => m[0]).sort();
}

const ALL_DICTS: Record<Locale, TranslationDictionary> = {
  en,
  id,
  ru,
  hi,
  fil,
  zh,
  ja,
  de,
};

describe('useI18n new locales', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    document.documentElement.lang = '';
  });

  it('restores all supported locales from localStorage and syncs document lang', () => {
    const locales: Locale[] = ['en', 'id', 'ru', 'hi', 'fil', 'zh', 'ja', 'de'];
    for (const code of locales) {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, code);
      const { unmount } = render(
        <I18nProvider>
          <LocaleProbe />
        </I18nProvider>,
      );

      expect(screen.getByTestId('locale').textContent).toBe(code);
      expect(screen.getByTestId('tagline').textContent).toBe(
        ALL_DICTS[code].hero.tagline,
      );
      expect(document.documentElement.lang).toBe(code);
      unmount();
    }
  });

  it('keeps non-empty strings and exact placeholder parity with en across all dictionaries', () => {
    const enEntries = new Map(
      collectLeafEntries(en as unknown as Record<string, unknown>),
    );

    for (const [code, dict] of Object.entries(ALL_DICTS)) {
      const entries = collectLeafEntries(dict as unknown as Record<string, unknown>);
      expect(entries.length).toBe(enEntries.size);

      for (const [path, value] of entries) {
        expect(value.trim().length, `${code}:${path} should be non-empty`).toBeGreaterThan(0);
        const expected = extractPlaceholders(enEntries.get(path) ?? '');
        const actual = extractPlaceholders(value);
        expect(actual, `${code}:${path} placeholder mismatch`).toEqual(expected);
      }
    }
  });
});
