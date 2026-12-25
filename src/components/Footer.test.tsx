import { fireEvent, render, screen } from '@testing-library/preact';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/useI18n';
import { getCurrentAppVersion } from '../pwa/releaseNotes';
import { Footer } from './Footer';

describe('Footer', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
  });

  it('stays in normal document flow on mobile and desktop with safe-area bottom padding', () => {
    render(
      <I18nProvider>
        <Footer />
      </I18nProvider>,
    );

    const footer = screen.getByRole('contentinfo');
    const classes = footer.className.split(/\s+/);

    expect(classes).not.toContain('fixed');
    expect(classes).not.toContain('bottom-0');
    expect(classes).toContain('mt-auto');
    expect(classes).toContain('border-slate-300/60');
    expect(classes).toContain('bg-transparent');
    expect(footer.className).toContain('env(safe-area-inset-bottom');
  });

  it('keeps footer minimal and opens second-layer FAQ modal on click', () => {
    window.localStorage.setItem('anyconvert.locale', 'id');

    render(
      <I18nProvider>
        <Footer />
      </I18nProvider>,
    );

    const footer = screen.getByRole('contentinfo');
    expect(
      screen.getByText('100% Sisi Klien · Diproses lokal di browser Anda'),
    ).toBeTruthy();
    expect(footer.querySelectorAll('details')).toHaveLength(0);
    expect(screen.queryByTestId('faq-modal')).toBeNull();

    const privacyLink = screen.getByTestId('footer-privacy-policy-link');
    expect(privacyLink.textContent).toBe('Kebijakan Privasi');
    expect(privacyLink.getAttribute('href')).toBe('/privacy-policy.html');
    expect(screen.getByTestId('footer-app-version').textContent).toBe(
      `V ${getCurrentAppVersion()}`,
    );

    const githubLink = screen.getByRole('link', { name: 'GitHub misterzuko' });
    expect(githubLink.getAttribute('href')).toBe('https://github.com/misterzuko');
    expect(githubLink.getAttribute('target')).toBe('_blank');

    fireEvent.click(screen.getByTestId('footer-faq-button'));

    const modal = screen.getByTestId('faq-modal');
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(modal.querySelectorAll('details')).toHaveLength(3);
    expect(modal.textContent).toContain('Apakah file saya di-upload ke server saat konversi?');
    expect(screen.queryByTestId('faq-modal-language-links')).toBeNull();
  });
});
