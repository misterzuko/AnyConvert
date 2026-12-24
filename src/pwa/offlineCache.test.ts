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

    expect(summary).toEqual({ total: 5, cached: 5, downloaded: 4, failed: 0 });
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
    expect(summary).toEqual({ total: 0, cached: 0, downloaded: 0, failed: 0 });
  });

  it('checks the exact target Workbox cache bucket and rejects HTML fallback responses', async () => {
    const putCalls: Array<{ cacheName: string; url: string }> = [];
    const stores = new Map<string, Map<string, Response>>();
    // Put a module inside an unrelated legacy cache — should NOT satisfy anyconvert-modules!
    stores.set(
      'some-unrelated-cache',
      new Map([['/assets/to_pdf-123.js', new Response('stale')]]),
    );

    const cacheStorageMock = {
      match: vi.fn(async () => new Response('global-hit-should-not-be-trusted')),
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

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/offline-manifest.json') {
        return new Response(
          JSON.stringify({
            version: 'v-abc123',
            assets: ['/assets/to_pdf-123.js', '/assets/broken-spa.js'],
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      }
      if (url === '/assets/broken-spa.js') {
        return new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }
      return new Response('export default 1;', {
        status: 200,
        headers: { 'content-type': 'application/javascript' },
      });
    }) as unknown as typeof fetch;

    const summary = await prefetchAllOfflineAssets({ concurrency: 1 });
    expect(summary).toEqual({
      total: 2,
      cached: 1,
      downloaded: 1,
      failed: 1,
      version: 'v-abc123',
    });
    expect(putCalls).toEqual([
      { cacheName: OFFLINE_CACHE_NAMES.modules, url: '/assets/to_pdf-123.js' },
    ]);
  });

  it('delegates prefetch to active Service Worker when it acknowledges PREFETCH_ALL_OFFLINE', async () => {
    const originalSw = navigator.serviceWorker;
    const swListeners = new Set<(event: MessageEvent) => void>();
    const postMessageMock = vi.fn((msg: { type: string }) => {
      if (msg.type === 'PREFETCH_ALL_OFFLINE') {
        queueMicrotask(() => {
          for (const listener of swListeners) {
            listener(
              new MessageEvent('message', {
                data: { type: 'OFFLINE_PREFETCH_ACK' },
              }),
            );
            listener(
              new MessageEvent('message', {
                data: {
                  type: 'OFFLINE_PREFETCH_PROGRESS',
                  completed: 2,
                  total: 4,
                },
              }),
            );
            listener(
              new MessageEvent('message', {
                data: {
                  type: 'OFFLINE_PREFETCH_DONE',
                  summary: {
                    total: 4,
                    cached: 4,
                    downloaded: 4,
                    failed: 0,
                    version: 'sw-v1',
                  },
                },
              }),
            );
          }
        });
      }
    });

    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: { open: vi.fn() },
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: { postMessage: postMessageMock },
        addEventListener: (_type: string, cb: (e: MessageEvent) => void) => {
          swListeners.add(cb);
        },
        removeEventListener: (_type: string, cb: (e: MessageEvent) => void) => {
          swListeners.delete(cb);
        },
      },
    });

    const pageFetchSpy = vi.fn();
    globalThis.fetch = pageFetchSpy as unknown as typeof fetch;

    try {
      const progressEvents: Array<{ completed: number; total: number }> = [];
      const summary = await prefetchAllOfflineAssets({
        onProgress: (p) => progressEvents.push(p),
      });

      expect(postMessageMock).toHaveBeenCalledWith({
        type: 'PREFETCH_ALL_OFFLINE',
        manifestUrl: '/offline-manifest.json',
      });
      expect(pageFetchSpy).not.toHaveBeenCalled();
      expect(progressEvents).toEqual([{ completed: 2, total: 4 }]);
      expect(summary).toEqual({
        total: 4,
        cached: 4,
        downloaded: 4,
        failed: 0,
        version: 'sw-v1',
      });
    } finally {
      if (originalSw === undefined) {
        delete (navigator as unknown as { serviceWorker?: ServiceWorkerContainer })
          .serviceWorker;
      } else {
        Object.defineProperty(navigator, 'serviceWorker', {
          configurable: true,
          value: originalSw,
        });
      }
    }
  });

  it('performs zero network fetches and zero progress emissions when all assets for the current build are already cached', async () => {
    const script = document.createElement('script');
    script.type = 'module';
    script.src = '/assets/app-BUILD123.js';
    document.head.appendChild(script);

    const stores = new Map<string, Map<string, Response>>([
      [
        'anyconvert-offline-meta',
        new Map([
          [
            '/offline-manifest.json',
            new Response(
              JSON.stringify({
                buildId: '/assets/app-BUILD123.js',
                version: 'v-same',
                assets: ['/assets/to_pdf-123.js', '/fonts/Carlito-Regular.ttf'],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          ],
        ]),
      ],
      [
        OFFLINE_CACHE_NAMES.modules,
        new Map([['/assets/to_pdf-123.js', new Response('cached-js')]]),
      ],
      [
        OFFLINE_CACHE_NAMES.heavyAssets,
        new Map([['/fonts/Carlito-Regular.ttf', new Response('cached-ttf')]]),
      ],
    ]);

    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: {
        open: vi.fn(async (cacheName: string) => {
          const bucket = stores.get(cacheName) ?? new Map();
          return {
            match: vi.fn(async (url: string) => bucket.get(url)),
            put: vi.fn(),
          };
        }),
      },
    });

    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    const progressSpy = vi.fn();

    try {
      const summary = await prefetchAllOfflineAssets({
        onProgress: progressSpy,
      });

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(progressSpy).not.toHaveBeenCalled();
      expect(summary).toEqual({
        total: 2,
        cached: 2,
        downloaded: 0,
        failed: 0,
        version: 'v-same',
      });
    } finally {
      script.remove();
    }
  });

  it('requests persistent storage and prunes obsolete hashed assets after a 100% successful update download', async () => {
    const originalStorage = navigator.storage;
    const persistMock = vi.fn(async () => true);
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persisted: vi.fn(async () => false),
        persist: persistMock,
      },
    });

    const deletedUrls: string[] = [];
    const moduleEntries = new Map<string, Response>([
      ['/assets/old-superseded-chunk.js', new Response('old-js')],
      ['/assets/unchanged-chunk.js', new Response('still-used')],
    ]);

    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: {
        open: vi.fn(async (cacheName: string) => {
          const bucket =
            cacheName === OFFLINE_CACHE_NAMES.modules
              ? moduleEntries
              : new Map<string, Response>();
          return {
            match: vi.fn(async (url: string) => bucket.get(url)),
            put: vi.fn(async (url: string, res: Response) => {
              bucket.set(url, res);
            }),
            keys: vi.fn(async () =>
              Array.from(bucket.keys()).map(
                (path) => new Request(`http://localhost${path}`),
              ),
            ),
            delete: vi.fn(async (req: Request) => {
              const pathname = new URL(req.url).pathname;
              deletedUrls.push(pathname);
              return bucket.delete(pathname);
            }),
          };
        }),
      },
    });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/offline-manifest.json') {
        return new Response(
          JSON.stringify({
            version: 'v-new-2',
            assets: ['/assets/unchanged-chunk.js', '/assets/new-chunk-v2.js'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('export default 2;', {
        status: 200,
        headers: { 'content-type': 'application/javascript' },
      });
    }) as unknown as typeof fetch;

    try {
      const summary = await prefetchAllOfflineAssets({ concurrency: 1 });
      expect(summary).toEqual({
        total: 2,
        cached: 2,
        downloaded: 1,
        failed: 0,
        version: 'v-new-2',
      });
      expect(persistMock).toHaveBeenCalledTimes(1);
      expect(deletedUrls).toEqual(['/assets/old-superseded-chunk.js']);
      expect(moduleEntries.has('/assets/unchanged-chunk.js')).toBe(true);
      expect(moduleEntries.has('/assets/new-chunk-v2.js')).toBe(true);
    } finally {
      if (originalStorage === undefined) {
        delete (navigator as unknown as { storage?: StorageManager }).storage;
      } else {
        Object.defineProperty(navigator, 'storage', {
          configurable: true,
          value: originalStorage,
        });
      }
    }
  });

  it('aborts hanging asset requests on timeout so prefetch progresses instead of stalling at 0%', async () => {
    vi.useFakeTimers();
    const stores = new Map<string, Map<string, Response>>();
    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: {
        open: vi.fn(async (cacheName: string) => {
          let bucket = stores.get(cacheName);
          if (!bucket) {
            bucket = new Map();
            stores.set(cacheName, bucket);
          }
          return {
            match: vi.fn(async (url: string) => bucket.get(url)),
            put: vi.fn(async (url: string, res: Response) => {
              bucket.set(url, res);
            }),
          };
        }),
      },
    });

    globalThis.fetch = vi.fn(
      (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === '/offline-manifest.json') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                version: 'v-timeout',
                assets: ['/assets/stalled.js'],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      },
    ) as unknown as typeof fetch;

    const progressEvents: Array<{ completed: number; total: number }> = [];
    try {
      const promise = prefetchAllOfflineAssets({
        concurrency: 1,
        onProgress: (p) => progressEvents.push(p),
      });

      await vi.advanceTimersByTimeAsync(15_000);
      await vi.advanceTimersByTimeAsync(15_000);

      const summary = await promise;
      expect(summary).toEqual({
        total: 1,
        cached: 0,
        downloaded: 0,
        failed: 1,
        version: 'v-timeout',
      });
      expect(progressEvents).toEqual([
        { completed: 0, total: 1 },
        { completed: 1, total: 1 },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});
