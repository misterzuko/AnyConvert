import { createContext } from 'preact';
import type { ComponentChildren } from 'preact';
import { useCallback, useContext, useEffect, useState } from 'preact/hooks';
import { de } from './de';
import { en } from './en';
import { fil } from './fil';
import { hi } from './hi';
import { id } from './id';
import { ja } from './ja';
import { ru } from './ru';
import { zh } from './zh';
import type { Locale, TranslationDictionary } from './types';

export const LOCALE_STORAGE_KEY = 'anyconvert.locale';

const DICTIONARIES: Record<Locale, TranslationDictionary> = {
  en,
  id,
  ru,
  hi,
  fil,
  zh,
  ja,
  de,
};

export function isSupportedLocale(value: unknown): value is Locale {
  return (
    typeof value === 'string' && Object.prototype.hasOwnProperty.call(DICTIONARIES, value)
  );
}

export function readStoredLocale(): Locale {
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return isSupportedLocale(raw) ? raw : 'en';
  } catch {
    return 'en';
  }
}

function writeStoredLocale(locale: Locale): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

export interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: TranslationDictionary;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export interface I18nProviderProps {
  children: ComponentChildren;
  initialLocale?: Locale;
}

export function I18nProvider({ children, initialLocale }: I18nProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(
    () => initialLocale ?? readStoredLocale(),
  );

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    writeStoredLocale(next);
    document.documentElement.lang = next;
  }, []);

  return (
    <I18nContext.Provider
      value={{
        locale,
        setLocale,
        t: DICTIONARIES[locale],
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
