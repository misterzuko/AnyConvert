import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { App } from '../App';

describe('Quick Search button frequently searched shortcuts', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = '';
  });

  it('toggles the Frequently Searched dropdown with logo + title only items and closes on typing or Escape', () => {
    render(<App />);

    expect(screen.queryByTestId('frequent-search-panel')).toBeNull();

    const searchBtn = screen.getByRole('button', { name: 'Quick Search' });
    fireEvent.click(searchBtn);

    const panel = screen.getByTestId('frequent-search-panel');
    expect(panel).toBeTruthy();
    expect(panel.className).toContain('z-[60]');
    expect(screen.getByRole('main').className.split(/\s+/)).not.toContain('z-10');
    expect(screen.getByText('Frequently Searched')).toBeTruthy();
    const scannerBtn = screen.getByTestId('frequent-shortcut-scanner-pdf');
    expect(scannerBtn.textContent).toBe('Scanner');
    expect(scannerBtn.closest('li')?.className ?? '').not.toContain('col-span-2');
    expect(scannerBtn.closest('ul')?.className).toContain('grid-cols-2');

    expect(screen.getByTestId('frequent-shortcut-pdf-to-docs').textContent).toBe(
      'PDF to Word',
    );
    expect(screen.getByTestId('frequent-shortcut-docx-to-pdf').textContent).toBe(
      'Word to PDF',
    );
    expect(screen.getByTestId('frequent-shortcut-xlsx-to-pdf').textContent).toBe(
      'XLSX Document',
    );
    expect(screen.getByTestId('frequent-shortcut-pdf-to-jpg').textContent).toBe(
      'PDF to JPG',
    );
    expect(screen.getByTestId('frequent-shortcut-pptx-to-pdf').textContent).toBe(
      'PPTX to PDF',
    );
    expect(screen.getByTestId('frequent-shortcut-mp4-to-mp3').textContent).toBe(
      'MP4 to MP3',
    );
    expect(
      screen.getByTestId('frequent-shortcut-mp4-to-mp3').closest('li')?.className,
    ).toContain('hidden sm:block');
    expect(screen.getByTestId('frequent-shortcut-png-to-jpg').textContent).toBe(
      'PNG to JPG',
    );
    expect(screen.getByTestId('frequent-shortcut-webp-to-png').textContent).toBe(
      'WEBP to PNG',
    );
    expect(screen.getByTestId('frequent-shortcut-rar-to-zip').textContent).toBe(
      'RAR to ZIP',
    );
    expect(screen.queryByText('Photo to PDF (Color)')).toBeNull();

    // Typing closes the shortcuts dropdown and shows live filtered converters
    const input = screen.getByLabelText('Search converter');
    fireEvent.input(input, { target: { value: 'xlsx documented' } });
    expect(screen.queryByTestId('frequent-search-panel')).toBeNull();
    expect(screen.getByText('XLSX to PDF')).toBeTruthy();

    // Re-open with Quick Search button, then close with Escape
    fireEvent.click(searchBtn);
    expect(screen.getByTestId('frequent-search-panel')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('frequent-search-panel')).toBeNull();
  });

  it('opens Scanner modal titled Scanner with both Normal (Color) and B&W Scanner options + JPG/PNG support', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Quick Search' }));
    fireEvent.click(screen.getByTestId('frequent-shortcut-scanner-pdf'));

    expect(screen.queryByTestId('frequent-search-panel')).toBeNull();

    const dialog = await screen.findByTestId('converter-modal');
    expect(dialog).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Scanner' })).toBeTruthy();

    const fileInput = (await screen.findByTestId(
      'converter-file-input',
      {},
      { timeout: 5000 },
    )) as HTMLInputElement;
    expect(fileInput.accept).toContain('.jpg,.jpeg');
    expect(fileInput.accept).toContain('.png');

    fireEvent.change(fileInput, {
      target: {
        files: [new File(['png'], 'scan.png', { type: 'image/png' })],
      },
    });

    const normalBtn = screen.getByRole('button', { name: 'Normal' });
    const bwBtn = screen.getByRole('button', { name: 'B&W Scanner' });
    const a4Btn = screen.getByRole('button', { name: 'A4' });

    expect(bwBtn.getAttribute('aria-pressed')).toBe('true');
    expect(normalBtn.getAttribute('aria-pressed')).toBe('false');
    expect(a4Btn.getAttribute('aria-pressed')).toBe('true');

    // Can toggle back to Color (Normal) directly inside Scanner
    fireEvent.click(normalBtn);
    expect(normalBtn.getAttribute('aria-pressed')).toBe('true');
    expect(bwBtn.getAttribute('aria-pressed')).toBe('false');
  });

  it('opens XLSX to PDF modal when selecting XLSX Document shortcut', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Quick Search' }));
    fireEvent.click(screen.getByTestId('frequent-shortcut-xlsx-to-pdf'));

    const dialog = await screen.findByTestId('converter-modal');
    expect(dialog).toBeTruthy();
    expect(screen.getByText('XLSX to PDF')).toBeTruthy();
  });
});
