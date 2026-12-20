import { useEffect, useState } from 'preact/hooks';

export const CHRISTMAS_THEME_MONTH_INDEX = 11; // December (0-indexed)
export const CHRISTMAS_THEME_START_DAY = 22;

/**
 * Returns `true` when the seasonal Christmas theme (SnowOverlay + MerryHat)
 * should be active: automatically enabled from December 22 through December 31
 * based on the user's local device clock.
 */
export function isChristmasThemeActive(now: Date = new Date()): boolean {
  return (
    now.getMonth() === CHRISTMAS_THEME_MONTH_INDEX &&
    now.getDate() >= CHRISTMAS_THEME_START_DAY
  );
}

/**
 * Tracks whether the Christmas theme is currently active, re-checking cleanly
 * when the app returns to the foreground (zero polling timers or idle CPU cost).
 */
export function useChristmasThemeActive(): boolean {
  const [active, setActive] = useState<boolean>(() => isChristmasThemeActive());

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setActive(isChristmasThemeActive());
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  return active;
}
