import { inject } from '@vercel/analytics';

export interface VercelAnalyticsEnv {
  mode?: string;
  prod?: boolean;
  dev?: boolean;
}

/**
 * Initialize Vercel Web Analytics using the framework-agnostic `inject` API
 * suited for Vite + Preact, skipping injection during automated test runs.
 */
export function initVercelAnalytics(
  env: VercelAnalyticsEnv = {
    mode: import.meta.env.MODE,
    prod: import.meta.env.PROD,
    dev: import.meta.env.DEV,
  },
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  if (env.mode === 'test') {
    return false;
  }

  inject({
    framework: 'preact',
    mode: env.prod ? 'production' : 'development',
    debug: Boolean(env.dev),
  });

  return true;
}
