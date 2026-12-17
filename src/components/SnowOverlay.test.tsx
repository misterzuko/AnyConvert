import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';
import { SnowOverlay } from './SnowOverlay';

describe('SnowOverlay', () => {
  const originalInnerWidth = window.innerWidth;
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
    vi.restoreAllMocks();
  });

  it('renders a crystal-first faded background snow layer with sparse plain orbs on desktop', () => {
    render(<SnowOverlay />);

    const overlay = screen.getByTestId('snow-overlay');
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(overlay.getAttribute('data-snow-paused')).toBe('false');
    expect(overlay.className).toContain('pointer-events-none');
    expect(overlay.className).toContain('snow-overlay-mask');
    expect(overlay.className).toContain('z-0');

    const flakes = screen.getAllByTestId('snow-flake');
    expect(flakes.length).toBe(34);
    const mobileVisible = flakes.filter(
      (el) => !el.className.includes('hidden sm:block'),
    );
    expect(mobileVisible.length).toBe(14);

    const crystals = flakes.filter((el) =>
      el.className.includes('snow-flake-near'),
    );
    const orbs = flakes.filter(
      (el) =>
        el.className.includes('snow-flake-far') ||
        el.className.includes('snow-flake-mid'),
    );
    expect(crystals.length).toBe(26);
    expect(orbs.length).toBe(8);
    expect(crystals[0].querySelector('svg')).toBeTruthy();

    const distinctSizes = new Set(
      flakes.map((el) => el.style.getPropertyValue('--snow-size')),
    );
    expect(distinctSizes.size).toBeGreaterThanOrEqual(8);
  });

  it('mounts only 14 mobile-lite flakes on mobile viewports and pauses animations when paused=true', () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('639px'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    render(<SnowOverlay paused />);

    const overlay = screen.getByTestId('snow-overlay');
    expect(overlay.getAttribute('data-snow-paused')).toBe('true');
    expect(overlay.className).toContain('snow-paused');

    const flakes = screen.getAllByTestId('snow-flake');
    expect(flakes.length).toBe(14);
  });
});
