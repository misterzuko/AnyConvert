import { render, screen } from '@testing-library/preact';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/useI18n';
import { Footer } from './Footer';

describe('Footer', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('pins flush to the bottom on mobile and resets to static on sm+ viewports', () => {
    render(
      <I18nProvider>
        <Footer />
      </I18nProvider>,
    );

    const footer = screen.getByRole('contentinfo');
    const classes = footer.className.split(/\s+/);

    expect(classes).toContain('fixed');
    expect(classes).toContain('inset-x-0');
    expect(classes).toContain('bottom-0');
    expect(classes).toContain('z-30');
    expect(classes).toContain('border-slate-300/60');
    expect(classes).toContain('bg-[var(--bg-canvas)]');
    expect(classes).toContain('sm:static');
    expect(classes).toContain('sm:mt-auto');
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
    expect(screen.getByText('V 0.0.1 Beta')).toBeTruthy();

    const githubLink = screen.getByRole('link', { name: 'GitHub misterzuko' });
    expect(githubLink.getAttribute('href')).toBe('https://github.com/misterzuko');
    expect(githubLink.getAttribute('target')).toBe('_blank');
  });
});
