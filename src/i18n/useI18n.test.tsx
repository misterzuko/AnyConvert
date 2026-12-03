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
      'This App is Yours, Nothing Is Shared...',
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
      'Aplikasi Ini Milik Anda, Tidak Ada yang Dibagikan...',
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
