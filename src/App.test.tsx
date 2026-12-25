import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/preact';
import { App } from './App';
import { clearConverterModuleCache } from './module/registry';

describe('AnyConvert App integration', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
    document.documentElement.lang = '';
    clearConverterModuleCache();
  });

  it('opens the active PDF converter modal with Upload File button and preserves locale across EN/ID toggle', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /^PDF$/i }));
    expect(screen.getByText('PDF to DOCX')).toBeTruthy();

    fireEvent.click(screen.getByTestId('language-menu-button'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /ID/i }));
    expect(document.documentElement.lang).toBe('id');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Aplikasi Ini Milik Anda, Konverter Pribadimu',
    );
    expect(screen.getByText('PDF to DOCX')).toBeTruthy();

    const cardButton = screen.getByRole('button', { name: /PDF to DOCX/i });
    fireEvent.click(cardButton);

    const dialog = screen.getByTestId('converter-modal');
    expect(within(dialog).getByText('PDF to DOCX')).toBeTruthy();
    expect(
      await within(dialog).findByTestId('upload-file-button', {}, { timeout: 5000 }),
    ).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Tutup dialog' }));
    expect(screen.queryByTestId('converter-modal')).toBeNull();
  });

  it('opens the active ZIP to RAR converter modal when searching and clicking ZIP to RAR', async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId('language-menu-button'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /ID/i }));
    const searchInput = screen.getByPlaceholderText(
      'Cari konverter atau format...',
    );
    fireEvent.input(searchInput, { target: { value: 'ZIP to RAR' } });

    const cardButton = screen.getByRole('button', { name: /ZIP to RAR/i });
    fireEvent.click(cardButton);

    const dialog = screen.getByTestId('converter-modal');
    expect(within(dialog).getByText('ZIP to RAR')).toBeTruthy();
    expect(
      await within(dialog).findByTestId('upload-file-button', {}, { timeout: 5000 }),
    ).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Tutup dialog' }));
    expect(screen.queryByTestId('converter-modal')).toBeNull();
  });

  it('persists selected main bar extensions to localStorage and restores them on remount', () => {
    const { unmount } = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Look More/i }));
    const dialog = screen.getByRole('dialog');
    const webpOption = dialog.querySelector('[data-extension-option="webp"]') as HTMLButtonElement;
    fireEvent.click(webpOption);
    fireEvent.click(within(dialog).getByRole('button', { name: /Done/i }));

    expect(screen.getByRole('button', { name: /^WEBP$/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^PDF$/i })).toBeNull();
    expect(window.localStorage.getItem('anyconvert.visibleCategories')).toBe(
      JSON.stringify(['docx', 'jpg', 'png', 'webp']),
    );

    unmount();
    render(<App />);

    expect(screen.getByRole('button', { name: /^WEBP$/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^PDF$/i })).toBeNull();
  });

  it('falls back to default extensions when localStorage contains invalid data', () => {
    window.localStorage.setItem('anyconvert.visibleCategories', 'not-valid-json');
    render(<App />);

    expect(screen.getByRole('button', { name: /^PDF$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^DOCX$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^JPG$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^PNG$/i })).toBeTruthy();
  });
});
