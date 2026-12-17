import { useEffect, useState } from 'preact/hooks';

export type SnowflakeTier = 'far' | 'mid' | 'near';

interface SnowflakeSpec {
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  swayPx: number;
  alpha: number;
  tier: SnowflakeTier;
  desktopOnly?: boolean;
}

export interface SnowOverlayProps {
  /** Pauses all snowflake animations & releases GPU layers while a modal is open. */
  paused?: boolean;
}

const MOBILE_MEDIA_QUERY = '(max-width: 639px)';

function getIsMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia(MOBILE_MEDIA_QUERY).matches) return true;
  }
  return (
    typeof window.innerWidth === 'number' &&
    window.innerWidth > 0 &&
    window.innerWidth < 640
  );
}

/**
 * Crystal-first 3-tier snowfall distribution (34 desktop / 14 mobile-lite):
 * - Dominant varied 6-arm snow crystals (10-25px) across multiple speeds/alphas
 * - Sparse plain matte snow orbs (far/mid) appearing only occasionally
 * - Mobile viewport mounts only the 14 mobile-lite flakes (skipping desktop-only
 *   DOM nodes & compositor layers) and pauses whenever a modal is active.
 */
const SNOWFLAKES: readonly SnowflakeSpec[] = [
  // --- Mobile + Desktop (14 flakes: 11 crystals, 3 sparse plain orbs) ---
  { leftPct: 4, sizePx: 21, durationSec: 12, delaySec: -2, swayPx: 18, alpha: 0.44, tier: 'near' },
  { leftPct: 11, sizePx: 12, durationSec: 17, delaySec: -6, swayPx: 14, alpha: 0.52, tier: 'near' },
  { leftPct: 18, sizePx: 16, durationSec: 14, delaySec: -14, swayPx: -16, alpha: 0.48, tier: 'near' },
  { leftPct: 26, sizePx: 7, durationSec: 19, delaySec: -3, swayPx: -12, alpha: 0.4, tier: 'mid' },
  { leftPct: 33, sizePx: 24, durationSec: 11, delaySec: -16, swayPx: 20, alpha: 0.38, tier: 'near' },
  { leftPct: 41, sizePx: 14, durationSec: 16, delaySec: -9, swayPx: -15, alpha: 0.5, tier: 'near' },
  { leftPct: 49, sizePx: 11, durationSec: 18, delaySec: -1, swayPx: -14, alpha: 0.54, tier: 'near' },
  { leftPct: 57, sizePx: 5, durationSec: 22, delaySec: -11, swayPx: 10, alpha: 0.34, tier: 'far' },
  { leftPct: 64, sizePx: 19, durationSec: 13, delaySec: -7, swayPx: 18, alpha: 0.44, tier: 'near' },
  { leftPct: 72, sizePx: 13, durationSec: 17, delaySec: -5, swayPx: -15, alpha: 0.52, tier: 'near' },
  { leftPct: 79, sizePx: 22, durationSec: 11, delaySec: -10, swayPx: 19, alpha: 0.4, tier: 'near' },
  { leftPct: 85, sizePx: 6, durationSec: 21, delaySec: -17, swayPx: 11, alpha: 0.34, tier: 'far' },
  { leftPct: 90, sizePx: 16, durationSec: 14, delaySec: -4, swayPx: -16, alpha: 0.48, tier: 'near' },
  { leftPct: 95, sizePx: 12, durationSec: 16, delaySec: -12, swayPx: 14, alpha: 0.52, tier: 'near' },

  // --- Desktop-only extra density (20 flakes: 15 crystals, 5 sparse plain orbs) ---
  { leftPct: 8, sizePx: 5, durationSec: 22, delaySec: -11, swayPx: -10, alpha: 0.34, tier: 'far', desktopOnly: true },
  { leftPct: 14, sizePx: 14, durationSec: 20, delaySec: -12, swayPx: 16, alpha: 0.48, tier: 'near', desktopOnly: true },
  { leftPct: 21, sizePx: 10, durationSec: 19, delaySec: -8, swayPx: 12, alpha: 0.54, tier: 'near', desktopOnly: true },
  { leftPct: 30, sizePx: 25, durationSec: 11, delaySec: -16, swayPx: 22, alpha: 0.38, tier: 'near', desktopOnly: true },
  { leftPct: 45, sizePx: 5, durationSec: 23, delaySec: -13, swayPx: 10, alpha: 0.32, tier: 'far', desktopOnly: true },
  { leftPct: 54, sizePx: 21, durationSec: 12, delaySec: -7, swayPx: 19, alpha: 0.42, tier: 'near', desktopOnly: true },
  { leftPct: 60, sizePx: 15, durationSec: 15, delaySec: -12, swayPx: -18, alpha: 0.5, tier: 'near', desktopOnly: true },
  { leftPct: 67, sizePx: 7, durationSec: 20, delaySec: -15, swayPx: 12, alpha: 0.4, tier: 'mid', desktopOnly: true },
  { leftPct: 6, sizePx: 15, durationSec: 15, delaySec: -13, swayPx: -14, alpha: 0.48, tier: 'near', desktopOnly: true },
  { leftPct: 19, sizePx: 24, durationSec: 12, delaySec: -6, swayPx: 20, alpha: 0.4, tier: 'near', desktopOnly: true },
  { leftPct: 28, sizePx: 6, durationSec: 22, delaySec: -11, swayPx: -10, alpha: 0.32, tier: 'far', desktopOnly: true },
  { leftPct: 37, sizePx: 11, durationSec: 18, delaySec: -4, swayPx: 13, alpha: 0.54, tier: 'near', desktopOnly: true },
  { leftPct: 43, sizePx: 18, durationSec: 13, delaySec: -16, swayPx: -17, alpha: 0.46, tier: 'near', desktopOnly: true },
  { leftPct: 51, sizePx: 8, durationSec: 19, delaySec: -9, swayPx: 12, alpha: 0.4, tier: 'mid', desktopOnly: true },
  { leftPct: 58, sizePx: 13, durationSec: 16, delaySec: -2, swayPx: -15, alpha: 0.5, tier: 'near', desktopOnly: true },
  { leftPct: 66, sizePx: 22, durationSec: 11, delaySec: -17, swayPx: 21, alpha: 0.42, tier: 'near', desktopOnly: true },
  { leftPct: 75, sizePx: 10, durationSec: 20, delaySec: -10, swayPx: -12, alpha: 0.52, tier: 'near', desktopOnly: true },
  { leftPct: 81, sizePx: 17, durationSec: 13, delaySec: -2, swayPx: -16, alpha: 0.46, tier: 'near', desktopOnly: true },
  { leftPct: 89, sizePx: 16, durationSec: 14, delaySec: -5, swayPx: -18, alpha: 0.48, tier: 'near', desktopOnly: true },
  { leftPct: 97, sizePx: 12, durationSec: 17, delaySec: -12, swayPx: -13, alpha: 0.5, tier: 'near', desktopOnly: true },
];

const MOBILE_SNOWFLAKES = SNOWFLAKES.filter((flake) => !flake.desktopOnly);

/**
 * Lightweight, GPU-composited crystal-first snowfall overlay designed for
 * bright clay backgrounds: fades softly from top to bottom at a relaxed tempo.
 */
export function SnowOverlay({ paused = false }: SnowOverlayProps = {}) {
  const [isMobile, setIsMobile] = useState<boolean>(getIsMobileViewport);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
    const sync = () => setIsMobile(getIsMobileViewport());
    sync();

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', sync);
      return () => mql.removeEventListener('change', sync);
    }
    mql.addListener(sync);
    return () => mql.removeListener(sync);
  }, []);

  const visibleFlakes = isMobile ? MOBILE_SNOWFLAKES : SNOWFLAKES;

  return (
    <div
      aria-hidden="true"
      data-testid="snow-overlay"
      data-snow-paused={paused ? 'true' : 'false'}
      className={`snow-overlay-mask pointer-events-none fixed inset-0 z-0 overflow-hidden select-none ${
        paused ? 'snow-paused' : ''
      }`}
    >
      {visibleFlakes.map((flake, index) => (
        <span
          key={index}
          data-testid="snow-flake"
          data-snow-tier={flake.tier}
          className={`snow-flake snow-flake-${flake.tier} ${
            flake.desktopOnly ? 'hidden sm:block' : ''
          }`}
          style={{
            left: `${flake.leftPct}%`,
            '--snow-size': `${flake.sizePx}px`,
            animationDuration: `${flake.durationSec}s`,
            animationDelay: `${flake.delaySec}s`,
            '--snow-sway': `${flake.swayPx}px`,
            '--snow-alpha': flake.alpha,
          }}
        >
          {flake.tier === 'near' ? (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-full w-full"
            >
              <path d="M12 2v20M3.34 7l17.32 10M20.66 7L3.34 17M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5M4.5 9.8 7.6 9.5 6.8 6.4M19.5 14.2l-3.1.3.8 3.1M19.5 9.8l-3.1-.3.8-3.1M4.5 14.2l3.1.3-.8 3.1" />
            </svg>
          ) : null}
        </span>
      ))}
    </div>
  );
}
