export interface OfflineManifest {
  version?: string;
  assets: string[];
}

export interface OfflinePrefetchProgress {
  completed: number;
  total: number;
}

export interface OfflinePrefetchSummary {
  total: number;
  cached: number;
  downloaded: number;
  failed: number;
  version?: string;
}

export interface PrefetchOfflineAssetsOptions {
  manifestUrl?: string;
  concurrency?: number;
  onProgress?: (progress: OfflinePrefetchProgress) => void;
}

export const OFFLINE_CACHE_NAMES = {
  modules: 'anyconvert-modules',
  heavyAssets: 'anyconvert-heavy-assets',
  images: 'anyconvert-images',
} as const;

const OFFLINE_META_CACHE = 'anyconvert-offline-meta';

const MODULE_PATTERN = /\/assets\/.*\.(?:js|mjs)$/i;
const HEAVY_ASSET_PATTERN = /\/(?:fonts\/.*\.ttf|assets\/.*\.wasm)$/i;
const IMAGE_PATTERN = /\/assets\/.*\.(?:avif|webp|svg|png)$/i;

const SW_ACK_TIMEOUT_MS = 800;
const SW_IDLE_TIMEOUT_MS = 30_000;
const FETCH_TIMEOUT_MS = 15_000;

let inflightPrefetch: Promise<OfflinePrefetchSummary> | null = null;
const progressListeners = new Set<(progress: OfflinePrefetchProgress) => void>();

function emitProgress(progress: OfflinePrefetchProgress): void {
  for (const listener of progressListeners) {
    try {
      listener(progress);
    } catch {
      // Isolate individual listener failures.
    }
  }
}

/**
 * Resolves the Workbox runtime cache bucket matching the given asset path.
 */
export function resolveCacheNameForAsset(url: string): string {
  if (HEAVY_ASSET_PATTERN.test(url)) {
    return OFFLINE_CACHE_NAMES.heavyAssets;
  }
  if (IMAGE_PATTERN.test(url)) {
    return OFFLINE_CACHE_NAMES.images;
  }
  if (MODULE_PATTERN.test(url)) {
    return OFFLINE_CACHE_NAMES.modules;
  }
  return OFFLINE_CACHE_NAMES.modules;
}

/**
 * Returns the hashed main entry bundle pathname (e.g. `/assets/app-CG5OPqZE.js`)
 * which uniquely identifies the active production build. Because Vite embeds
 * every dynamic chunk hash inside the entry bundle, identical entry hashes
 * guarantee identical runtime chunk URLs.
 */
export function getCurrentAppBuildId(): string | null {
  if (typeof document === 'undefined') return null;
  const scriptEl = document.querySelector<HTMLScriptElement>(
    'script[src*="/assets/app-"]',
  );
  const src = scriptEl?.getAttribute('src') ?? scriptEl?.src;
  if (!src) return null;
  try {
    const base =
      typeof window !== 'undefined' && window.location?.href
        ? window.location.href
        : 'http://localhost/';
    return new URL(src, base).pathname;
  } catch {
    return src;
  }
}

/**
 * Requests OS-protected Persistent Storage (`navigator.storage.persist()`)
 * for installed PWAs so Android/Chrome will not evict cached offline converters
 * under routine storage pressure.
 */
export async function requestPersistentOfflineStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return false;
  }
  try {
    if (typeof navigator.storage.persisted === 'function') {
      const alreadyPersisted = await navigator.storage.persisted();
      if (alreadyPersisted) return true;
    }
    if (typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore storage persistence errors in restricted browsing contexts.
  }
  return false;
}

function isValidAssetResponse(response: Response): boolean {
  if (!response.ok) return false;
  const contentType = (response.headers?.get('content-type') ?? '').toLowerCase();
  // Reject SPA HTML fallback responses so JS/WASM/TTF/image caches are never poisoned.
  if (contentType.includes('text/html')) return false;
  return true;
}

async function getActiveServiceWorker(
  timeoutMs = 2000,
): Promise<ServiceWorker | null> {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker) {
    return null;
  }
  if (navigator.serviceWorker.controller) {
    return navigator.serviceWorker.controller;
  }

  try {
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => {
        window.setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    return registration?.active ?? navigator.serviceWorker.controller ?? null;
  } catch {
    return null;
  }
}

/**
 * Delegates full-offline caching to the active Service Worker (`event.waitUntil`)
 * so downloads survive tab closure/migration during desktop & Android PWA install.
 * Returns `null` if no compatible SW acknowledges within `SW_ACK_TIMEOUT_MS`,
 * letting the caller fall back seamlessly to page-side caching.
 */
async function tryServiceWorkerPrefetch(
  manifestUrl: string,
  buildId: string | null,
): Promise<OfflinePrefetchSummary | null> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.serviceWorker ||
    typeof navigator.serviceWorker.addEventListener !== 'function'
  ) {
    return null;
  }

  const worker = await getActiveServiceWorker();
  if (!worker || typeof worker.postMessage !== 'function') {
    return null;
  }

  return new Promise<OfflinePrefetchSummary | null>((resolve) => {
    let settled = false;
    let acked = false;
    let ackTimer = 0;
    let idleTimer = 0;

    const cleanup = () => {
      window.clearTimeout(ackTimer);
      window.clearTimeout(idleTimer);
      navigator.serviceWorker.removeEventListener('message', handleMessage);
    };

    const finish = (result: OfflinePrefetchSummary | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const resetIdleTimer = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        finish(null);
      }, SW_IDLE_TIMEOUT_MS);
    };

    const handleMessage = (event: MessageEvent) => {
      const data = event.data as
        | {
            type?: string;
            completed?: number;
            total?: number;
            summary?: OfflinePrefetchSummary;
          }
        | undefined;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'OFFLINE_PREFETCH_ACK') {
        acked = true;
        window.clearTimeout(ackTimer);
        resetIdleTimer();
        return;
      }

      if (
        data.type === 'OFFLINE_PREFETCH_PROGRESS' &&
        typeof data.completed === 'number' &&
        typeof data.total === 'number'
      ) {
        acked = true;
        window.clearTimeout(ackTimer);
        resetIdleTimer();
        emitProgress({ completed: data.completed, total: data.total });
        return;
      }

      if (data.type === 'OFFLINE_PREFETCH_DONE' && data.summary) {
        finish(data.summary);
      }
    };

    navigator.serviceWorker.addEventListener('message', handleMessage);

    ackTimer = window.setTimeout(() => {
      if (!acked) {
        finish(null);
      }
    }, SW_ACK_TIMEOUT_MS);

    try {
      worker.postMessage({
        type: 'PREFETCH_ALL_OFFLINE',
        manifestUrl,
        ...(buildId ? { buildId } : {}),
      });
    } catch {
      finish(null);
    }
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
): Promise<Response> {
  if (typeof AbortController !== 'function') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAssetWithRetry(assetUrl: string): Promise<Response | null> {
  try {
    const first = await fetchWithTimeout(assetUrl, {
      credentials: 'same-origin',
    });
    if (isValidAssetResponse(first)) {
      return first;
    }
  } catch {
    // Retry once below for transient network errors or timeouts.
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  try {
    const retry = await fetchWithTimeout(assetUrl, {
      credentials: 'same-origin',
      cache: 'reload',
    });
    if (isValidAssetResponse(retry)) {
      return retry;
    }
  } catch {
    // Let caller record failed asset so next online launch resumes.
  }
  return null;
}

async function loadPageManifest(
  manifestUrl: string,
  buildId: string | null,
): Promise<OfflineManifest | null> {
  // Reuse cached manifest for the exact same app build so repeat launches
  // perform 0 network requests when all resources are already cached.
  if (buildId) {
    try {
      const metaCache = await window.caches.open(OFFLINE_META_CACHE);
      const cachedRes = await metaCache.match(manifestUrl);
      if (cachedRes) {
        const cachedData = (await cachedRes.json()) as Partial<
          OfflineManifest & { buildId?: string }
        >;
        if (
          cachedData?.buildId === buildId &&
          Array.isArray(cachedData.assets) &&
          cachedData.assets.length > 0
        ) {
          return {
            version:
              typeof cachedData.version === 'string' &&
              cachedData.version.length > 0
                ? cachedData.version
                : undefined,
            assets: cachedData.assets.filter(
              (item): item is string =>
                typeof item === 'string' && item.length > 0,
            ),
          };
        }
      }
    } catch {
      // Fall through to network manifest fetch.
    }
  }

  try {
    const manifestRes = await fetch(manifestUrl, {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!manifestRes.ok) {
      return null;
    }
    const contentType = (
      manifestRes.headers?.get('content-type') ?? ''
    ).toLowerCase();
    if (contentType.includes('text/html')) {
      return null;
    }
    const parsed = (await manifestRes.json()) as Partial<OfflineManifest>;
    if (!Array.isArray(parsed.assets)) {
      return null;
    }
    const version =
      typeof parsed.version === 'string' && parsed.version.length > 0
        ? parsed.version
        : undefined;
    const assets = parsed.assets.filter(
      (item): item is string => typeof item === 'string' && item.length > 0,
    );

    if (buildId && assets.length > 0) {
      try {
        const metaCache = await window.caches.open(OFFLINE_META_CACHE);
        await metaCache.put(
          manifestUrl,
          new Response(JSON.stringify({ buildId, version, assets }), {
            headers: { 'content-type': 'application/json' },
          }),
        );
      } catch {
        // Non-fatal: continue even if metadata cache write fails.
      }
    }

    return { version, assets };
  } catch {
    return null;
  }
}

async function runPagePrefetch(
  manifestUrl: string,
  concurrency: number,
  buildId: string | null,
): Promise<OfflinePrefetchSummary> {
  const manifest = await loadPageManifest(manifestUrl, buildId);
  if (!manifest) {
    return { total: 0, cached: 0, downloaded: 0, failed: 0 };
  }

  const { version, assets } = manifest;
  if (assets.length === 0) {
    return { total: 0, cached: 0, downloaded: 0, failed: 0, version };
  }

  const total = assets.length;
  const cacheHandles = new Map<string, Promise<Cache>>();
  const getCache = (cacheName: string): Promise<Cache> => {
    let handle = cacheHandles.get(cacheName);
    if (!handle) {
      handle = window.caches.open(cacheName);
      cacheHandles.set(cacheName, handle);
    }
    return handle;
  };

  // Phase 1: Silent local cache audit — skip all downloads if 100% already cached.
  const missingEntries: Array<{ assetUrl: string; cacheName: string }> = [];
  let alreadyCached = 0;

  await Promise.all(
    assets.map(async (assetUrl) => {
      const cacheName = resolveCacheNameForAsset(assetUrl);
      try {
        const cache = await getCache(cacheName);
        const existing = await cache.match(assetUrl, {
          ignoreVary: true,
          ignoreSearch: true,
        });
        if (existing) {
          alreadyCached += 1;
        } else {
          missingEntries.push({ assetUrl, cacheName });
        }
      } catch {
        missingEntries.push({ assetUrl, cacheName });
      }
    }),
  );

  if (missingEntries.length === 0) {
    return { total, cached: total, downloaded: 0, failed: 0, version };
  }

  // Phase 2: Download ONLY the missing assets.
  let nextIndex = 0;
  let completed = alreadyCached;
  let cached = alreadyCached;
  let downloaded = 0;
  let failed = 0;

  const workerCount = Math.max(1, Math.min(concurrency, missingEntries.length));
  emitProgress({ completed, total });

  const worker = async () => {
    while (nextIndex < missingEntries.length) {
      const idx = nextIndex++;
      const { assetUrl, cacheName } = missingEntries[idx];

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        failed += 1;
        completed += 1;
        emitProgress({ completed, total });
        continue;
      }

      try {
        const cache = await getCache(cacheName);
        const response = await fetchAssetWithRetry(assetUrl);
        if (!response) {
          failed += 1;
        } else {
          const cachedBySw = await cache.match(assetUrl, {
            ignoreVary: true,
            ignoreSearch: true,
          });
          if (!cachedBySw) {
            await cache.put(assetUrl, response.clone());
          }
          cached += 1;
          downloaded += 1;
        }
      } catch {
        failed += 1;
      } finally {
        completed += 1;
        emitProgress({ completed, total });
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (failed === 0 && downloaded > 0) {
    await pruneStalePageCaches(assets, getCache);
  }

  return { total, cached, downloaded, failed, version };
}

async function pruneStalePageCaches(
  assets: string[],
  getCache: (cacheName: string) => Promise<Cache>,
): Promise<void> {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost';

  const validByBucket = new Map<string, Set<string>>();
  for (const cacheName of Object.values(OFFLINE_CACHE_NAMES)) {
    validByBucket.set(cacheName, new Set());
  }
  for (const assetPath of assets) {
    const cacheName = resolveCacheNameForAsset(assetPath);
    try {
      const pathname = new URL(assetPath, origin).pathname;
      validByBucket.get(cacheName)?.add(pathname);
    } catch {
      validByBucket.get(cacheName)?.add(assetPath);
    }
  }

  await Promise.all(
    Array.from(validByBucket.entries()).map(async ([cacheName, validPaths]) => {
      try {
        const cache = await getCache(cacheName);
        if (!cache || typeof cache.keys !== 'function') return;
        const keys = await cache.keys();
        await Promise.all(
          keys.map((request) => {
            try {
              const reqPathname = new URL(request.url, origin).pathname;
              if (!validPaths.has(reqPathname)) {
                return cache.delete(request);
              }
            } catch {
              // Ignore malformed URL entries.
            }
            return undefined;
          }),
        );
      } catch {
        // Non-fatal: keep existing cache intact on pruning error.
      }
    }),
  );
}

async function runPrefetch(
  options: PrefetchOfflineAssetsOptions = {},
): Promise<OfflinePrefetchSummary> {
  const { manifestUrl = '/offline-manifest.json', concurrency = 4 } = options;

  if (
    typeof window === 'undefined' ||
    typeof fetch !== 'function' ||
    !('caches' in window) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return { total: 0, cached: 0, downloaded: 0, failed: 0 };
  }

  // Ask OS/Chrome to protect installed PWA offline cache from automatic eviction.
  void requestPersistentOfflineStorage();

  const buildId = getCurrentAppBuildId();

  // Prefer Service Worker background execution (survives install tab closure).
  const swSummary = await tryServiceWorkerPrefetch(manifestUrl, buildId);
  if (swSummary && swSummary.total > 0) {
    return swSummary;
  }

  return runPagePrefetch(manifestUrl, concurrency, buildId);
}

/**
 * Downloads and caches all runtime modules, workers, fonts, WASM, and image
 * assets listed in `/offline-manifest.json` so an installed PWA works 100%
 * offline without opening every converter online first.
 *
 * When 100% of assets for the active build are already cached locally, this
 * resolves immediately with 0 downloads and 0 progress emissions.
 */
export function prefetchAllOfflineAssets(
  options?: PrefetchOfflineAssetsOptions,
): Promise<OfflinePrefetchSummary> {
  const listener = options?.onProgress;
  if (listener) {
    progressListeners.add(listener);
  }

  if (inflightPrefetch) {
    return inflightPrefetch.finally(() => {
      if (listener) {
        progressListeners.delete(listener);
      }
    });
  }

  const promise = runPrefetch(options).finally(() => {
    inflightPrefetch = null;
    progressListeners.clear();
  });
  inflightPrefetch = promise;
  return promise;
}
