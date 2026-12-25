import type { Locale } from '../i18n/types';
import {
  LOCALE_SEO_META,
  OG_IMAGE_URL,
  buildStructuredData,
  getAlternateLinks,
  getCanonicalUrl,
} from './metadata';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string, hreflang?: string): void {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.head.querySelector(selector) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (hreflang) {
      el.setAttribute('hreflang', hreflang);
    }
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function syncSeoHead(locale: Locale): void {
  if (typeof document === 'undefined') return;

  const meta = LOCALE_SEO_META[locale];
  const canonical = getCanonicalUrl(locale);

  document.documentElement.lang = meta.htmlLang;
  document.title = meta.title;

  upsertMeta('name', 'description', meta.description);
  upsertMeta('name', 'keywords', meta.keywords);
  upsertLink('canonical', canonical);

  upsertMeta('property', 'og:url', canonical);
  upsertMeta('property', 'og:title', meta.title);
  upsertMeta('property', 'og:description', meta.description);
  upsertMeta('property', 'og:locale', meta.ogLocale);
  upsertMeta('property', 'og:image', OG_IMAGE_URL);

  upsertMeta('name', 'twitter:title', meta.title);
  upsertMeta('name', 'twitter:description', meta.description);
  upsertMeta('name', 'twitter:image', OG_IMAGE_URL);

  for (const alt of getAlternateLinks()) {
    upsertLink('alternate', alt.href, alt.hreflang);
  }

  const ldScripts = document.head.querySelectorAll('script[type="application/ld+json"]');
  const schemas = buildStructuredData(locale);
  if (ldScripts.length === 1) {
    ldScripts[0].textContent = JSON.stringify(schemas);
  } else {
    ldScripts.forEach((node) => node.remove());
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(schemas);
    document.head.appendChild(script);
  }
}
