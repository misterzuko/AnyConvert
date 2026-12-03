import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/preact';
import { App } from './App';

describe('AnyConvert App integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = '';
  });

  it('opens the active PDF converter modal with Upload File button and preserves locale across EN/ID toggle', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /^PDF$/i }));
    expect(screen.getByText('PDF to DOCS')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'ID' }));
    expect(document.documentElement.lang).toBe('id');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Aplikasi Ini Milik Anda, Tidak Ada yang Dibagikan...',
    );
    expect(screen.getByText('PDF to DOCS')).toBeTruthy();

    const cardButton = screen.getByRole('button', { name: /PDF to DOCS/i });
    fireEvent.click(cardButton);

    const dialog = screen.getByTestId('converter-modal');
    expect(within(dialog).getByText('PDF to DOCS')).toBeTruthy();
    expect(within(dialog).getByTestId('upload-file-button')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Tutup dialog' }));
    expect(screen.queryByTestId('converter-modal')).toBeNull();
  });

  it('shows localized Coming Soon toast when clicking a coming-soon converter', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'ID' }));
    const searchInput = screen.getByPlaceholderText(
      'Cari konverter atau format...',
    );
    fireEvent.input(searchInput, { target: { value: 'CSV to PDF' } });

    const cardButton = screen.getByRole('button', { name: /CSV to PDF/i });
    fireEvent.click(cardButton);

    const toast = screen.getByTestId('coming-soon-toast');
    expect(within(toast).getByText('CSV to PDF')).toBeTruthy();
    expect(within(toast).getByText('Segera Hadir')).toBeTruthy();

    fireEvent.click(within(toast).getByRole('button', { name: 'Tutup dialog' }));
    expect(screen.queryByTestId('coming-soon-toast')).toBeNull();
  });
});
