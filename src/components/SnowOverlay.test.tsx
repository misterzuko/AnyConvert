import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/preact';
import { SnowOverlay } from './SnowOverlay';

describe('SnowOverlay', () => {
  it('renders a crystal-first faded background snow layer with sparse plain orbs and mobile-lite reduction', () => {
    render(<SnowOverlay />);

    const overlay = screen.getByTestId('snow-overlay');
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(overlay.className).toContain('pointer-events-none');
    expect(overlay.className).toContain('snow-overlay-mask');
    expect(overlay.className).toContain('z-0');

    const flakes = screen.getAllByTestId('snow-flake');
    expect(flakes.length).toBe(34);
    const mobileVisible = flakes.filter(
      (el) => !el.className.includes('hidden sm:block'),
    );
    expect(mobileVisible.length).toBe(22);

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
});
