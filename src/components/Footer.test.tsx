import { render, screen } from '@testing-library/preact';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/useI18n';
import { getCurrentAppVersion } from '../pwa/releaseNotes';
import { Footer } from './Footer';

describe('Footer', () => {
  beforeEach(() => {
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

  it('renders localized privacy note, version badge, and GitHub link', () => {
    window.localStorage.setItem('anyconvert.locale', 'id');

    render(
      <I18nProvider>
        <Footer />
      </I18nProvider>,
    );

    expect(
      screen.getByText('100% Sisi Klien · Diproses lokal di browser Anda'),
    ).toBeTruthy();
    const privacyLink = screen.getByTestId('footer-privacy-policy-link');
    expect(privacyLink.textContent).toBe('Kebijakan Privasi');
    expect(privacyLink.getAttribute('href')).toBe('/privacy-policy.html');
    expect(screen.getByTestId('footer-app-version').textContent).toBe(
      `V ${getCurrentAppVersion()}`,
    );

    const githubLink = screen.getByRole('link', { name: 'GitHub misterzuko' });
    expect(githubLink.getAttribute('href')).toBe('https://github.com/misterzuko');
    expect(githubLink.getAttribute('target')).toBe('_blank');
  });
});
