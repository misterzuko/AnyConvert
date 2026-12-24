import type { Locale } from '../i18n/types';

export interface ReleaseNotes {
  version: string;
  releaseDate?: string;
  highlights: {
    en: string[];
    id: string[];
  } & Partial<Record<Locale, string[]>>;
}

export const RELEASE_NOTES_URL = '/release-notes.json';

/**
 * Returns the build-time application version injected from `package.json`.
 */
export function getCurrentAppVersion(): string {
  if (typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim().length > 0) {
    return __APP_VERSION__.trim();
  }
  return '0.0.0';
}

/**
 * Normalizes a semantic version string for UI display (e.g. `0.2.0` -> `v0.2.0`).
 */
export function formatVersionLabel(version: string): string {
  const trimmed = version.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('v') || trimmed.startsWith('V')
    ? `v${trimmed.slice(1)}`
    : `v${trimmed}`;
}

function sanitizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

const OPTIONAL_HIGHLIGHT_LOCALES: readonly Locale[] = [
  'ru',
  'hi',
  'fil',
  'zh',
  'ja',
  'de',
];

/**
 * Validates and normalizes parsed JSON from `/release-notes.json`.
 */
export function parseReleaseNotes(data: unknown): ReleaseNotes | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const version = typeof record.version === 'string' ? record.version.trim() : '';
  if (!version) return null;

  const rawHighlights = record.highlights;
  const highlightsObj =
    rawHighlights && typeof rawHighlights === 'object'
      ? (rawHighlights as Record<string, unknown>)
      : {};

  const releaseDate =
    typeof record.releaseDate === 'string' && record.releaseDate.trim().length > 0
      ? record.releaseDate.trim()
      : undefined;

  const highlights: ReleaseNotes['highlights'] = {
    en: sanitizeStringList(highlightsObj.en),
    id: sanitizeStringList(highlightsObj.id),
  };

  for (const code of OPTIONAL_HIGHLIGHT_LOCALES) {
    const list = sanitizeStringList(highlightsObj[code]);
    if (list.length > 0) {
      highlights[code] = list;
    }
  }

  return {
    version,
    ...(releaseDate ? { releaseDate } : {}),
    highlights,
  };
}

/**
 * Fetches same-origin `/release-notes.json` bypassing HTTP cache so users on an
 * older bundle can inspect the incoming version and "What's New?" list before
 * accepting the update.
 */
export async function fetchLatestReleaseNotes(
  url: string = RELEASE_NOTES_URL,
): Promise<ReleaseNotes | null> {
  if (typeof fetch !== 'function') return null;
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!response.ok) return null;
    const contentType = (response.headers?.get('content-type') ?? '').toLowerCase();
    // Ignore SPA HTML fallbacks so release notes never parse garbage.
    if (contentType.includes('text/html')) return null;
    const parsed: unknown = await response.json();
    return parseReleaseNotes(parsed);
  } catch {
    return null;
  }
}
