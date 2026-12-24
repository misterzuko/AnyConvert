import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchLatestReleaseNotes,
  formatVersionLabel,
  parseReleaseNotes,
} from './releaseNotes';

describe('releaseNotes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formats semantic versions with a lowercase v prefix', () => {
    expect(formatVersionLabel('0.2.0')).toBe('v0.2.0');
    expect(formatVersionLabel('v1.0.0')).toBe('v1.0.0');
    expect(formatVersionLabel('V2.3.4')).toBe('v2.3.4');
    expect(formatVersionLabel('   ')).toBe('');
  });

  it('parses valid release notes JSON and filters empty strings', () => {
    const parsed = parseReleaseNotes({
      version: ' 0.2.0 ',
      releaseDate: ' 2026-12-20 ',
      highlights: {
        en: ['New update modal', '  ', 123],
        id: ['Layer update baru', ''],
      },
    });

    expect(parsed).toEqual({
      version: '0.2.0',
      releaseDate: '2026-12-20',
      highlights: {
        en: ['New update modal'],
        id: ['Layer update baru'],
      },
    });
  });

  it('parses highlights for all supported locales', () => {
    const parsed = parseReleaseNotes({
      version: '1.0.1',
      highlights: {
        en: ['EN note'],
        id: ['ID note'],
        ru: ['RU note'],
        hi: ['HI note'],
        fil: ['FIL note'],
        zh: ['ZH note'],
        ja: ['JA note'],
        de: ['DE note'],
      },
    });

    expect(parsed?.highlights).toEqual({
      en: ['EN note'],
      id: ['ID note'],
      ru: ['RU note'],
      hi: ['HI note'],
      fil: ['FIL note'],
      zh: ['ZH note'],
      ja: ['JA note'],
      de: ['DE note'],
    });
  });

  it('returns null for invalid release notes payloads', () => {
    expect(parseReleaseNotes(null)).toBeNull();
    expect(parseReleaseNotes({})).toBeNull();
    expect(parseReleaseNotes({ version: '  ' })).toBeNull();
  });

  it('fetches same-origin release notes with cache no-store', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          version: '0.3.0',
          highlights: { en: ['Fast update'], id: ['Update cepat'] },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const result = await fetchLatestReleaseNotes();
    expect(fetchSpy).toHaveBeenCalledWith('/release-notes.json', {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    expect(result?.version).toBe('0.3.0');
  });

  it('rejects SPA HTML fallback responses safely', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
    );

    expect(await fetchLatestReleaseNotes()).toBeNull();
  });

  it('returns null on network errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    expect(await fetchLatestReleaseNotes()).toBeNull();
  });
});
