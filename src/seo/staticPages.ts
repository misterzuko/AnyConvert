import type { Locale } from '../i18n/types';
import {
  LOCALE_SEO_META,
  OG_IMAGE_URL,
  SEO_LOCALES,
  SITE_URL,
  SUPPORTED_FORMATS_SUMMARY,
  buildStructuredData,
  getAlternateLinks,
  getCanonicalUrl,
} from './metadata';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function renderHeadTags(locale: Locale): string {
  const meta = LOCALE_SEO_META[locale];
  const canonical = getCanonicalUrl(locale);
  const alternates = getAlternateLinks()
    .map(
      (alt) =>
        `    <link rel="alternate" hreflang="${escapeHtml(alt.hreflang)}" href="${escapeHtml(alt.href)}" />`,
    )
    .join('\n');
  const schemasJson = JSON.stringify(buildStructuredData(locale));

  return [
    `    <link rel="canonical" href="${escapeHtml(canonical)}" />`,
    alternates,
    `    <title>${escapeHtml(meta.title)}</title>`,
    `    <meta name="description" content="${escapeHtml(meta.description)}" />`,
    `    <meta name="keywords" content="${escapeHtml(meta.keywords)}" />`,
    `    <meta property="og:type" content="website" />`,
    `    <meta property="og:site_name" content="AnyConvert" />`,
    `    <meta property="og:locale" content="${escapeHtml(meta.ogLocale)}" />`,
    `    <meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `    <meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `    <meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `    <meta property="og:image" content="${escapeHtml(OG_IMAGE_URL)}" />`,
    `    <meta property="og:image:width" content="1200" />`,
    `    <meta property="og:image:height" content="630" />`,
    `    <meta property="og:image:alt" content="${escapeHtml(meta.staticHeadline)}" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `    <meta name="twitter:image" content="${escapeHtml(OG_IMAGE_URL)}" />`,
    `    <script type="application/ld+json">${schemasJson}</script>`,
  ].join('\n');
}

export function renderStaticFallbackMarkup(locale: Locale): string {
  const meta = LOCALE_SEO_META[locale];
  const faqHtml = meta.faq
    .map(
      (item) =>
        `<details><summary>${escapeHtml(item.question)}</summary><p>${escapeHtml(item.answer)}</p></details>`,
    )
    .join('');

  const langLinksHtml = SEO_LOCALES.map((code) => {
    const m = LOCALE_SEO_META[code];
    return `<a href="${escapeHtml(m.path)}" hreflang="${escapeHtml(m.hreflang)}" lang="${escapeHtml(m.htmlLang)}">${escapeHtml(m.nativeName)}</a>`;
  }).join(' · ');

  return `<main style="max-width:64rem;margin:0 auto;padding:3rem 1.25rem;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;color:#0f172a;line-height:1.6;"><h1>${escapeHtml(meta.staticHeadline)}</h1><p>${escapeHtml(meta.description)}</p><p><strong>${escapeHtml(meta.formatsLabel)}:</strong> ${escapeHtml(SUPPORTED_FORMATS_SUMMARY)}</p><section aria-label="${escapeHtml(meta.faqHeading)}"><h2>${escapeHtml(meta.faqHeading)}</h2>${faqHtml}</section><nav aria-label="${escapeHtml(meta.languagesLabel)}" style="margin-top:1.5rem;font-size:.875rem;">${langLinksHtml} · <a href="/privacy-policy.html">Privacy Policy</a></nav></main>`;
}

/**
 * Transforms an HTML document string (built by Vite) for a specific locale,
 * replacing <html lang>, SEO meta tags, hreflang cluster, JSON-LD, and the
 * initial static fallback HTML inside <div id="app">.
 */
export function applyLocaleToHtml(html: string, locale: Locale): string {
  const meta = LOCALE_SEO_META[locale];
  let out = html;

  out = out.replace(
    /<html\s+lang="[^"]*"[^>]*>/i,
    `<html lang="${escapeHtml(meta.htmlLang)}">`,
  );

  // Strip existing managed SEO tags so there are never duplicates.
  out = out
    .replace(/\s*<link\s+rel="canonical"[^>]*>/gi, '')
    .replace(/\s*<link\s+rel="alternate"\s+hreflang="[^"]*"[^>]*>/gi, '')
    .replace(/\s*<title>[\s\S]*?<\/title>/gi, '')
    .replace(/\s*<meta\s+name="description"[^>]*>/gi, '')
    .replace(/\s*<meta\s+name="keywords"[^>]*>/gi, '')
    .replace(/\s*<meta\s+property="og:[^"]*"[^>]*>/gi, '')
    .replace(/\s*<meta\s+name="twitter:[^"]*"[^>]*>/gi, '')
    .replace(
      /\s*<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/gi,
      '',
    );

  const headBlock = renderHeadTags(locale);
  out = out.replace(
    /(<meta\s+name="robots"[^>]*>)/i,
    `$1\n${headBlock}`,
  );

  out = out.replace(
    /<div\s+id="app"[^>]*>[\s\S]*?<\/div>/i,
    `<div id="app" data-seo-static="true">${renderStaticFallbackMarkup(locale)}</div>`,
  );

  return out;
}

export function generateSitemapXml(lastMod: string): string {
  const alternates = getAlternateLinks();
  const alternateLines = alternates
    .map(
      (alt) =>
        `    <xhtml:link rel="alternate" hreflang="${escapeXml(alt.hreflang)}" href="${escapeXml(alt.href)}" />`,
    )
    .join('\n');

  const localeEntries = SEO_LOCALES.map((locale) => {
    const loc = getCanonicalUrl(locale);
    const priority = locale === 'en' ? '1.0' : '0.9';
    return [
      '  <url>',
      `    <loc>${escapeXml(loc)}</loc>`,
      `    <lastmod>${escapeXml(lastMod)}</lastmod>`,
      '    <changefreq>weekly</changefreq>',
      `    <priority>${priority}</priority>`,
      alternateLines,
      '  </url>',
    ].join('\n');
  });

  const privacyEntry = [
    '  <url>',
    `    <loc>${escapeXml(`${SITE_URL}/privacy-policy.html`)}</loc>`,
    `    <lastmod>${escapeXml(lastMod)}</lastmod>`,
    '    <changefreq>monthly</changefreq>',
    '    <priority>0.3</priority>',
    '  </url>',
  ].join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...localeEntries,
    privacyEntry,
    '</urlset>',
    '',
  ].join('\n');
}
