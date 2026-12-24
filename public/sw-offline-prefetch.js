/* eslint-disable no-restricted-globals */
/**
 * Service Worker background offline-bundle prefetcher for installed PWA users.
 *
 * - Dormant during regular browser visits so casual visitors stay on
 *   lightweight App-Shell-First caching.
 * - Activated only when an installed PWA posts `{ type: 'PREFETCH_ALL_OFFLINE' }`,
 *   using `event.waitUntil()` so downloads survive tab closure/migration during
 *   desktop & Android PWA installation.
 * - Performs a silent local CacheStorage audit first: if 100% of assets for the
 *   current build are already cached, it exits immediately with 0 downloads and
 *   0 progress notifications.
 */

const OFFLINE_CACHE_NAMES = {
  modules: 'anyconvert-modules',
  heavyAssets: 'anyconvert-heavy-assets',
  images: 'anyconvert-images',
};
const OFFLINE_META_CACHE = 'anyconvert-offline-meta';

const MODULE_PATTERN = /\/assets\/.*\.(?:js|mjs)$/i;
const HEAVY_ASSET_PATTERN = /\/(?:fonts\/.*\.ttf|assets\/.*\.wasm)$/i;
const IMAGE_PATTERN = /\/assets\/.*\.(?:avif|webp|svg|png)$/i;

let inflightSwPrefetch = null;
let lastProgressSnapshot = null;

function resolveSwCacheName(url) {
  if (HEAVY_ASSET_PATTERN.test(url)) return OFFLINE_CACHE_NAMES.heavyAssets;
  if (IMAGE_PATTERN.test(url)) return OFFLINE_CACHE_NAMES.images;
  if (MODULE_PATTERN.test(url)) return OFFLINE_CACHE_NAMES.modules;
  return OFFLINE_CACHE_NAMES.modules;
}

function isValidSwAssetResponse(response) {
  if (!response || !response.ok) return false;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  // Never poison JS/WASM/TTF/image caches with an SPA HTML fallback page.
  if (contentType.includes('text/html')) return false;
  return true;
}

async function broadcastToClients(message) {
  try {
    const clients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    for (const client of clients) {
      client.postMessage(message);
    }
  } catch {
    // Ignore client broadcast errors when no window is attached.
  }
}

const FETCH_TIMEOUT_MS = 15_000;

async function fetchWithTimeout(url, init) {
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

async function fetchWithRetry(url) {
  try {
    const first = await fetchWithTimeout(url, { credentials: 'same-origin' });
    if (isValidSwAssetResponse(first)) {
      return first;
    }
  } catch {
    // Retry once below for transient network drops or timeouts.
  }

  try {
    const retry = await fetchWithTimeout(url, {
      credentials: 'same-origin',
      cache: 'reload',
    });
    if (isValidSwAssetResponse(retry)) {
      return retry;
    }
  } catch {
    // Give up and let caller mark failed so next online launch resumes.
  }
  return null;
}

async function loadSwManifest(manifestUrl, buildId) {
  const normalizedManifestUrl = new URL(manifestUrl, self.location.origin).href;

  // Reuse cached manifest for the exact same app build to avoid even a manifest
  // network request once all resources have already been downloaded.
  if (buildId) {
    try {
      const metaCache = await caches.open(OFFLINE_META_CACHE);
      const cachedRes = await metaCache.match(normalizedManifestUrl);
      if (cachedRes) {
        const cachedData = await cachedRes.json();
        if (
          cachedData &&
          cachedData.buildId === buildId &&
          Array.isArray(cachedData.assets) &&
          cachedData.assets.length > 0
        ) {
          return {
            version:
              typeof cachedData.version === 'string'
                ? cachedData.version
                : undefined,
            assets: cachedData.assets.filter(
              (item) => typeof item === 'string' && item.length > 0,
            ),
          };
        }
      }
    } catch {
      // Fall through to network manifest fetch.
    }
  }

  try {
    const manifestRes = await fetch(normalizedManifestUrl, {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!manifestRes.ok) return null;
    const contentType = (
      manifestRes.headers.get('content-type') || ''
    ).toLowerCase();
    if (contentType.includes('text/html')) return null;

    const parsed = await manifestRes.json();
    if (!parsed || !Array.isArray(parsed.assets)) return null;

    const version =
      typeof parsed.version === 'string' && parsed.version.length > 0
        ? parsed.version
        : undefined;
    const assets = parsed.assets.filter(
      (item) => typeof item === 'string' && item.length > 0,
    );

    if (buildId && assets.length > 0) {
      try {
        const metaCache = await caches.open(OFFLINE_META_CACHE);
        await metaCache.put(
          normalizedManifestUrl,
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

async function runSwOfflinePrefetch(manifestUrl, buildId) {
  const manifest = await loadSwManifest(manifestUrl, buildId);
  if (!manifest) {
    return { total: 0, cached: 0, downloaded: 0, failed: 0 };
  }

  const { version, assets } = manifest;
  const total = assets.length;
  if (total === 0) {
    return { total: 0, cached: 0, downloaded: 0, failed: 0, version };
  }

  const cacheHandles = new Map();
  const getCache = (cacheName) => {
    let handle = cacheHandles.get(cacheName);
    if (!handle) {
      handle = caches.open(cacheName);
      cacheHandles.set(cacheName, handle);
    }
    return handle;
  };

  // Phase 1: Silent local cache audit — check what is missing before downloading anything.
  const missingEntries = [];
  let alreadyCached = 0;

  await Promise.all(
    assets.map(async (assetPath) => {
      const normalizedUrl = new URL(assetPath, self.location.origin).href;
      const cacheName = resolveSwCacheName(assetPath);
      try {
        const cache = await getCache(cacheName);
        const existing = await cache.match(normalizedUrl, {
          ignoreVary: true,
          ignoreSearch: true,
        });
        if (existing) {
          alreadyCached += 1;
        } else {
          missingEntries.push({ cacheName, normalizedUrl });
        }
      } catch {
        missingEntries.push({ cacheName, normalizedUrl });
      }
    }),
  );

  // Everything is already cached and applied — zero network downloads, zero progress toast!
  if (missingEntries.length === 0) {
    const summary = {
      total,
      cached: total,
      downloaded: 0,
      failed: 0,
      version,
    };
    lastProgressSnapshot = null;
    await broadcastToClients({
      type: 'OFFLINE_PREFETCH_DONE',
      summary,
    });
    return summary;
  }

  // Phase 2: Download ONLY the missing assets.
  let nextIndex = 0;
  let completed = alreadyCached;
  let cached = alreadyCached;
  let downloaded = 0;
  let failed = 0;
  const concurrency = Math.max(1, Math.min(4, missingEntries.length));

  lastProgressSnapshot = { completed, total, version };
  await broadcastToClients({
    type: 'OFFLINE_PREFETCH_PROGRESS',
    completed,
    total,
    version,
  });

  const worker = async () => {
    while (nextIndex < missingEntries.length) {
      const idx = nextIndex++;
      const { cacheName, normalizedUrl } = missingEntries[idx];

      try {
        const cache = await getCache(cacheName);
        const response = await fetchWithRetry(normalizedUrl);
        if (!response) {
          failed += 1;
        } else {
          await cache.put(normalizedUrl, response.clone());
          cached += 1;
          downloaded += 1;
        }
      } catch {
        failed += 1;
      } finally {
        completed += 1;
        lastProgressSnapshot = { completed, total, version };
        await broadcastToClients({
          type: 'OFFLINE_PREFETCH_PROGRESS',
          completed,
          total,
          version,
        });
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  if (failed === 0 && downloaded > 0) {
    await pruneStaleSwCaches(assets, getCache);
  }

  const summary = { total, cached, downloaded, failed, version };
  lastProgressSnapshot = null;
  await broadcastToClients({
    type: 'OFFLINE_PREFETCH_DONE',
    summary,
  });
  return summary;
}

async function pruneStaleSwCaches(assets, getCache) {
  const validByBucket = new Map();
  for (const cacheName of Object.values(OFFLINE_CACHE_NAMES)) {
    validByBucket.set(cacheName, new Set());
  }
  for (const assetPath of assets) {
    const cacheName = resolveSwCacheName(assetPath);
    const pathname = new URL(assetPath, self.location.origin).pathname;
    validByBucket.get(cacheName)?.add(pathname);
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
              const reqPathname = new URL(request.url, self.location.origin).pathname;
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

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'PREFETCH_ALL_OFFLINE') return;

  const manifestUrl =
    typeof data.manifestUrl === 'string' && data.manifestUrl.length > 0
      ? data.manifestUrl
      : '/offline-manifest.json';
  const buildId =
    typeof data.buildId === 'string' && data.buildId.length > 0
      ? data.buildId
      : null;

  if (event.source && typeof event.source.postMessage === 'function') {
    event.source.postMessage({ type: 'OFFLINE_PREFETCH_ACK' });
    if (lastProgressSnapshot) {
      event.source.postMessage({
        type: 'OFFLINE_PREFETCH_PROGRESS',
        ...lastProgressSnapshot,
      });
    }
  }

  if (!inflightSwPrefetch) {
    inflightSwPrefetch = runSwOfflinePrefetch(manifestUrl, buildId).finally(
      () => {
        inflightSwPrefetch = null;
      },
    );
  }

  event.waitUntil(inflightSwPrefetch);
});
