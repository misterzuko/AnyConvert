import { fireEvent, render, screen, within } from '@testing-library/preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/useI18n';
import { Navbar } from './Navbar';

describe('Navbar language dropdown', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = '';
  });

  it('renders a single language icon trigger and reveals ID and EN options when clicked', () => {
    render(
      <I18nProvider>
        <Navbar />
      </I18nProvider>,
    );

    const trigger = screen.getByTestId('language-menu-button');
    expect(trigger.className).toContain('bg-transparent');
    expect(trigger.className).not.toContain('clay-pill');
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('language-menu-list')).toBeNull();

    fireEvent.click(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const menu = screen.getByTestId('language-menu-list');
    expect(menu.className).toContain('bg-[#f8fbff]/95');
    expect(menu.className).toContain('sm:bg-[#f8fbff]/60');
    expect(menu.className).toContain('sm:backdrop-blur-md');
    expect(menu.className.split(/\s+/)).not.toContain('backdrop-blur-md');

    const items = within(menu).getAllByRole('menuitemradio');
    expect(items).toHaveLength(8);

    const idItem = within(menu).getByRole('menuitemradio', { name: /^ID\b/i });
    const enItem = within(menu).getByRole('menuitemradio', { name: /^EN\b/i });
    const ruItem = within(menu).getByRole('menuitemradio', { name: /^RU\b/i });
    const hiItem = within(menu).getByRole('menuitemradio', { name: /^HI\b/i });
    const filItem = within(menu).getByRole('menuitemradio', { name: /^FIL\b/i });
    const zhItem = within(menu).getByRole('menuitemradio', { name: /^ZH\b/i });
    const jaItem = within(menu).getByRole('menuitemradio', { name: /^JA\b/i });
    const deItem = within(menu).getByRole('menuitemradio', { name: /^DE\b/i });

    for (const item of [idItem, enItem, ruItem, hiItem, filItem, zhItem, jaItem, deItem]) {
      expect(item.querySelector('img')?.getAttribute('src')).toBeTruthy();
      expect(item.textContent?.trim()).toBe('');
    }
    expect(enItem.getAttribute('aria-checked')).toBe('true');
    expect(idItem.getAttribute('aria-checked')).toBe('false');

    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(idItem);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(enItem);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(ruItem);

    fireEvent.click(idItem);
    expect(document.documentElement.lang).toBe('id');
    expect(screen.queryByTestId('language-menu-list')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(trigger);
    const updatedMenu = screen.getByTestId('language-menu-list');
    const updatedIdItem = within(updatedMenu).getByRole('menuitemradio', {
      name: /^ID\b/i,
    });
    expect(updatedIdItem.getAttribute('aria-checked')).toBe('true');
  });

  it('closes the language menu on Escape and outside click', () => {
    render(
      <I18nProvider>
        <Navbar />
      </I18nProvider>,
    );

    const trigger = screen.getByTestId('language-menu-button');
    fireEvent.click(trigger);
    expect(screen.getByTestId('language-menu-list')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('language-menu-list')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    expect(screen.getByTestId('language-menu-list')).toBeTruthy();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByTestId('language-menu-list')).toBeNull();
  });

  it('renders Install App button when canInstallApp is true and triggers onInstallApp', () => {
    const onInstallApp = vi.fn();
    render(
      <I18nProvider>
        <Navbar canInstallApp onInstallApp={onInstallApp} />
      </I18nProvider>,
    );

    const installBtn = screen.getByTestId('navbar-install-button');
    expect(installBtn.textContent).toContain('Install App');
    expect(installBtn.className).toContain('bg-white/85');
    expect(installBtn.className).toContain('sm:bg-white/40');
    expect(installBtn.className).toContain('sm:backdrop-blur-sm');
    expect(installBtn.className.split(/\s+/)).not.toContain('backdrop-blur-sm');
    expect(installBtn.className).not.toContain('clay-pill');
    fireEvent.click(installBtn);
    expect(onInstallApp).toHaveBeenCalledTimes(1);
  });
});
