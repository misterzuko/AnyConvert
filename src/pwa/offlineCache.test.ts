import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OFFLINE_CACHE_NAMES,
  prefetchAllOfflineAssets,
  resolveCacheNameForAsset,
} from './offlineCache';

describe('offlineCache', () => {
  const originalFetch = globalThis.fetch;
  const originalCaches = (window as unknown as { caches?: CacheStorage }).caches;

  beforeEach(() => {
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: true,
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalCaches === undefined) {
      delete (window as unknown as { caches?: CacheStorage }).caches;
    } else {
      Object.defineProperty(window, 'caches', {
        configurable: true,
        value: originalCaches,
      });
    }
    vi.restoreAllMocks();
  });

  it('maps asset paths to the matching Workbox runtime cache buckets', () => {
    expect(resolveCacheNameForAsset('/assets/pdf.worker.min-123.mjs')).toBe(
      OFFLINE_CACHE_NAMES.modules,
    );
    expect(resolveCacheNameForAsset('/assets/to_pdf-abc.js')).toBe(
      OFFLINE_CACHE_NAMES.modules,
    );
    expect(resolveCacheNameForAsset('/assets/unrar-xyz.wasm')).toBe(
      OFFLINE_CACHE_NAMES.heavyAssets,
    );
    expect(resolveCacheNameForAsset('/fonts/Carlito-Regular.ttf')).toBe(
      OFFLINE_CACHE_NAMES.heavyAssets,
    );
    expect(resolveCacheNameForAsset('/assets/pdf-Clay-abc.webp')).toBe(
      OFFLINE_CACHE_NAMES.images,
    );
  });

  it('skips already-cached assets and stores uncached assets into matching caches', async () => {
    const putCalls: Array<{ cacheName: string; url: string }> = [];
    const stores = new Map<string, Map<string, Response>>();
    stores.set(
      OFFLINE_CACHE_NAMES.modules,
      new Map([['/assets/already-cached.js', new Response('cached')]]),
    );

    const cacheStorageMock = {
      match: vi.fn(async (url: string) => {
        for (const map of stores.values()) {
          const hit = map.get(url);
          if (hit) return hit;
        }
        return undefined;
      }),
      open: vi.fn(async (cacheName: string) => {
        let bucket = stores.get(cacheName);
        if (!bucket) {
          bucket = new Map();
          stores.set(cacheName, bucket);
        }
        return {
          match: vi.fn(async (url: string) => bucket!.get(url)),
          put: vi.fn(async (url: string, res: Response) => {
            putCalls.push({ cacheName, url });
            bucket!.set(url, res);
          }),
        };
      }),
    };

    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: cacheStorageMock,
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/offline-manifest.json') {
        return new Response(
          JSON.stringify({
            assets: [
              '/assets/already-cached.js',
              '/assets/to_pdf-123.js',
              '/assets/unrar-456.wasm',
              '/fonts/Carlito-Regular.ttf',
              '/assets/MerryHat-789.webp',
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('asset-body', { status: 200 });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const progressUpdates: Array<{ completed: number; total: number }> = [];
    const summary = await prefetchAllOfflineAssets({
      concurrency: 2,
      onProgress: (p) => progressUpdates.push(p),
    });

    expect(summary).toEqual({ total: 5, cached: 5, failed: 0 });
    expect(progressUpdates[progressUpdates.length - 1]).toEqual({
      completed: 5,
      total: 5,
    });

    // Already cached entry should NOT be re-fetched
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/assets/already-cached.js',
      expect.anything(),
    );

    expect(putCalls).toEqual(
      expect.arrayContaining([
        { cacheName: OFFLINE_CACHE_NAMES.modules, url: '/assets/to_pdf-123.js' },
        { cacheName: OFFLINE_CACHE_NAMES.heavyAssets, url: '/assets/unrar-456.wasm' },
        { cacheName: OFFLINE_CACHE_NAMES.heavyAssets, url: '/fonts/Carlito-Regular.ttf' },
        { cacheName: OFFLINE_CACHE_NAMES.images, url: '/assets/MerryHat-789.webp' },
      ]),
    );
  });

  it('returns empty summary safely when offline', async () => {
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: false,
    });

    const summary = await prefetchAllOfflineAssets();
    expect(summary).toEqual({ total: 0, cached: 0, failed: 0 });
  });
});
