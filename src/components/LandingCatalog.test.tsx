import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { App } from '../App';

describe('Landing page progressive converter disclosure', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = '';
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders Navbar AnyConvert logo, tagline, wide SearchBar, 4 File Types, and Footer initially without converter cards (Christmas theme archived before Dec 22)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 9, 0, 0));

    render(<App />);

    expect(screen.getByAltText('AnyConvert')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'This App is Yours, A Personal Converter',
    );
    expect(screen.queryByTestId('hero-merry-hat')).toBeNull();
    expect(screen.queryByTestId('snow-overlay')).toBeNull();
    expect(screen.getByRole('search')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Quick Search' })).toBeTruthy();

    expect(screen.getByRole('button', { name: /PDF/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /DOCX/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /JPG/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /PNG/i })).toBeTruthy();

    expect(screen.queryByTestId('converter-results-grid')).toBeNull();
    expect(screen.getByText(/100% Client-Side/)).toBeTruthy();

    const footer = screen.getByRole('contentinfo');
    expect(footer.textContent).toContain('V 1.0.2');
    expect(footer.textContent).not.toContain('AnyConvert');
    expect(footer.querySelectorAll('details')).toHaveLength(0);
    expect(screen.getByTestId('footer-faq-button').textContent).toBe('FAQ');
    const githubLink = screen.getByRole('link', { name: /GitHub/i });
    expect(githubLink.getAttribute('href')).toBe('https://github.com/misterzuko');
  });

  it('automatically activates MerryHat and SnowOverlay starting December 22', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 22, 0, 0, 0));

    render(<App />);

    expect(screen.getByTestId('snow-overlay')).toBeTruthy();
    const merryHat = screen.getByTestId('hero-merry-hat') as HTMLImageElement;
    expect(merryHat.getAttribute('aria-hidden')).toBe('true');
    expect(merryHat.className).toContain('-rotate-[37deg]');
    expect(merryHat.className).toContain('z-10');
    expect(merryHat.closest('span')?.className).toContain('leading-none');
  });

  it('reveals matching converters when clicking a file type and toggles off when clicked again', () => {
    render(<App />);

    const pdfButton = screen.getByRole('button', { name: /^PDF$/i });
    fireEvent.click(pdfButton);

    expect(screen.getByTestId('converter-results-grid')).toBeTruthy();
    expect(screen.getByText('PDF to JPG')).toBeTruthy();
    expect(screen.getByText('PDF to PNG')).toBeTruthy();
    expect(screen.getByText('PDF to DOCX')).toBeTruthy();
    expect(screen.getByText('PDF to MD')).toBeTruthy();
    expect(screen.queryByText('DOCX to PDF')).toBeNull();

    // Switch to DOCX
    fireEvent.click(screen.getByRole('button', { name: /^DOCX$/i }));
    expect(screen.getByText('DOCX to PDF')).toBeTruthy();
    expect(screen.getByText('DOCX to MD')).toBeTruthy();
    expect(screen.queryByText('PDF to JPG')).toBeNull();

    // Click DOCX again to collapse
    fireEvent.click(screen.getByRole('button', { name: /^DOCX$/i }));
    expect(screen.queryByTestId('converter-results-grid')).toBeNull();
  });

  it('searches across converters from the centered search bar and supports Reset on empty results', () => {
    render(<App />);

    const input = screen.getByLabelText('Search converter');
    fireEvent.input(input, { target: { value: 'md' } });

    expect(screen.getByText('PDF to MD')).toBeTruthy();
    expect(screen.getByText('DOCX to MD')).toBeTruthy();
    expect(screen.queryByText('JPG to PNG')).toBeNull();

    fireEvent.input(input, { target: { value: 'xlsx' } });
    expect(screen.getByText('XLSX to CSV')).toBeTruthy();
    expect(screen.getByText('XLSX to PDF')).toBeTruthy();
    expect(screen.getByText('CSV to XLSX')).toBeTruthy();

    fireEvent.input(input, { target: { value: 'avif' } });
    expect(screen.getByText('AVIF to PDF')).toBeTruthy();
    expect(screen.getByText('AVIF to JPG')).toBeTruthy();
    expect(screen.getByText('AVIF to PNG')).toBeTruthy();
    expect(screen.getByText('AVIF to WEBP')).toBeTruthy();

    fireEvent.input(input, { target: { value: 'mkv' } });
    expect(screen.getByText('No matching converters')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryByTestId('converter-results-grid')).toBeNull();
  });
});
