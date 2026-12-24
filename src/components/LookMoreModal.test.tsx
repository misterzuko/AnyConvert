import { describe, expect, it, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/preact';
import { App } from '../App';

describe('Look More extension checklist & replacement', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = '';
  });

  it('opens the Look More modal showing all 18 extensions with 4 checked and linked logo images', () => {
    render(<App />);

    const lookMoreBtn = screen.getByTestId('look-more-button');
    expect(lookMoreBtn.textContent).toContain('Look More');

    fireEvent.click(lookMoreBtn);

    const dialog = screen.getByTestId('look-more-modal');
    expect(within(dialog).getByText('All File Extensions')).toBeTruthy();
    expect(within(dialog).queryByTestId('look-more-count')).toBeNull();
    expect(within(dialog).queryByText('4/4 displayed')).toBeNull();
    expect(
      within(dialog).queryByText(
        'Selecting another extension replaces the oldest one.',
      ),
    ).toBeNull();

    expect(within(dialog).getByText('Documents & Text')).toBeTruthy();
    expect(within(dialog).getByText('Configuration & Data')).toBeTruthy();
    expect(within(dialog).getByText('Images & Vector')).toBeTruthy();
    expect(within(dialog).getByText('Audio & Video')).toBeTruthy();
    expect(within(dialog).getByText('Archives')).toBeTruthy();

    const checkboxes = within(dialog).getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(29);

    // Initial 4 checked, remaining 25 unchecked
    for (const fmt of ['pdf', 'docx', 'jpg', 'png']) {
      const opt = dialog.querySelector(`[data-extension-option="${fmt}"]`);
      expect(opt?.getAttribute('aria-checked')).toBe('true');
    }
    for (const fmt of [
      'xlsx',
      'pptx',
      'webp',
      'avif',
      'bmp',
      'tiff',
      'heic',
      'md',
      'txt',
      'csv',
      'epub',
      'json',
      'yaml',
      'xml',
      'svg',
      'mp3',
      'mp4',
      'wav',
      'm4a',
      'flac',
      'ogg',
      'zip',
      'rar',
      'tar',
      '7z',
    ]) {
      const opt = dialog.querySelector(`[data-extension-option="${fmt}"]`);
      expect(opt?.getAttribute('aria-checked')).toBe('false');
      expect(opt?.querySelector('img')).toBeTruthy();
    }

    expect(within(dialog).queryByText('Image soon')).toBeNull();
  });

  it('replaces the oldest displayed extension in 1 click when checking another extension and supports selecting it', async () => {
    render(<App />);

    fireEvent.click(screen.getByTestId('look-more-button'));
    const dialog = screen.getByTestId('look-more-modal');

    // Check WEBP while 4 are active -> replaces PDF (oldest)
    const webpOption = dialog.querySelector(
      '[data-extension-option="webp"]',
    ) as HTMLButtonElement;
    fireEvent.click(webpOption);

    expect(webpOption.getAttribute('aria-checked')).toBe('true');
    expect(
      dialog
        .querySelector('[data-extension-option="pdf"]')
        ?.getAttribute('aria-checked'),
    ).toBe('false');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('look-more-modal')).toBeNull();

    // Main selector now displays DOCX, JPG, PNG, WEBP (max 4, PDF replaced)
    expect(screen.queryByRole('button', { name: /^PDF$/i })).toBeNull();
    expect(screen.getByRole('button', { name: /^DOCX$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^JPG$/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^PNG$/i })).toBeTruthy();

    const webpCard = screen.getByRole('button', { name: /^WEBP$/i });
    fireEvent.click(webpCard);

    expect(screen.getByText('WEBP to PNG')).toBeTruthy();
    expect(screen.getByText('WEBP to JPG')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /WEBP to PNG/i }));
    const modal = screen.getByTestId('converter-modal');
    expect(within(modal).getByText('WEBP to PNG')).toBeTruthy();
    expect(
      await within(modal).findByTestId('upload-file-button', {}, { timeout: 5000 }),
    ).toBeTruthy();
  });

  it('supports unchecking a specific extension and replacing it with MP4', () => {
    render(<App />);

    fireEvent.click(screen.getByTestId('look-more-button'));
    const dialog = screen.getByTestId('look-more-modal');

    // Uncheck PDF -> Done disabled until 4th is chosen
    fireEvent.click(
      dialog.querySelector('[data-extension-option="pdf"]') as HTMLButtonElement,
    );
    const doneBtn = within(dialog).getByRole('button', {
      name: 'Done',
    }) as HTMLButtonElement;
    expect(doneBtn.disabled).toBe(true);

    // Check MP4 -> 4/4, Done enabled, PDF replaced by MP4
    fireEvent.click(
      dialog.querySelector('[data-extension-option="mp4"]') as HTMLButtonElement,
    );
    expect(doneBtn.disabled).toBe(false);
    fireEvent.click(doneBtn);

    expect(screen.queryByRole('button', { name: /^PDF$/i })).toBeNull();
    const mp4Btn = screen.getByRole('button', { name: /^MP4$/i });
    fireEvent.click(mp4Btn);
    expect(screen.getByText('MP4 to MP3')).toBeTruthy();
    expect(screen.getByText('MP4 to WEBP')).toBeTruthy();
  });

  it('localizes Look More button and modal in Indonesian and closes on Escape', () => {
    render(<App />);

    fireEvent.click(screen.getByTestId('language-menu-button'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /ID/i }));
    const lookMoreBtn = screen.getByTestId('look-more-button');
    expect(lookMoreBtn.textContent).toContain('Lihat Lainnya');

    fireEvent.click(lookMoreBtn);
    const dialog = screen.getByTestId('look-more-modal');
    expect(within(dialog).getByText('Semua Ekstensi File')).toBeTruthy();
    expect(within(dialog).getByText('Dokumen & Teks')).toBeTruthy();
    expect(within(dialog).getByText('Gambar & Vektor')).toBeTruthy();
    expect(within(dialog).getByText('Audio & Video')).toBeTruthy();
    expect(within(dialog).getByText('Arsip')).toBeTruthy();
    expect(within(dialog).queryByText('Gambar segera')).toBeNull();
    expect(dialog.querySelector('[data-extension-option="mp3"]')).toBeTruthy();
    expect(dialog.querySelector('[data-extension-option="mp4"]')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('look-more-modal')).toBeNull();
    expect(document.activeElement).toBe(lookMoreBtn);
  });

  it('hides the desktop Look More button when a file type toggle is active and shows it again when deactivated', () => {
    render(<App />);

    expect(screen.getByTestId('look-more-button')).toBeTruthy();

    const pdfBtn = screen.getByRole('button', { name: /^PDF$/i });
    fireEvent.click(pdfBtn);
    expect(screen.queryByTestId('look-more-button')).toBeNull();

    fireEvent.click(pdfBtn);
    expect(screen.getByTestId('look-more-button')).toBeTruthy();
  });
});
