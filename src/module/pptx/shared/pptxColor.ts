export interface RgbaColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
  a: number; // 0..1
}

export interface ThemeColorPalette {
  scheme: Record<string, string>;
  colorMap: Record<string, string>;
  majorFont?: string;
  minorFont?: string;
}

export const DEFAULT_THEME_PALETTE: ThemeColorPalette = {
  scheme: {
    dk1: '000000',
    lt1: 'FFFFFF',
    dk2: '1F497D',
    lt2: 'EEECE1',
    accent1: '4F81BD',
    accent2: 'C0504D',
    accent3: '9BBB59',
    accent4: '8064A2',
    accent5: '4BACC6',
    accent6: 'F79646',
    hlink: '0000FF',
    folHlink: '800080',
  },
  colorMap: {
    bg1: 'lt1',
    tx1: 'dk1',
    bg2: 'lt2',
    tx2: 'dk2',
    accent1: 'accent1',
    accent2: 'accent2',
    accent3: 'accent3',
    accent4: 'accent4',
    accent5: 'accent5',
    accent6: 'accent6',
    hlink: 'hlink',
    folHlink: 'folHlink',
  },
  majorFont: 'Calibri Light',
  minorFont: 'Calibri',
};

const PRESET_COLORS: Record<string, string> = {
  aliceBlue: 'F0F8FF',
  antiqueWhite: 'FAEBD7',
  aqua: '00FFFF',
  aquamarine: '7FFFD4',
  azure: 'F0FFFF',
  beige: 'F5F5DC',
  bisque: 'FFE4C4',
  black: '000000',
  blanchedAlmond: 'FFEBCD',
  blue: '0000FF',
  blueViolet: '8A2BE2',
  brown: 'A52A2A',
  burlyWood: 'DEB887',
  cadetBlue: '5F9EA0',
  chartreuse: '7FFF00',
  chocolate: 'D2691E',
  coral: 'FF7F50',
  cornflowerBlue: '6495ED',
  cornsilk: 'FFF8DC',
  crimson: 'DC143C',
  cyan: '00FFFF',
  darkBlue: '00008B',
  darkCyan: '008B8B',
  darkGoldenrod: 'B8860B',
  darkGray: 'A9A9A9',
  darkGreen: '006400',
  darkKhaki: 'BDB76B',
  darkMagenta: '8B008B',
  darkOliveGreen: '556B2F',
  darkOrange: 'FF8C00',
  darkOrchid: '9932CC',
  darkRed: '8B0000',
  darkSalmon: 'E9967A',
  darkSeaGreen: '8FBC8F',
  darkSlateBlue: '483D8B',
  darkSlateGray: '2F4F4F',
  darkTurquoise: '00CED1',
  darkViolet: '9400D3',
  deepPink: 'FF1493',
  deepSkyBlue: '00BFFF',
  dimGray: '696969',
  dkBlue: '00008B',
  dkCyan: '008B8B',
  dkGray: 'A9A9A9',
  dkGreen: '006400',
  dkMagenta: '8B008B',
  dkRed: '8B0000',
  dodgerBlue: '1E90FF',
  firebrick: 'B22222',
  floralWhite: 'FFFAF0',
  forestGreen: '228B22',
  fuchsia: 'FF00FF',
  gainsboro: 'DCDCDC',
  ghostWhite: 'F8F8FF',
  gold: 'FFD700',
  goldenrod: 'DAA520',
  gray: '808080',
  green: '008000',
  greenYellow: 'ADFF2F',
  honeydew: 'F0FFF0',
  hotPink: 'FF69B4',
  indianRed: 'CD5C5C',
  indigo: '4B0082',
  ivory: 'FFFFF0',
  khaki: 'F0E68C',
  lavender: 'E6E6FA',
  lavenderBlush: 'FFF0F5',
  lawnGreen: '7CFC00',
  lemonChiffon: 'FFFACD',
  lightBlue: 'ADD8E6',
  lightCoral: 'F08080',
  lightCyan: 'E0FFFF',
  lightGoldenrodYellow: 'FAFAD2',
  lightGray: 'D3D3D3',
  lightGreen: '90EE90',
  lightPink: 'FFB6C1',
  lightSalmon: 'FFA07A',
  lightSeaGreen: '20B2AA',
  lightSkyBlue: '87CEFA',
  lightSlateGray: '778899',
  lightSteelBlue: 'B0C4DE',
  lightYellow: 'FFFFE0',
  lime: '00FF00',
  limeGreen: '32CD32',
  linen: 'FAF0E6',
  ltBlue: 'ADD8E6',
  ltCyan: 'E0FFFF',
  ltGray: 'D3D3D3',
  ltGreen: '90EE90',
  ltPink: 'FFB6C1',
  ltYellow: 'FFFFE0',
  magenta: 'FF00FF',
  maroon: '800000',
  medAquamarine: '66CDAA',
  medBlue: '0000CD',
  mediumBlue: '0000CD',
  mediumOrchid: 'BA55D3',
  mediumPurple: '9370DB',
  mediumSeaGreen: '3CB371',
  mediumSlateBlue: '7B68EE',
  mediumSpringGreen: '00FA9A',
  mediumTurquoise: '48D1CC',
  mediumVioletRed: 'C71585',
  midnightBlue: '191970',
  mintCream: 'F5FFFA',
  mistyRose: 'FFE4E1',
  moccasin: 'FFE4B5',
  navajoWhite: 'FFDEAD',
  navy: '000080',
  oldLace: 'FDF5E6',
  olive: '808000',
  oliveDrab: '6B8E23',
  orange: 'FFA500',
  orangeRed: 'FF4500',
  orchid: 'DA70D6',
  paleGoldenrod: 'EEE8AA',
  paleGreen: '98FB98',
  paleTurquoise: 'AFEEEE',
  paleVioletRed: 'DB7093',
  papayaWhip: 'FFEFD5',
  peachPuff: 'FFDAB9',
  peru: 'CD853F',
  pink: 'FFC0CB',
  plum: 'DDA0DD',
  powderBlue: 'B0E0E6',
  purple: '800080',
  red: 'FF0000',
  rosyBrown: 'BC8F8F',
  royalBlue: '4169E1',
  saddleBrown: '8B4513',
  salmon: 'FA8072',
  sandyBrown: 'F4A460',
  seaGreen: '2E8B57',
  seaShell: 'FFF5EE',
  sienna: 'A0522D',
  silver: 'C0C0C0',
  skyBlue: '87CEEB',
  slateBlue: '6A5ACD',
  slateGray: '708090',
  snow: 'FFFAFA',
  springGreen: '00FF7F',
  steelBlue: '4682B4',
  tan: 'D2B48C',
  teal: '008080',
  thistle: 'D8BFD8',
  tomato: 'FF6347',
  turquoise: '40E0D0',
  violet: 'EE82EE',
  wheat: 'F5DEB3',
  white: 'FFFFFF',
  whiteSmoke: 'F5F5F5',
  yellow: 'FFFF00',
  yellowGreen: '9ACD32',
};

export function childElements(parent: Element, localName?: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (!localName || child.localName === localName) {
      out.push(child);
    }
  }
  return out;
}

export function firstChild(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.localName === localName) {
      return child;
    }
  }
  return null;
}

export function getAttr(el: Element, name: string): string | null {
  const direct = el.getAttribute(name);
  if (direct !== null) return direct;
  const colonIdx = name.indexOf(':');
  const local = colonIdx >= 0 ? name.slice(colonIdx + 1) : name;
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (attr.localName === local || attr.name === name) {
      return attr.value;
    }
  }
  return null;
}

export function parseHexRgb(hex: string): RgbaColor | null {
  const clean = hex.replace(/^#/, '').trim();
  if (clean.length === 6 && /^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
      a: 1,
    };
  }
  if (clean.length === 8 && /^[0-9a-fA-F]{8}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(2, 4), 16),
      g: parseInt(clean.slice(4, 6), 16),
      b: parseInt(clean.slice(6, 8), 16),
      a: parseInt(clean.slice(0, 2), 16) / 255,
    };
  }
  return null;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return [h, s, l];
}

function hueToRgb(p: number, q: number, t: number): number {
  let tn = t;
  if (tn < 0) tn += 1;
  if (tn > 1) tn -= 1;
  if (tn < 1 / 6) return p + (q - p) * 6 * tn;
  if (tn < 1 / 2) return q;
  if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const r = hueToRgb(p, q, h + 1 / 3);
  const g = hueToRgb(p, q, h);
  const b = hueToRgb(p, q, h - 1 / 3);
  return [
    Math.round(Math.min(255, Math.max(0, r * 255))),
    Math.round(Math.min(255, Math.max(0, g * 255))),
    Math.round(Math.min(255, Math.max(0, b * 255))),
  ];
}

function applyColorTransforms(base: RgbaColor, colorNode: Element): RgbaColor {
  let { r, g, b, a } = base;

  const children = childElements(colorNode);
  if (children.length === 0) return { r, g, b, a };

  for (const mod of children) {
    const valAttr = getAttr(mod, 'val');
    if (valAttr === null) continue;
    const pct = Number(valAttr) / 100000;
    if (!Number.isFinite(pct)) continue;

    switch (mod.localName) {
      case 'alpha':
        a = Math.min(1, Math.max(0, pct));
        break;
      case 'alphaMod':
        a = Math.min(1, Math.max(0, a * pct));
        break;
      case 'alphaOff':
        a = Math.min(1, Math.max(0, a + pct));
        break;
      case 'tint': {
        r = Math.round(r + (255 - r) * (1 - pct));
        g = Math.round(g + (255 - g) * (1 - pct));
        b = Math.round(b + (255 - b) * (1 - pct));
        break;
      }
      case 'shade': {
        r = Math.round(r * pct);
        g = Math.round(g * pct);
        b = Math.round(b * pct);
        break;
      }
      case 'lumMod': {
        const [h, s, l] = rgbToHsl(r, g, b);
        const nextL = Math.min(1, Math.max(0, l * pct));
        [r, g, b] = hslToRgb(h, s, nextL);
        break;
      }
      case 'lumOff': {
        const [h, s, l] = rgbToHsl(r, g, b);
        const nextL = Math.min(1, Math.max(0, l + pct));
        [r, g, b] = hslToRgb(h, s, nextL);
        break;
      }
      case 'satMod': {
        const [h, s, l] = rgbToHsl(r, g, b);
        const nextS = Math.min(1, Math.max(0, s * pct));
        [r, g, b] = hslToRgb(h, nextS, l);
        break;
      }
      default:
        break;
    }
  }

  return {
    r: Math.min(255, Math.max(0, Math.round(r))),
    g: Math.min(255, Math.max(0, Math.round(g))),
    b: Math.min(255, Math.max(0, Math.round(b))),
    a: Math.min(1, Math.max(0, a)),
  };
}

export function resolveColorElement(
  parentWithColorChild: Element | null | undefined,
  palette: ThemeColorPalette,
  phColor?: RgbaColor,
): RgbaColor | null {
  if (!parentWithColorChild) return null;

  for (const child of childElements(parentWithColorChild)) {
    let base: RgbaColor | null = null;

    if (child.localName === 'srgbClr') {
      const val = getAttr(child, 'val');
      if (val) base = parseHexRgb(val);
    } else if (child.localName === 'schemeClr') {
      const val = getAttr(child, 'val');
      if (val === 'phClr' && phColor) {
        base = { ...phColor };
      } else if (val) {
        const mapped = palette.colorMap[val] ?? val;
        const hex = palette.scheme[mapped] ?? palette.scheme[val];
        if (hex) base = parseHexRgb(hex);
      }
    } else if (child.localName === 'prstClr') {
      const val = getAttr(child, 'val');
      if (val && PRESET_COLORS[val]) {
        base = parseHexRgb(PRESET_COLORS[val]);
      }
    } else if (child.localName === 'sysClr') {
      const lastClr = getAttr(child, 'lastClr');
      const val = getAttr(child, 'val');
      if (lastClr) base = parseHexRgb(lastClr);
      else if (val === 'windowText') base = { r: 0, g: 0, b: 0, a: 1 };
      else if (val === 'window') base = { r: 255, g: 255, b: 255, a: 1 };
    } else if (child.localName === 'scrgbClr') {
      const r = Number(getAttr(child, 'r') ?? 0) / 100000;
      const g = Number(getAttr(child, 'g') ?? 0) / 100000;
      const b = Number(getAttr(child, 'b') ?? 0) / 100000;
      base = {
        r: Math.round(Math.min(1, Math.max(0, r)) * 255),
        g: Math.round(Math.min(1, Math.max(0, g)) * 255),
        b: Math.round(Math.min(1, Math.max(0, b)) * 255),
        a: 1,
      };
    }

    if (base) {
      return applyColorTransforms(base, child);
    }
  }

  return null;
}

export function rgbaToCss(color: RgbaColor): string {
  if (color.a >= 0.999) {
    return `rgb(${color.r}, ${color.g}, ${color.b})`;
  }
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${Number(color.a.toFixed(3))})`;
}

export function blendOverWhite(color: RgbaColor): { r: number; g: number; b: number } {
  const alpha = Math.min(1, Math.max(0, color.a));
  return {
    r: (color.r * alpha + 255 * (1 - alpha)) / 255,
    g: (color.g * alpha + 255 * (1 - alpha)) / 255,
    b: (color.b * alpha + 255 * (1 - alpha)) / 255,
  };
}
