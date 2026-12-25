import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { SEO_LOCALES } from './src/seo/metadata';
import { applyLocaleToHtml, generateSitemapXml } from './src/seo/staticPages';

const RUNTIME_ASSET_EXTENSIONS = /\.(?:js|mjs|wasm|avif|webp|svg|png)$/i;
const PRECACHED_RUNTIME_PATTERNS = [
  /^assets\/app-[^/]+\.js$/i,
  /^assets\/workbox-window[^/]*\.js$/i,
];

function collectFilesRecursively(dir: string, rootDir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(fullPath, rootDir));
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, fullPath).split(path.sep).join('/');
      results.push(rel);
    }
  }
  return results;
}

/**
 * Generates `dist/offline-manifest.json` containing every runtime converter
 * module, Web Worker, WASM binary, local font, and icon image so installed PWA
 * users can download 100% of converters for guaranteed full-offline use while
 * casual browser visitors remain on lightweight App-Shell-First caching.
 */
function offlineManifestPlugin(): Plugin {
  let outDir = 'dist';

  return {
    name: 'anyconvert-offline-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      // Only emit once for the main app bundle (skip Vite worker sub-builds).
      if (!existsSync(path.join(outDir, 'index.html'))) {
        return;
      }

      const assetFiles = collectFilesRecursively(
        path.join(outDir, 'assets'),
        outDir,
      ).filter(
        (rel) =>
          RUNTIME_ASSET_EXTENSIONS.test(rel) &&
          !PRECACHED_RUNTIME_PATTERNS.some((pattern) => pattern.test(rel)),
      );

      const fontFiles = collectFilesRecursively(
        path.join(outDir, 'fonts'),
        outDir,
      ).filter((rel) => /\.ttf$/i.test(rel));

      const allRelativePaths = [...assetFiles, ...fontFiles].sort();
      const assets = allRelativePaths.map((rel) => `/${rel}`);

      const hash = createHash('sha256');
      for (const rel of allRelativePaths) {
        const size = statSync(path.join(outDir, rel)).size;
        hash.update(`${rel}:${size}\n`);
      }
      const version = hash.digest('hex').slice(0, 16);

      writeFileSync(
        path.join(outDir, 'offline-manifest.json'),
        `${JSON.stringify({ version, assets }, null, 2)}\n`,
        'utf-8',
      );

      const releaseNotesSrc = path.resolve(
        path.dirname(outDir),
        'src/data/releaseNotes.json',
      );
      if (existsSync(releaseNotesSrc)) {
        const rawNotes = readFileSync(releaseNotesSrc, 'utf-8');
        writeFileSync(
          path.join(outDir, 'release-notes.json'),
          rawNotes.endsWith('\n') ? rawNotes : `${rawNotes}\n`,
          'utf-8',
        );
      }
    },
  };
}

function seoStaticPlugin(): Plugin {
  let outDir = 'dist';

  return {
    name: 'anyconvert-seo-static',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml(html) {
      return applyLocaleToHtml(html, 'en');
    },
    closeBundle() {
      const indexPath = path.join(outDir, 'index.html');
      if (!existsSync(indexPath)) {
        return;
      }

      const baseHtml = readFileSync(indexPath, 'utf-8');
      for (const locale of SEO_LOCALES) {
        if (locale === 'en') continue;
        const localeDir = path.join(outDir, locale);
        mkdirSync(localeDir, { recursive: true });
        writeFileSync(
          path.join(localeDir, 'index.html'),
          applyLocaleToHtml(baseHtml, locale),
          'utf-8',
        );
      }

      const today = new Date().toISOString().slice(0, 10);
      writeFileSync(
        path.join(outDir, 'sitemap.xml'),
        generateSitemapXml(today),
        'utf-8',
      );
    },
  };
}

function readPackageVersion(): string {
  try {
    const pkgRaw = readFileSync(path.resolve('package.json'), 'utf-8');
    const pkg = JSON.parse(pkgRaw) as { version?: unknown };
    return typeof pkg.version === 'string' && pkg.version.trim().length > 0
      ? pkg.version.trim()
      : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const APP_VERSION = readPackageVersion();

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [
    preact(),
    tailwindcss(),
    seoStaticPlugin(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'pwa-icon.svg',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
        'apple-touch-icon.png',
      ],
      manifest: {
        id: '/',
        name: 'AnyConvert',
        short_name: 'AnyConvert',
        description:
          '100% Client-Side File Converter — Processed locally in your browser',
        theme_color: '#ebf1f8',
        background_color: '#ebf1f8',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        categories: ['utilities', 'productivity'],
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: 'pwa-icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        importScripts: ['sw-offline-prefetch.js'],
        globPatterns: [
          'index.html',
          'manifest.webmanifest',
          'assets/app-*.js',
          'assets/index-*.css',
          'assets/workbox-window*.js',
        ],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [
          /^\/_vercel\//,
          /^\/\.well-known\//,
          /^\/offline-manifest\.json$/,
          /^\/release-notes\.json$/,
          /^\/privacy-policy\.html$/,
          /^\/robots\.txt$/,
          /^\/sitemap\.xml$/,
        ],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/.*\.(?:js|mjs)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'anyconvert-modules',
              matchOptions: {
                ignoreVary: true,
                ignoreSearch: true,
              },
              expiration: {
                maxEntries: 300,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /\/(?:fonts\/.*\.ttf|assets\/.*\.wasm)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'anyconvert-heavy-assets',
              matchOptions: {
                ignoreVary: true,
                ignoreSearch: true,
              },
              expiration: {
                maxEntries: 100,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /\/assets\/.*\.(?:avif|webp|svg|png)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'anyconvert-images',
              matchOptions: {
                ignoreVary: true,
                ignoreSearch: true,
              },
              expiration: {
                maxEntries: 150,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
    offlineManifestPlugin(),
  ],
  build: {
    rollupOptions: {
      output: {
        entryFileNames: 'assets/app-[hash].js',
      },
    },
  },
  worker: {
    format: 'es',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
});
