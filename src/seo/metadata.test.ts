import { describe, expect, it } from 'vitest';
import {
  LOCALE_SEO_META,
  SEO_LOCALES,
  SITE_URL,
  buildStructuredData,
  getAlternateLinks,
  getCanonicalUrl,
  getLocaleFromPathname,
} from './metadata';
import { applyLocaleToHtml, generateSitemapXml } from './staticPages';

const SAMPLE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="https://www.anyconvert.my.id/" />
    <title>Old</title>
    <meta name="description" content="Old desc" />
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/assets/app-test.js"></script>
  </body>
</html>`;

describe('international SEO metadata & static generator', () => {
  it('defines complete, unique canonical metadata for all 8 locales', () => {
    const canonicals = new Set<string>();
    const hreflangs = new Set<string>();

    for (const locale of SEO_LOCALES) {
      const meta = LOCALE_SEO_META[locale];
      const canonical = getCanonicalUrl(locale);
      expect(canonical.startsWith(`${SITE_URL}/`)).toBe(true);
      expect(canonicals.has(canonical)).toBe(false);
      expect(hreflangs.has(meta.hreflang)).toBe(false);
      expect(meta.title.length).toBeGreaterThan(15);
      expect(meta.description.length).toBeGreaterThan(60);
      expect(meta.faq.length).toBeGreaterThanOrEqual(3);
      canonicals.add(canonical);
      hreflangs.add(meta.hreflang);
    }

    const alternates = getAlternateLinks();
    expect(alternates).toHaveLength(SEO_LOCALES.length + 1);
    expect(alternates.find((a) => a.hreflang === 'x-default')?.href).toBe(
      `${SITE_URL}/`,
    );
  });

  it('parses locale codes from URL pathnames accurately', () => {
    expect(getLocaleFromPathname('/')).toBeNull();
    expect(getLocaleFromPathname('/privacy-policy.html')).toBeNull();
    expect(getLocaleFromPathname('/id/')).toBe('id');
    expect(getLocaleFromPathname('/id')).toBe('id');
    expect(getLocaleFromPathname('/de/')).toBe('de');
    expect(getLocaleFromPathname('/zh/')).toBe('zh');
    expect(getLocaleFromPathname('/en/')).toBe('en');
    expect(getLocaleFromPathname('/fr/')).toBeNull();
  });

  it('transforms HTML per locale with valid JSON-LD, self canonical, reciprocal hreflang, and static fallback', () => {
    for (const locale of SEO_LOCALES) {
      const meta = LOCALE_SEO_META[locale];
      const out = applyLocaleToHtml(SAMPLE_HTML, locale);
      const canonical = getCanonicalUrl(locale);

      expect(out).toContain(`<html lang="${meta.htmlLang}">`);
      expect(out).not.toContain('notranslate');
      expect(out.match(/rel="canonical"/g)).toHaveLength(1);
      expect(out).toContain(`<link rel="canonical" href="${canonical}" />`);
      expect(out.match(/rel="alternate" hreflang="/g)).toHaveLength(
        SEO_LOCALES.length + 1,
      );
      expect(out).toContain(`data-seo-static="true"`);
      const escapedHeadline = meta.staticHeadline
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      expect(out).toContain(`<h1>${escapedHeadline}</h1>`);
      expect(out).toContain(`href="/id/"`);
      expect(out).toContain(`href="/de/"`);
      expect(out).toContain(`href="/ja/"`);

      const ldMatch = out.match(
        /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
      );
      expect(ldMatch).toBeTruthy();
      const parsed = JSON.parse(ldMatch![1]) as Array<Record<string, unknown>>;
      expect(parsed).toHaveLength(2);
      expect(parsed[0]['@type']).toBe('WebApplication');
      expect(parsed[0].url).toBe(canonical);
      expect(parsed[1]['@type']).toBe('FAQPage');
      expect((parsed[1].mainEntity as unknown[]).length).toBe(meta.faq.length);
    }

    const deSchemas = buildStructuredData('de');
    expect(deSchemas[0].inLanguage).toBe('de');
  });

  it('generates a well-formed hreflang sitemap containing all 8 locales and privacy policy', () => {
    const xml = generateSitemapXml('2026-12-25');
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');

    for (const locale of SEO_LOCALES) {
      expect(xml).toContain(`<loc>${getCanonicalUrl(locale)}</loc>`);
      expect(xml).toContain(`hreflang="${LOCALE_SEO_META[locale].hreflang}"`);
    }

    expect(xml).toContain(`hreflang="x-default" href="${SITE_URL}/"`);
    expect(xml).toContain(`<loc>${SITE_URL}/privacy-policy.html</loc>`);
  });
});
