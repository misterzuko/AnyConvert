export interface OfflineManifest {
  assets: string[];
}

export interface OfflinePrefetchProgress {
  completed: number;
  total: number;
}

export interface OfflinePrefetchSummary {
  total: number;
  cached: number;
  failed: number;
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

const MODULE_PATTERN = /\/assets\/.*\.(?:js|mjs)$/i;
const HEAVY_ASSET_PATTERN = /\/(?:fonts\/.*\.ttf|assets\/.*\.wasm)$/i;
const IMAGE_PATTERN = /\/assets\/.*\.(?:avif|webp|svg|png)$/i;

let inflightPrefetch: Promise<OfflinePrefetchSummary> | null = null;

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

async function waitForServiceWorkerReady(timeoutMs = 1500): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  await Promise.race([
    navigator.serviceWorker.ready.then(() => undefined).catch(() => undefined),
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, timeoutMs);
    }),
  ]);
}

async function runPrefetch(
  options: PrefetchOfflineAssetsOptions = {},
): Promise<OfflinePrefetchSummary> {
  const {
    manifestUrl = '/offline-manifest.json',
    concurrency = 4,
    onProgress,
  } = options;

  if (
    typeof window === 'undefined' ||
    typeof fetch !== 'function' ||
    !('caches' in window) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return { total: 0, cached: 0, failed: 0 };
  }

  let assets: string[] = [];
  try {
    const manifestRes = await fetch(manifestUrl, {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!manifestRes.ok) {
      return { total: 0, cached: 0, failed: 0 };
    }
    const parsed = (await manifestRes.json()) as Partial<OfflineManifest>;
    if (!Array.isArray(parsed.assets)) {
      return { total: 0, cached: 0, failed: 0 };
    }
    assets = parsed.assets.filter(
      (item): item is string => typeof item === 'string' && item.length > 0,
    );
  } catch {
    return { total: 0, cached: 0, failed: 0 };
  }

  if (assets.length === 0) {
    return { total: 0, cached: 0, failed: 0 };
  }

  await waitForServiceWorkerReady();

  const total = assets.length;
  let nextIndex = 0;
  let completed = 0;
  let cached = 0;
  let failed = 0;

  const workerCount = Math.max(1, Math.min(concurrency, total));

  const worker = async () => {
    while (nextIndex < total) {
      const idx = nextIndex++;
      const assetUrl = assets[idx];

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        failed += 1;
        completed += 1;
        onProgress?.({ completed, total });
        continue;
      }

      try {
        const existing = await window.caches.match(assetUrl);
        if (existing) {
          cached += 1;
        } else {
          const response = await fetch(assetUrl, { credentials: 'same-origin' });
          if (!response.ok) {
            failed += 1;
          } else {
            const cacheName = resolveCacheNameForAsset(assetUrl);
            const cache = await window.caches.open(cacheName);
            const cachedBySw = await cache.match(assetUrl);
            if (!cachedBySw) {
              await cache.put(assetUrl, response.clone());
            }
            cached += 1;
          }
        }
      } catch {
        failed += 1;
      } finally {
        completed += 1;
        onProgress?.({ completed, total });
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return { total, cached, failed };
}

/**
 * Downloads and caches all runtime modules, workers, fonts, WASM, and image
 * assets listed in `/offline-manifest.json` so an installed PWA works 100%
 * offline without opening every converter online first.
 */
export function prefetchAllOfflineAssets(
  options?: PrefetchOfflineAssetsOptions,
): Promise<OfflinePrefetchSummary> {
  if (inflightPrefetch) {
    return inflightPrefetch;
  }

  const promise = runPrefetch(options).finally(() => {
    inflightPrefetch = null;
  });
  inflightPrefetch = promise;
  return promise;
}
