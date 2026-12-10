import fontkit from '@pdf-lib/fontkit';
import {
  PDFDocument,
  StandardFonts,
  type PDFFont,
} from 'pdf-lib';

export type FontVariant = 'regular' | 'bold' | 'italic' | 'boldItalic';
export type MetricFontGroup = 'carlito' | 'caladea' | 'sans' | 'serif' | 'mono';

const VARIANT_SUFFIX: Record<FontVariant, string> = {
  regular: 'Regular',
  bold: 'Bold',
  italic: 'Italic',
  boldItalic: 'BoldItalic',
};

const GROUP_PREFIX: Record<MetricFontGroup, string> = {
  carlito: 'Carlito',
  caladea: 'Caladea',
  sans: 'LiberationSans',
  serif: 'LiberationSerif',
  mono: 'LiberationMono',
};

const localFontFetchCache = new Map<string, Promise<Uint8Array | null>>();

export function toFontVariant(bold?: boolean, italic?: boolean): FontVariant {
  if (bold && italic) return 'boldItalic';
  if (bold) return 'bold';
  if (italic) return 'italic';
  return 'regular';
}

export function resolveMetricFontGroup(fontFamily?: string): MetricFontGroup {
  if (!fontFamily) return 'carlito';
  const lower = fontFamily.toLowerCase();

  if (lower.includes('calibri') || lower.includes('carlito')) {
    return 'carlito';
  }
  if (
    lower.includes('cambria') ||
    lower.includes('caladea') ||
    lower.includes('georgia')
  ) {
    return 'caladea';
  }
  if (
    lower.includes('consolas') ||
    lower.includes('courier') ||
    lower.includes('menlo') ||
    lower.includes('monaco') ||
    lower.includes('lucida console') ||
    lower.includes('dejavu sans mono') ||
    lower.includes('fira code') ||
    lower.includes('source code') ||
    lower.includes('liberation mono') ||
    lower.includes('monospace')
  ) {
    return 'mono';
  }
  if (
    lower.includes('times') ||
    lower.includes('garamond') ||
    lower.includes('palatino') ||
    lower.includes('book antiqua') ||
    lower.includes('century schoolbook') ||
    lower.includes('liberation serif') ||
    (lower.includes('serif') && !lower.includes('sans'))
  ) {
    return 'serif';
  }
  return 'sans';
}

export function getMetricFontFileName(
  group: MetricFontGroup,
  variant: FontVariant,
): string {
  return `${GROUP_PREFIX[group]}-${VARIANT_SUFFIX[variant]}.ttf`;
}

export function getCssAliasFamilyForGroup(group: MetricFontGroup): string {
  switch (group) {
    case 'carlito':
      return 'Carlito';
    case 'caladea':
      return 'Caladea';
    case 'mono':
      return 'Liberation Mono';
    case 'serif':
      return 'Liberation Serif';
    case 'sans':
      return 'Liberation Sans';
  }
}

export async function fetchLocalFontBytes(
  fileName: string,
): Promise<Uint8Array | null> {
  if (typeof fetch !== 'function') return null;

  // Avoid failing fetches on non-HTTP origins (e.g. jsdom about:blank)
  if (
    typeof window !== 'undefined' &&
    window.location &&
    !/^https?:/i.test(window.location.protocol)
  ) {
    return null;
  }

  let pending = localFontFetchCache.get(fileName);
  if (!pending) {
    pending = (async () => {
      try {
        const base =
          typeof self !== 'undefined' && self.location?.href
            ? self.location.href
            : 'http://localhost/';
        const url = new URL(`/fonts/${fileName}`, base).toString();
        const res = await fetch(url);
        if (!res.ok) return null;
        return new Uint8Array(await res.arrayBuffer());
      } catch {
        return null;
      }
    })();
    localFontFetchCache.set(fileName, pending);
  }
  return pending;
}

export function sanitizeWinAnsiFallback(text: string): string {
  return text
    .replace(/\t/g, '    ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?');
}

export interface EmbeddedFontEntry {
  font: PDFFont;
  isCustomUnicode: boolean;
  supportedCodePoints?: Set<number>;
}

const STANDARD_LOCAL_REPLACEMENT_FAMILIES = new Set([
  'carlito',
  'calibri',
  'calibri light',
  'caladea',
  'cambria',
  'liberation sans',
  'arial',
  'helvetica',
  'segoe ui',
  'tahoma',
  'verdana',
  'liberation serif',
  'times new roman',
  'georgia',
  'liberation mono',
  'courier new',
  'consolas',
]);

/**
 * Manages fontkit registration, custom embedded DOCX fonts, local metric-compatible
 * TTF fonts, and StandardFonts fallback inside a single `PDFDocument`.
 */
export class PdfFontResolver {
  private readonly pdfDoc: PDFDocument;
  private readonly customBuffers = new Map<string, Uint8Array>();
  private readonly embeddedCache = new Map<string, Promise<EmbeddedFontEntry>>();
  private fontkitRegistered = false;

  constructor(
    pdfDoc: PDFDocument,
    preloadedFonts?: Record<string, Uint8Array>,
  ) {
    this.pdfDoc = pdfDoc;
    if (preloadedFonts) {
      for (const [key, bytes] of Object.entries(preloadedFonts)) {
        this.customBuffers.set(key.toLowerCase(), bytes);
      }
    }
  }

  registerEmbeddedFontBytes(key: string, bytes: Uint8Array): void {
    this.customBuffers.set(key.toLowerCase(), bytes);
  }

  private ensureFontkit(): void {
    if (!this.fontkitRegistered) {
      this.pdfDoc.registerFontkit(
        fontkit as unknown as Parameters<PDFDocument['registerFontkit']>[0],
      );
      this.fontkitRegistered = true;
    }
  }

  async resolveFont(
    fontFamily?: string,
    bold?: boolean,
    italic?: boolean,
  ): Promise<EmbeddedFontEntry> {
    const variant = toFontVariant(bold, italic);
    const familyLower = (fontFamily ?? '').trim().toLowerCase();
    const cacheKey = `${familyLower || 'default'}::${variant}`;

    let pending = this.embeddedCache.get(cacheKey);
    if (!pending) {
      pending = this.loadAndEmbedFont(familyLower, variant);
      this.embeddedCache.set(cacheKey, pending);
    }
    return pending;
  }

  private async embedCustomBytes(
    bytes: Uint8Array,
    subset = false,
  ): Promise<EmbeddedFontEntry> {
    this.ensureFontkit();
    const font = await this.pdfDoc.embedFont(bytes, {
      subset,
      features: {
        kern: false,
        liga: false,
        clig: false,
        calt: false,
        dlig: false,
        rlig: false,
      },
    });
    let supportedCodePoints: Set<number> | undefined;
    try {
      const chars = font.getCharacterSet();
      if (chars.length === 0) {
        throw new Error('Empty character set in embedded font');
      }
      supportedCodePoints = new Set(chars);
    } catch (err) {
      if (!subset) {
        throw err;
      }
      supportedCodePoints = undefined;
    }
    return { font, isCustomUnicode: true, supportedCodePoints };
  }

  private async loadAndEmbedFont(
    familyLower: string,
    variant: FontVariant,
  ): Promise<EmbeddedFontEntry> {
    // Prefer complete verified local TTFs over partial Word .odttf subsets for
    // standard Office font families so glyphs and ToUnicode maps never corrupt.
    const preferLocalMetric = STANDARD_LOCAL_REPLACEMENT_FAMILIES.has(familyLower);

    if (!preferLocalMetric) {
      const directCandidates = [
        `${familyLower}::${variant}`,
        `${familyLower}::regular`,
        familyLower,
      ].filter(Boolean);

      for (const key of directCandidates) {
        const buf = this.customBuffers.get(key);
        if (buf && buf.length > 0) {
          try {
            return await this.embedCustomBytes(buf, false);
          } catch {
            // Continue to local metric-compatible TTF
          }
        }
      }
    }

    // 2. Check metric-compatible local TTFs (from preload or /fonts/)
    // Always embed with { subset: false } because @pdf-lib/fontkit's TTFSubset
    // corrupts glyf/loca offsets on fonts like Carlito, leaving missing glyphs.
    const group = resolveMetricFontGroup(familyLower);
    const fileName = getMetricFontFileName(group, variant);
    const localBytes =
      this.customBuffers.get(fileName.toLowerCase()) ??
      (await fetchLocalFontBytes(fileName));

    if (localBytes && localBytes.length > 0) {
      try {
        return await this.embedCustomBytes(localBytes, false);
      } catch {
        // Fallback to StandardFonts below
      }
    }

    // Also try Regular of the same group if a bold/italic TTF wasn't provided in tests
    if (variant !== 'regular') {
      const regularName = getMetricFontFileName(group, 'regular');
      const regBytes =
        this.customBuffers.get(regularName.toLowerCase()) ??
        (await fetchLocalFontBytes(regularName));
      if (regBytes && regBytes.length > 0) {
        try {
          return await this.embedCustomBytes(regBytes, false);
        } catch {
          // Fallback to StandardFonts
        }
      }
    }

    // 3. Final StandardFonts fallback
    let stdFont = StandardFonts.Helvetica;
    if (group === 'mono') {
      if (variant === 'boldItalic') stdFont = StandardFonts.CourierBoldOblique;
      else if (variant === 'bold') stdFont = StandardFonts.CourierBold;
      else if (variant === 'italic') stdFont = StandardFonts.CourierOblique;
      else stdFont = StandardFonts.Courier;
    } else if (group === 'serif' || group === 'caladea') {
      if (variant === 'boldItalic') stdFont = StandardFonts.TimesRomanBoldItalic;
      else if (variant === 'bold') stdFont = StandardFonts.TimesRomanBold;
      else if (variant === 'italic') stdFont = StandardFonts.TimesRomanItalic;
      else stdFont = StandardFonts.TimesRoman;
    } else {
      if (variant === 'boldItalic') stdFont = StandardFonts.HelveticaBoldOblique;
      else if (variant === 'bold') stdFont = StandardFonts.HelveticaBold;
      else if (variant === 'italic') stdFont = StandardFonts.HelveticaOblique;
      else stdFont = StandardFonts.Helvetica;
    }

    const font = await this.pdfDoc.embedFont(stdFont);
    return { font, isCustomUnicode: false };
  }
}

const SYMBOL_FALLBACKS: Record<string, string> = {
  '\u2713': '√',
  '\u2714': '√',
  '\u2717': '×',
  '\u2718': '×',
  '\u2610': '[ ]',
  '\u2611': '[√]',
  '\u2612': '[×]',
  '\u2192': '->',
  '\u2190': '<-',
};

/**
 * Safely encode text for `entry.font`, replacing unencodable or missing
 * codepoints so `widthOfTextAtSize` and `drawText` never throw or draw `.notdef`.
 */
export function makeEncodableText(
  entry: EmbeddedFontEntry,
  text: string,
): string {
  const normalized = text.replace(/\t/g, '    ').replace(/\u00A0/g, ' ');
  if (!entry.isCustomUnicode) {
    return sanitizeWinAnsiFallback(normalized);
  }
  const charset = entry.supportedCodePoints;
  let out = '';
  for (const ch of normalized) {
    const cp = ch.codePointAt(0);
    if (cp === undefined || ch === '\n' || ch === '\r') {
      out += ch;
      continue;
    }
    if (!charset || charset.has(cp)) {
      out += ch;
      continue;
    }
    const sub = SYMBOL_FALLBACKS[ch];
    if (sub) {
      for (const sch of sub) {
        const scp = sch.codePointAt(0);
        out += scp !== undefined && (!charset || charset.has(scp)) ? sch : '?';
      }
    } else {
      out += '?';
    }
  }
  try {
    entry.font.encodeText(out);
    return out;
  } catch {
    return sanitizeWinAnsiFallback(out);
  }
}

/**
 * Return `true` when `text` contains non-ASCII characters (e.g. CJK, Arabic,
 * Emoji, Wingdings) that cannot be encoded or replaced cleanly by `entry.font`.
 */
export function hasUnsupportedGlyphs(
  entry: EmbeddedFontEntry,
  text: string,
): boolean {
  const normalized = text.replace(/\t/g, '    ').replace(/\u00A0/g, ' ');
  if (!entry.isCustomUnicode) {
    return /[^\x20-\x7E\xA0-\xFF\s\u2018\u2019\u201C\u201D\u2013\u2014\u2026\u2022]/.test(
      normalized,
    );
  }
  const charset = entry.supportedCodePoints;
  if (!charset) return false;
  for (const ch of normalized) {
    if (ch === '?' || /\s/.test(ch)) continue;
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    if (charset.has(cp)) continue;
    const sub = SYMBOL_FALLBACKS[ch];
    if (sub && [...sub].every((sch) => charset.has(sch.codePointAt(0) ?? -1))) {
      continue;
    }
    return true;
  }
  return false;
}
