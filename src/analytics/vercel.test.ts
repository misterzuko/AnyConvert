import { beforeEach, describe, expect, it } from 'vitest';
import { initVercelAnalytics } from './vercel';

function resetVercelGlobalsAndScripts(): void {
  document.head
    .querySelectorAll('script[src*="vercel-scripts"], script[src*="/_vercel/insights"]')
    .forEach((node) => node.remove());
  delete window.va;
  delete window.vaq;
  delete window.vam;
}

describe('initVercelAnalytics', () => {
  beforeEach(() => {
    resetVercelGlobalsAndScripts();
  });

  it('skips script injection in Vitest test mode by default', () => {
    const initialized = initVercelAnalytics();

    expect(initialized).toBe(false);
    expect(document.head.querySelectorAll('script')).toHaveLength(0);
    expect(window.va).toBeUndefined();
  });

  it('injects production Vercel Insights script with Preact framework metadata', () => {
    const initialized = initVercelAnalytics({
      mode: 'production',
      prod: true,
      dev: false,
    });

    expect(initialized).toBe(true);
    const script = document.head.querySelector(
      'script[src="/_vercel/insights/script.js"]',
    ) as HTMLScriptElement | null;
    expect(script).not.toBeNull();
    expect(script?.defer).toBe(true);
    expect(script?.dataset.sdkn).toBe('@vercel/analytics/preact');
    expect(window.vam).toBe('production');
    expect(typeof window.va).toBe('function');
  });

  it('injects debug script in development mode and avoids duplicate tags', () => {
    expect(
      initVercelAnalytics({ mode: 'development', prod: false, dev: true }),
    ).toBe(true);
    expect(
      initVercelAnalytics({ mode: 'development', prod: false, dev: true }),
    ).toBe(true);

    const scripts = document.head.querySelectorAll(
      'script[src="https://va.vercel-scripts.com/v1/script.debug.js"]',
    );
    expect(scripts).toHaveLength(1);
    expect(window.vam).toBe('development');
  });
});
