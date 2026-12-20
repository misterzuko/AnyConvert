import { describe, expect, it } from 'vitest';
import { isChristmasThemeActive } from './christmasTheme';

describe('isChristmasThemeActive', () => {
  it('stays disabled before December 22', () => {
    expect(isChristmasThemeActive(new Date(2026, 11, 17, 9, 0, 0))).toBe(false);
    expect(isChristmasThemeActive(new Date(2026, 11, 20, 12, 0, 0))).toBe(false);
    expect(isChristmasThemeActive(new Date(2026, 11, 21, 23, 59, 59))).toBe(
      false,
    );
    expect(isChristmasThemeActive(new Date(2026, 10, 25, 12, 0, 0))).toBe(false);
  });

  it('activates automatically starting December 22 through December 31', () => {
    expect(isChristmasThemeActive(new Date(2026, 11, 22, 0, 0, 0))).toBe(true);
    expect(isChristmasThemeActive(new Date(2026, 11, 25, 12, 0, 0))).toBe(true);
    expect(isChristmasThemeActive(new Date(2026, 11, 31, 23, 59, 59))).toBe(
      true,
    );
  });

  it('turns off automatically again on January 1', () => {
    expect(isChristmasThemeActive(new Date(2027, 0, 1, 0, 0, 0))).toBe(false);
  });
});
