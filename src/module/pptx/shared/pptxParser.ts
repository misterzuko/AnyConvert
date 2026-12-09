import JSZip from 'jszip';
import { bytesToBlob } from '../../shared/bufferUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import { ConverterError } from '../../types';
import {
  childElements,
  DEFAULT_THEME_PALETTE,
  firstChild,
  getAttr,
  resolveColorElement,
  type RgbaColor,
  type ThemeColorPalette,
} from './pptxColor';
import {
  buildCustomGeometryPath,
  buildPresetGeometryPath,
  parseAdjustValues,
} from './pptxGeometry';

const EMU_PER_PX = 9525; // 96 DPI (914400 / 96)
const EMU_PER_PT = 12700; // 72 DPI (914400 / 72)

export const PPTX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export function isLikelyPptxFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.pptx') ||
    file.type === PPTX_MIME_TYPE ||
    file.type === 'application/x-pptx'
  );
}

export interface Transform2D {
  x: number;
  y: number;
  w: number;
  h: number;
  rotDeg: number;
  flipH: boolean;
  flipV: boolean;
}

export type ParsedFill =
  | { type: 'none' }
  | { type: 'solid'; color: RgbaColor }
  | {
      type: 'gradient';
      angleDeg: number;
      stops: Array<{ pos: number; color: RgbaColor }>;
      radial?: boolean;
    }
  | {
      type: 'image';
      dataUrl: string;
      mimeType: string;
      bytes: Uint8Array;
      crop?: { l: number; t: number; r: number; b: number };
    };

export type ArrowType = 'none' | 'triangle' | 'stealth' | 'diamond' | 'oval' | 'open';

export interface ParsedStroke {
  widthPx: number;
  color: RgbaColor;
  dash: 'solid' | 'dash' | 'dot' | 'dashDot';
  headArrow?: ArrowType;
  tailArrow?: ArrowType;
}

export interface ParsedTextRun {
  text: string;
  fontFamily: string;
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  baseline: number; // >0 superscript, <0 subscript
  color: RgbaColor;
  isBreak?: boolean;
}

export interface ParsedParagraph {
  align: 'left' | 'center' | 'right' | 'justify';
  level: number;
  marginLeftPx: number;
  indentPx: number;
  spaceBeforePt: number;
  spaceAfterPt: number;
  lineHeight: number;
  bulletChar?: string;
  bulletAutoNum?: { type: string; startAt: number; index: number };
  bulletColor?: RgbaColor;
  runs: ParsedTextRun[];
}

export interface ParsedTextBody {
  anchor: 'top' | 'middle' | 'bottom';
  wrap: boolean;
  padLeftPx: number;
  padTopPx: number;
  padRightPx: number;
  padBottomPx: number;
  paragraphs: ParsedParagraph[];
}

export interface PptxShapeElement {
  kind: 'shape';
  transform: Transform2D;
  preset: string;
  pathD: string;
  isLineOnly: boolean;
  fill: ParsedFill;
  stroke: ParsedStroke | null;
  textBody: ParsedTextBody | null;
}

export interface PptxImageElement {
  kind: 'image';
  transform: Transform2D;
  dataUrl: string;
  mimeType: string;
  bytes: Uint8Array;
  opacity: number;
  clipPreset: string;
  crop?: { l: number; t: number; r: number; b: number };
  stroke: ParsedStroke | null;
}

export interface PptxTableCell {
  colSpan: number;
  rowSpan: number;
  mergedOut: boolean;
  fill: ParsedFill;
  borders: {
    top: ParsedStroke | null;
    right: ParsedStroke | null;
    bottom: ParsedStroke | null;
    left: ParsedStroke | null;
  };
  textBody: ParsedTextBody;
}

export interface PptxTableElement {
  kind: 'table';
  transform: Transform2D;
  colWidthsPx: number[];
  rows: Array<{ heightPx: number; cells: PptxTableCell[] }>;
}

export interface PptxChartSeries {
  name: string;
  values: number[];
  color: RgbaColor;
}

export interface PptxChartElement {
  kind: 'chart';
  transform: Transform2D;
  chartType: 'bar' | 'line' | 'pie';
  title?: string;
  categories: string[];
  series: PptxChartSeries[];
}

export interface PptxGroupElement {
  kind: 'group';
  transform: Transform2D;
  chX: number;
  chY: number;
  chW: number;
  chH: number;
  children: SlideElement[];
}

export type SlideElement =
  | PptxShapeElement
  | PptxImageElement
  | PptxTableElement
  | PptxChartElement
  | PptxGroupElement;

export interface ParsedSlide {
  slideNumber: number;
  widthPx: number;
  heightPx: number;
  widthPt: number;
  heightPt: number;
  background: ParsedFill | null;
  elements: SlideElement[];
}

export interface ParsedPresentation {
  slideCount: number;
  widthPx: number;
  heightPx: number;
  widthPt: number;
  heightPt: number;
  slides: ParsedSlide[];
  /** Release any Blob object URLs created for embedded media assets. */
  cleanup?: () => void;
}

type RelsMap = Record<string, string>;

interface PlaceholderStyleInfo {
  transform?: Transform2D;
  lstStyleEl?: Element | null;
  txBodyEl?: Element | null;
}

interface ParsedLayoutOrMaster {
  path: string;
  doc: Document;
  rels: RelsMap;
  palette: ThemeColorPalette;
  bgEl: Element | null;
  decorativeElements: SlideElement[];
  placeholdersByType: Map<string, PlaceholderStyleInfo>;
  placeholdersByIdx: Map<string, PlaceholderStyleInfo>;
  txStyles?: {
    titleStyle: Element | null;
    bodyStyle: Element | null;
    otherStyle: Element | null;
  };
}

function normalizeZipPath(baseDir: string, target: string): string {
  const cleanTarget = target.replace(/\\/g, '/');
  if (cleanTarget.startsWith('/')) {
    return cleanTarget.replace(/^\/+/, '');
  }
  const combined = baseDir ? `${baseDir}/${cleanTarget}` : cleanTarget;
  const parts = combined.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

function getDirName(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx >= 0 ? filePath.slice(0, idx) : '';
}

function getRelsPath(partPath: string): string {
  const idx = partPath.lastIndexOf('/');
  if (idx < 0) return `_rels/${partPath}.rels`;
  return `${partPath.slice(0, idx)}/_rels/${partPath.slice(idx + 1)}.rels`;
}

function parseXml(xmlText: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(xmlText, 'application/xml');
}

async function readZipText(zip: JSZip, path: string): Promise<string | null> {
  const file = zip.file(path);
  if (!file) return null;
  return file.async('string');
}

async function readZipXml(zip: JSZip, path: string): Promise<Document | null> {
  const text = await readZipText(zip, path);
  if (!text) return null;
  return parseXml(text);
}

async function readRels(zip: JSZip, partPath: string): Promise<RelsMap> {
  const relsPath = getRelsPath(partPath);
  const doc = await readZipXml(zip, relsPath);
  if (!doc) return {};

  const baseDir = getDirName(partPath);
  const map: RelsMap = {};
  const root = doc.documentElement;
  if (!root) return map;

  for (const rel of childElements(root, 'Relationship')) {
    const id = getAttr(rel, 'Id');
    const target = getAttr(rel, 'Target');
    const targetMode = getAttr(rel, 'TargetMode');
    if (!id || !target || targetMode === 'External') continue;
    map[id] = normalizeZipPath(baseDir, target);
  }
  return map;
}

function detectImageMime(path: string, bytes: Uint8Array): string | null {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.emf') || lower.endsWith('.wmf')) return null;

  if (bytes.length >= 4) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'image/png';
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
      return 'image/gif';
    }
  }
  return null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x4000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

interface MediaAsset {
  dataUrl: string;
  mimeType: string;
  bytes: Uint8Array;
}

async function loadMediaAsset(
  zip: JSZip,
  path: string,
  cache: Map<string, MediaAsset | null>,
): Promise<MediaAsset | null> {
  if (cache.has(path)) return cache.get(path) ?? null;
  const entry = zip.file(path);
  if (!entry) {
    cache.set(path, null);
    return null;
  }
  const raw = await entry.async('uint8array');
  const mime = detectImageMime(path, raw);
  if (!mime) {
    cache.set(path, null);
    return null;
  }
  const dataUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(bytesToBlob(raw, mime))
      : `data:${mime};base64,${bytesToBase64(raw)}`;
  const asset: MediaAsset = { dataUrl, mimeType: mime, bytes: raw };
  cache.set(path, asset);
  return asset;
}

function parseThemePalette(themeDoc: Document | null): ThemeColorPalette {
  const palette: ThemeColorPalette = {
    scheme: { ...DEFAULT_THEME_PALETTE.scheme },
    colorMap: { ...DEFAULT_THEME_PALETTE.colorMap },
    majorFont: DEFAULT_THEME_PALETTE.majorFont,
    minorFont: DEFAULT_THEME_PALETTE.minorFont,
  };
  if (!themeDoc?.documentElement) return palette;

  const themeElements = firstChild(themeDoc.documentElement, 'themeElements');
  if (!themeElements) return palette;

  const clrScheme = firstChild(themeElements, 'clrScheme');
  if (clrScheme) {
    for (const entry of childElements(clrScheme)) {
      const key = entry.localName;
      const srgb = firstChild(entry, 'srgbClr');
      const sys = firstChild(entry, 'sysClr');
      const val = srgb
        ? getAttr(srgb, 'val')
        : sys
          ? getAttr(sys, 'lastClr')
          : null;
      if (val && /^[0-9a-fA-F]{6}$/.test(val)) {
        palette.scheme[key] = val.toUpperCase();
      }
    }
  }

  const fontScheme = firstChild(themeElements, 'fontScheme');
  if (fontScheme) {
    const major = firstChild(fontScheme, 'majorFont');
    const minor = firstChild(fontScheme, 'minorFont');
    const majorLatin = major ? firstChild(major, 'latin') : null;
    const minorLatin = minor ? firstChild(minor, 'latin') : null;
    const majorFace = majorLatin ? getAttr(majorLatin, 'typeface') : null;
    const minorFace = minorLatin ? getAttr(minorLatin, 'typeface') : null;
    if (majorFace) palette.majorFont = majorFace;
    if (minorFace) palette.minorFont = minorFace;
  }

  return palette;
}

function applyClrMapElement(
  basePalette: ThemeColorPalette,
  clrMapEl: Element | null,
): ThemeColorPalette {
  if (!clrMapEl) return basePalette;
  const nextMap = { ...basePalette.colorMap };
  for (let i = 0; i < clrMapEl.attributes.length; i++) {
    const attr = clrMapEl.attributes[i];
    if (attr.localName && attr.value) {
      nextMap[attr.localName] = attr.value;
    }
  }
  return {
    scheme: basePalette.scheme,
    colorMap: nextMap,
    majorFont: basePalette.majorFont,
    minorFont: basePalette.minorFont,
  };
}

function parseTransform(xfrmEl: Element | null | undefined): Transform2D | null {
  if (!xfrmEl) return null;
  const off = firstChild(xfrmEl, 'off');
  const ext = firstChild(xfrmEl, 'ext');
  if (!off || !ext) return null;

  const x = Number(getAttr(off, 'x') ?? 0) / EMU_PER_PX;
  const y = Number(getAttr(off, 'y') ?? 0) / EMU_PER_PX;
  const w = Number(getAttr(ext, 'cx') ?? 0) / EMU_PER_PX;
  const h = Number(getAttr(ext, 'cy') ?? 0) / EMU_PER_PX;
  const rotDeg = Number(getAttr(xfrmEl, 'rot') ?? 0) / 60000;
  const flipH = getAttr(xfrmEl, 'flipH') === '1' || getAttr(xfrmEl, 'flipH') === 'true';
  const flipV = getAttr(xfrmEl, 'flipV') === '1' || getAttr(xfrmEl, 'flipV') === 'true';

  return {
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
    w: Number.isFinite(w) ? Math.max(0, w) : 0,
    h: Number.isFinite(h) ? Math.max(0, h) : 0,
    rotDeg: Number.isFinite(rotDeg) ? rotDeg : 0,
    flipH,
    flipV,
  };
}

function parseCropRect(srcRectEl: Element | null): { l: number; t: number; r: number; b: number } | undefined {
  if (!srcRectEl) return undefined;
  const l = Math.max(0, Number(getAttr(srcRectEl, 'l') ?? 0) / 100000);
  const t = Math.max(0, Number(getAttr(srcRectEl, 't') ?? 0) / 100000);
  const r = Math.max(0, Number(getAttr(srcRectEl, 'r') ?? 0) / 100000);
  const b = Math.max(0, Number(getAttr(srcRectEl, 'b') ?? 0) / 100000);
  if (l === 0 && t === 0 && r === 0 && b === 0) return undefined;
  if (l + r >= 0.98 || t + b >= 0.98) return undefined;
  return { l, t, r, b };
}

async function parseFillFromContainer(
  containerEl: Element,
  rels: RelsMap,
  palette: ThemeColorPalette,
  zip: JSZip,
  mediaCache: Map<string, MediaAsset | null>,
  phColor?: RgbaColor,
): Promise<ParsedFill | null> {
  if (firstChild(containerEl, 'noFill')) {
    return { type: 'none' };
  }

  const solid = firstChild(containerEl, 'solidFill');
  if (solid) {
    const color = resolveColorElement(solid, palette, phColor);
    if (color) return { type: 'solid', color };
  }

  const grad = firstChild(containerEl, 'gradFill');
  if (grad) {
    const gsLst = firstChild(grad, 'gsLst');
    const stops: Array<{ pos: number; color: RgbaColor }> = [];
    if (gsLst) {
      for (const gs of childElements(gsLst, 'gs')) {
        const pos = Math.min(1, Math.max(0, Number(getAttr(gs, 'pos') ?? 0) / 100000));
        const color = resolveColorElement(gs, palette, phColor);
        if (color) stops.push({ pos, color });
      }
    }
    stops.sort((a, b) => a.pos - b.pos);

    const lin = firstChild(grad, 'lin');
    const path = firstChild(grad, 'path');
    // OOXML lin/@ang is clockwise from +X (left->right = 0, top->bottom = 90deg = 5400000).
    // CSS linear-gradient is clockwise from top (+90deg relative to +X).
    const ooxmlDeg = lin ? Number(getAttr(lin, 'ang') ?? 0) / 60000 : 90;
    const cssAngle = (ooxmlDeg + 90) % 360;

    if (stops.length > 0) {
      return {
        type: 'gradient',
        angleDeg: cssAngle,
        stops,
        radial: Boolean(path && !lin),
      };
    }
  }

  const blipFill = firstChild(containerEl, 'blipFill');
  if (blipFill) {
    const blip = firstChild(blipFill, 'blip');
    const embedId = blip ? getAttr(blip, 'embed') : null;
    if (embedId && rels[embedId]) {
      const asset = await loadMediaAsset(zip, rels[embedId], mediaCache);
      if (asset) {
        const crop = parseCropRect(firstChild(blipFill, 'srcRect'));
        return {
          type: 'image',
          dataUrl: asset.dataUrl,
          mimeType: asset.mimeType,
          bytes: asset.bytes,
          crop,
        };
      }
    }
  }

  return null;
}

function parseArrowType(el: Element | null): ArrowType | undefined {
  if (!el) return undefined;
  const t = getAttr(el, 'type');
  if (!t || t === 'none') return undefined;
  if (t === 'triangle' || t === 'stealth' || t === 'diamond' || t === 'oval' || t === 'open' || t === 'arrow') {
    return t === 'arrow' ? 'open' : t;
  }
  return 'triangle';
}

function parseStroke(
  lnEl: Element | null,
  palette: ThemeColorPalette,
  phColor?: RgbaColor,
): ParsedStroke | null {
  if (!lnEl) return null;
  if (firstChild(lnEl, 'noFill')) return null;

  const solid = firstChild(lnEl, 'solidFill');
  const color = solid ? resolveColorElement(solid, palette, phColor) : phColor ?? null;
  if (!color) return null;

  const wAttr = getAttr(lnEl, 'w');
  const widthPx = wAttr !== null ? Math.max(0.75, Number(wAttr) / EMU_PER_PX) : 1;

  const prstDash = firstChild(lnEl, 'prstDash');
  const dashVal = prstDash ? getAttr(prstDash, 'val') : null;
  let dash: ParsedStroke['dash'] = 'solid';
  if (dashVal === 'dot' || dashVal === 'sysDot') dash = 'dot';
  else if (dashVal === 'dashDot' || dashVal === 'lgDashDot' || dashVal === 'sysDashDot') dash = 'dashDot';
  else if (dashVal && dashVal !== 'solid') dash = 'dash';

  return {
    widthPx,
    color,
    dash,
    headArrow: parseArrowType(firstChild(lnEl, 'headEnd')),
    tailArrow: parseArrowType(firstChild(lnEl, 'tailEnd')),
  };
}

function getLevelStyleEl(
  lstStyleEl: Element | null | undefined,
  level: number,
): Element | null {
  if (!lstStyleEl) return null;
  const tag = `lvl${Math.min(9, Math.max(1, level + 1))}pPr`;
  return firstChild(lstStyleEl, tag) ?? firstChild(lstStyleEl, 'defPPr');
}

function resolveFontFamily(
  typeface: string | null | undefined,
  palette: ThemeColorPalette,
  isTitlePlaceholder: boolean,
): string {
  if (!typeface) {
    return isTitlePlaceholder
      ? (palette.majorFont ?? 'Calibri Light, sans-serif')
      : (palette.minorFont ?? 'Calibri, sans-serif');
  }
  if (typeface.startsWith('+mj')) return palette.majorFont ?? 'Calibri Light, sans-serif';
  if (typeface.startsWith('+mn')) return palette.minorFont ?? 'Calibri, sans-serif';
  return typeface;
}

function parseRunStyle(
  rPrList: Array<Element | null | undefined>,
  palette: ThemeColorPalette,
  isTitlePlaceholder: boolean,
  defaultColor: RgbaColor,
  defaultFontSizePt: number,
): {
  fontFamily: string;
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  baseline: number;
  color: RgbaColor;
} {
  let typeface: string | null = null;
  let fontSizePt = defaultFontSizePt;
  let bold = false;
  let italic = false;
  let underline = false;
  let strike = false;
  let baseline = 0;
  let color = defaultColor;

  let hasFontSize = false;
  let hasBold = false;
  let hasItalic = false;
  let hasUnderline = false;
  let hasStrike = false;
  let hasBaseline = false;
  let hasColor = false;

  for (const rPr of rPrList) {
    if (!rPr) continue;

    if (!typeface) {
      const latin = firstChild(rPr, 'latin') ?? firstChild(rPr, 'ea') ?? firstChild(rPr, 'cs');
      const tf = latin ? getAttr(latin, 'typeface') : null;
      if (tf) typeface = tf;
    }

    if (!hasFontSize) {
      const sz = getAttr(rPr, 'sz');
      if (sz !== null && Number.isFinite(Number(sz))) {
        fontSizePt = Number(sz) / 100;
        hasFontSize = true;
      }
    }

    if (!hasBold) {
      const b = getAttr(rPr, 'b');
      if (b !== null) {
        bold = b === '1' || b === 'true';
        hasBold = true;
      }
    }

    if (!hasItalic) {
      const i = getAttr(rPr, 'i');
      if (i !== null) {
        italic = i === '1' || i === 'true';
        hasItalic = true;
      }
    }

    if (!hasUnderline) {
      const u = getAttr(rPr, 'u');
      if (u !== null) {
        underline = u !== 'none';
        hasUnderline = true;
      }
    }

    if (!hasStrike) {
      const st = getAttr(rPr, 'strike');
      if (st !== null) {
        strike = st !== 'noStrike';
        hasStrike = true;
      }
    }

    if (!hasBaseline) {
      const bl = getAttr(rPr, 'baseline');
      if (bl !== null && Number.isFinite(Number(bl))) {
        baseline = Number(bl);
        hasBaseline = true;
      }
    }

    if (!hasColor) {
      const solid = firstChild(rPr, 'solidFill');
      if (solid) {
        const resolved = resolveColorElement(solid, palette);
        if (resolved) {
          color = resolved;
          hasColor = true;
        }
      }
    }
  }

  return {
    fontFamily: resolveFontFamily(typeface, palette, isTitlePlaceholder),
    fontSizePt,
    bold,
    italic,
    underline,
    strike,
    baseline,
    color,
  };
}

interface TextInheritanceContext {
  slideNumber: number;
  phType?: string;
  shapeLstStyle?: Element | null;
  layoutLstStyle?: Element | null;
  masterLstStyle?: Element | null;
  masterTextStyle?: Element | null;
  defaultTextStyle?: Element | null;
  styleFontColor?: RgbaColor;
}

function parseTextBody(
  txBodyEl: Element,
  palette: ThemeColorPalette,
  ctx: TextInheritanceContext,
): ParsedTextBody {
  const bodyPr = firstChild(txBodyEl, 'bodyPr');
  const anchorAttr = bodyPr ? getAttr(bodyPr, 'anchor') : null;
  const anchor: ParsedTextBody['anchor'] =
    anchorAttr === 'ctr' ? 'middle' : anchorAttr === 'b' ? 'bottom' : 'top';
  const wrapAttr = bodyPr ? getAttr(bodyPr, 'wrap') : null;
  const wrap = wrapAttr !== 'none';

  const lIns = bodyPr ? getAttr(bodyPr, 'lIns') : null;
  const tIns = bodyPr ? getAttr(bodyPr, 'tIns') : null;
  const rIns = bodyPr ? getAttr(bodyPr, 'rIns') : null;
  const bIns = bodyPr ? getAttr(bodyPr, 'bIns') : null;

  const padLeftPx = lIns !== null ? Number(lIns) / EMU_PER_PX : 91440 / EMU_PER_PX;
  const padTopPx = tIns !== null ? Number(tIns) / EMU_PER_PX : 45720 / EMU_PER_PX;
  const padRightPx = rIns !== null ? Number(rIns) / EMU_PER_PX : 91440 / EMU_PER_PX;
  const padBottomPx = bIns !== null ? Number(bIns) / EMU_PER_PX : 45720 / EMU_PER_PX;

  const isTitle = ctx.phType === 'title' || ctx.phType === 'ctrTitle';
  const isSubTitle = ctx.phType === 'subTitle';
  const defaultFontSizePt = isTitle ? 36 : isSubTitle ? 22 : 16;
  const defaultTextHex = palette.scheme[palette.colorMap.tx1 ?? 'dk1'] ?? '000000';
  const defaultColor: RgbaColor = ctx.styleFontColor ?? {
    r: parseInt(defaultTextHex.slice(0, 2), 16) || 0,
    g: parseInt(defaultTextHex.slice(2, 4), 16) || 0,
    b: parseInt(defaultTextHex.slice(4, 6), 16) || 0,
    a: 1,
  };

  const shapeLstStyle = ctx.shapeLstStyle ?? firstChild(txBodyEl, 'lstStyle');
  const paragraphs: ParsedParagraph[] = [];
  let autoNumCounter = 0;

  for (const pEl of childElements(txBodyEl, 'p')) {
    const pPr = firstChild(pEl, 'pPr');
    const level = pPr ? Math.max(0, Math.min(8, Number(getAttr(pPr, 'lvl') ?? 0))) : 0;

    const pPrChain = [
      pPr,
      getLevelStyleEl(shapeLstStyle, level),
      getLevelStyleEl(ctx.layoutLstStyle, level),
      getLevelStyleEl(ctx.masterLstStyle, level),
      getLevelStyleEl(ctx.masterTextStyle, level),
      getLevelStyleEl(ctx.defaultTextStyle, level),
    ];

    let align: ParsedParagraph['align'] = isTitle && ctx.phType === 'ctrTitle' ? 'center' : 'left';
    let marginLeftPx = 0;
    let indentPx = 0;
    let spaceBeforePt = 0;
    let spaceAfterPt = 0;
    let lineHeight = 1.2;
    let bulletChar: string | undefined;
    let bulletAutoNum: ParsedParagraph['bulletAutoNum'] | undefined;
    let bulletColor: RgbaColor | undefined;
    let bulletResolved = false;

    for (const srcPpr of pPrChain) {
      if (!srcPpr) continue;
      const algn = getAttr(srcPpr, 'algn');
      if (algn && srcPpr === pPr) {
        align =
          algn === 'ctr'
            ? 'center'
            : algn === 'r'
              ? 'right'
              : algn === 'just'
                ? 'justify'
                : 'left';
      } else if (algn && pPr && !getAttr(pPr, 'algn')) {
        align =
          algn === 'ctr'
            ? 'center'
            : algn === 'r'
              ? 'right'
              : algn === 'just'
                ? 'justify'
                : 'left';
      }

      const marL = getAttr(srcPpr, 'marL');
      if (marL !== null && marginLeftPx === 0) {
        marginLeftPx = Math.max(0, Number(marL) / EMU_PER_PX);
      }
      const indent = getAttr(srcPpr, 'indent');
      if (indent !== null && indentPx === 0) {
        indentPx = Number(indent) / EMU_PER_PX;
      }

      if (spaceBeforePt === 0) {
        const spcBef = firstChild(srcPpr, 'spcBef');
        const pts = spcBef ? firstChild(spcBef, 'spcPts') : null;
        if (pts) spaceBeforePt = Number(getAttr(pts, 'val') ?? 0) / 100;
      }
      if (spaceAfterPt === 0) {
        const spcAft = firstChild(srcPpr, 'spcAft');
        const pts = spcAft ? firstChild(spcAft, 'spcPts') : null;
        if (pts) spaceAfterPt = Number(getAttr(pts, 'val') ?? 0) / 100;
      }
      if (lineHeight === 1.2) {
        const lnSpc = firstChild(srcPpr, 'lnSpc');
        const pct = lnSpc ? firstChild(lnSpc, 'spcPct') : null;
        if (pct) {
          const v = Number(getAttr(pct, 'val') ?? 120000) / 100000;
          if (Number.isFinite(v) && v > 0.4) lineHeight = v;
        }
      }

      if (!bulletResolved) {
        if (firstChild(srcPpr, 'buNone')) {
          bulletResolved = true;
        } else {
          const buChar = firstChild(srcPpr, 'buChar');
          const buAuto = firstChild(srcPpr, 'buAutoNum');
          const buClr = firstChild(srcPpr, 'buClr');
          if (buClr) {
            bulletColor = resolveColorElement(buClr, palette) ?? undefined;
          }
          if (buChar) {
            bulletChar = getAttr(buChar, 'char') ?? '•';
            bulletResolved = true;
          } else if (buAuto) {
            const type = getAttr(buAuto, 'type') ?? 'arabicPeriod';
            const startAt = Number(getAttr(buAuto, 'startAt') ?? 1);
            autoNumCounter += 1;
            bulletAutoNum = { type, startAt, index: autoNumCounter };
            bulletResolved = true;
          }
        }
      }
    }

    if (!bulletResolved) {
      autoNumCounter = 0;
    }

    const defRPrChain = pPrChain.map((p) => (p ? firstChild(p, 'defRPr') : null));
    const endParaRPr = firstChild(pEl, 'endParaRPr');
    const runs: ParsedTextRun[] = [];

    for (const child of childElements(pEl)) {
      if (child.localName === 'r') {
        const rPr = firstChild(child, 'rPr');
        const tEl = firstChild(child, 't');
        const text = tEl?.textContent ?? '';
        const style = parseRunStyle(
          [rPr, ...defRPrChain],
          palette,
          isTitle,
          defaultColor,
          defaultFontSizePt,
        );
        runs.push({ text, ...style });
      } else if (child.localName === 'br') {
        const rPr = firstChild(child, 'rPr');
        const style = parseRunStyle(
          [rPr, ...defRPrChain],
          palette,
          isTitle,
          defaultColor,
          defaultFontSizePt,
        );
        runs.push({ text: '\n', isBreak: true, ...style });
      } else if (child.localName === 'fld') {
        const rPr = firstChild(child, 'rPr');
        const fldType = getAttr(child, 'type');
        const tEl = firstChild(child, 't');
        const rawText = tEl?.textContent ?? '';
        const text = fldType === 'slidenum' ? String(ctx.slideNumber) : rawText;
        const style = parseRunStyle(
          [rPr, ...defRPrChain],
          palette,
          isTitle,
          defaultColor,
          defaultFontSizePt,
        );
        runs.push({ text, ...style });
      }
    }

    if (runs.length === 0) {
      const style = parseRunStyle(
        [endParaRPr, ...defRPrChain],
        palette,
        isTitle,
        defaultColor,
        defaultFontSizePt,
      );
      runs.push({ text: '', ...style });
    }

    paragraphs.push({
      align,
      level,
      marginLeftPx,
      indentPx,
      spaceBeforePt,
      spaceAfterPt,
      lineHeight,
      bulletChar,
      bulletAutoNum,
      bulletColor,
      runs,
    });
  }

  return {
    anchor,
    wrap,
    padLeftPx,
    padTopPx,
    padRightPx,
    padBottomPx,
    paragraphs,
  };
}

function parsePlaceholderKey(spEl: Element): { type?: string; idx?: string } {
  const nvSpPr = firstChild(spEl, 'nvSpPr');
  const nvPr = nvSpPr ? firstChild(nvSpPr, 'nvPr') : null;
  const ph = nvPr ? firstChild(nvPr, 'ph') : null;
  if (!ph) return {};
  return {
    type: getAttr(ph, 'type') ?? undefined,
    idx: getAttr(ph, 'idx') ?? undefined,
  };
}

function resolveStyleReferences(
  spEl: Element,
  palette: ThemeColorPalette,
): { fillColor?: RgbaColor; lnColor?: RgbaColor; fontColor?: RgbaColor } {
  const styleEl = firstChild(spEl, 'style');
  if (!styleEl) return {};

  const fillRef = firstChild(styleEl, 'fillRef');
  const lnRef = firstChild(styleEl, 'lnRef');
  const fontRef = firstChild(styleEl, 'fontRef');

  const fillIdx = fillRef ? Number(getAttr(fillRef, 'idx') ?? 0) : 0;
  const lnIdx = lnRef ? Number(getAttr(lnRef, 'idx') ?? 0) : 0;

  return {
    fillColor: fillIdx > 0 && fillRef ? resolveColorElement(fillRef, palette) ?? undefined : undefined,
    lnColor: lnIdx > 0 && lnRef ? resolveColorElement(lnRef, palette) ?? undefined : undefined,
    fontColor: fontRef ? resolveColorElement(fontRef, palette) ?? undefined : undefined,
  };
}

async function parseChartXml(
  zip: JSZip,
  chartPath: string,
  transform: Transform2D,
  palette: ThemeColorPalette,
): Promise<PptxChartElement | null> {
  const doc = await readZipXml(zip, chartPath);
  if (!doc?.documentElement) return null;

  const chartEl = firstChild(doc.documentElement, 'chart');
  if (!chartEl) return null;

  let title: string | undefined;
  const titleEl = firstChild(chartEl, 'title');
  if (titleEl) {
    const tx = firstChild(titleEl, 'tx');
    const rich = tx ? firstChild(tx, 'rich') : null;
    if (rich) {
      const texts: string[] = [];
      for (const p of childElements(rich, 'p')) {
        for (const r of childElements(p, 'r')) {
          const t = firstChild(r, 't');
          if (t?.textContent) texts.push(t.textContent);
        }
      }
      if (texts.length > 0) title = texts.join(' ');
    }
  }

  const plotArea = firstChild(chartEl, 'plotArea');
  if (!plotArea) return null;

  const chartNode =
    firstChild(plotArea, 'barChart') ??
    firstChild(plotArea, 'bar3DChart') ??
    firstChild(plotArea, 'lineChart') ??
    firstChild(plotArea, 'areaChart') ??
    firstChild(plotArea, 'pieChart') ??
    firstChild(plotArea, 'pie3DChart') ??
    firstChild(plotArea, 'doughnutChart');

  if (!chartNode) return null;

  const chartType: PptxChartElement['chartType'] =
    chartNode.localName.includes('pie') || chartNode.localName.includes('doughnut')
      ? 'pie'
      : chartNode.localName.includes('line') || chartNode.localName.includes('area')
        ? 'line'
        : 'bar';

  let categories: string[] = [];
  const series: PptxChartSeries[] = [];
  const accentKeys = ['accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];

  const serEls = childElements(chartNode, 'ser');
  for (let sIdx = 0; sIdx < serEls.length; sIdx++) {
    const ser = serEls[sIdx];
    let serName = `Series ${sIdx + 1}`;
    const tx = firstChild(ser, 'tx');
    const strRef = tx ? firstChild(tx, 'strRef') : null;
    const strCache = strRef ? firstChild(strRef, 'strCache') : null;
    const v = tx ? firstChild(tx, 'v') : null;
    if (strCache) {
      const pt = firstChild(strCache, 'pt');
      const pv = pt ? firstChild(pt, 'v') : null;
      if (pv?.textContent) serName = pv.textContent;
    } else if (v?.textContent) {
      serName = v.textContent;
    }

    if (categories.length === 0) {
      const cat = firstChild(ser, 'cat');
      const catCache =
        (cat ? firstChild(firstChild(cat, 'strRef') ?? cat, 'strCache') : null) ??
        (cat ? firstChild(firstChild(cat, 'numRef') ?? cat, 'numCache') : null) ??
        (cat ? firstChild(cat, 'strLit') : null);
      if (catCache) {
        categories = childElements(catCache, 'pt').map(
          (pt) => firstChild(pt, 'v')?.textContent ?? '',
        );
      }
    }

    const val = firstChild(ser, 'val');
    const numCache =
      (val ? firstChild(firstChild(val, 'numRef') ?? val, 'numCache') : null) ??
      (val ? firstChild(val, 'numLit') : null);
    const values: number[] = numCache
      ? childElements(numCache, 'pt').map((pt) => {
          const raw = Number(firstChild(pt, 'v')?.textContent ?? 0);
          return Number.isFinite(raw) ? raw : 0;
        })
      : [];

    const spPr = firstChild(ser, 'spPr');
    const solid = spPr ? firstChild(spPr, 'solidFill') : null;
    let color = solid ? resolveColorElement(solid, palette) : null;
    if (!color) {
      const hex = palette.scheme[accentKeys[sIdx % accentKeys.length]] ?? '4F81BD';
      color = {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }

    if (values.length > 0) {
      series.push({ name: serName, values, color });
    }
  }

  if (series.length === 0) return null;
  if (categories.length === 0) {
    categories = series[0].values.map((_, idx) => String(idx + 1));
  }

  return {
    kind: 'chart',
    transform,
    chartType,
    title,
    categories,
    series,
  };
}

async function parseTableElement(
  tblEl: Element,
  transform: Transform2D,
  palette: ThemeColorPalette,
  slideNumber: number,
  defaultTextStyle: Element | null,
): Promise<PptxTableElement> {
  const tblPr = firstChild(tblEl, 'tblPr');
  const firstRow = tblPr ? getAttr(tblPr, 'firstRow') === '1' : false;
  const bandRow = tblPr ? getAttr(tblPr, 'bandRow') === '1' : false;

  const tblGrid = firstChild(tblEl, 'tblGrid');
  const rawCols = tblGrid
    ? childElements(tblGrid, 'gridCol').map((gc) =>
        Math.max(12, Number(getAttr(gc, 'w') ?? 0) / EMU_PER_PX),
      )
    : [];
  const totalGridW = rawCols.reduce((sum, w) => sum + w, 0);
  const scaleX = totalGridW > 0 && transform.w > 0 ? transform.w / totalGridW : 1;
  const colWidthsPx = rawCols.map((w) => w * scaleX);

  const accentHex = palette.scheme.accent1 ?? '4F81BD';
  const accentRgb: RgbaColor = {
    r: parseInt(accentHex.slice(0, 2), 16),
    g: parseInt(accentHex.slice(2, 4), 16),
    b: parseInt(accentHex.slice(4, 6), 16),
    a: 1,
  };
  const headerDefaultFill: ParsedFill = { type: 'solid', color: accentRgb };
  const bandFill: ParsedFill = {
    type: 'solid',
    color: {
      r: Math.round(255 - (255 - accentRgb.r) * 0.14),
      g: Math.round(255 - (255 - accentRgb.g) * 0.14),
      b: Math.round(255 - (255 - accentRgb.b) * 0.14),
      a: 1,
    },
  };
  const defaultBorder: ParsedStroke = {
    widthPx: 1,
    color: { r: 203, g: 213, b: 225, a: 1 },
    dash: 'solid',
  };

  const rows: PptxTableElement['rows'] = [];
  const trEls = childElements(tblEl, 'tr');

  for (let rIdx = 0; rIdx < trEls.length; rIdx++) {
    const tr = trEls[rIdx];
    const heightPx = Math.max(16, Number(getAttr(tr, 'h') ?? 0) / EMU_PER_PX);
    const cells: PptxTableCell[] = [];

    for (const tc of childElements(tr, 'tc')) {
      const colSpan = Math.max(1, Number(getAttr(tc, 'gridSpan') ?? 1));
      const rowSpan = Math.max(1, Number(getAttr(tc, 'rowSpan') ?? 1));
      const hMerge = getAttr(tc, 'hMerge') === '1';
      const vMerge = getAttr(tc, 'vMerge') === '1';

      const tcPr = firstChild(tc, 'tcPr');
      let fill: ParsedFill = { type: 'none' };
      if (tcPr) {
        if (firstChild(tcPr, 'noFill')) {
          fill = { type: 'none' };
        } else {
          const solid = firstChild(tcPr, 'solidFill');
          const c = solid ? resolveColorElement(solid, palette) : null;
          if (c) fill = { type: 'solid', color: c };
        }
      }

      if (fill.type === 'none') {
        if (firstRow && rIdx === 0) {
          fill = headerDefaultFill;
        } else if (bandRow && rIdx % 2 === 1) {
          fill = bandFill;
        }
      }

      const borders = {
        top: (tcPr ? parseStroke(firstChild(tcPr, 'lnT'), palette) : null) ?? defaultBorder,
        right: (tcPr ? parseStroke(firstChild(tcPr, 'lnR'), palette) : null) ?? defaultBorder,
        bottom: (tcPr ? parseStroke(firstChild(tcPr, 'lnB'), palette) : null) ?? defaultBorder,
        left: (tcPr ? parseStroke(firstChild(tcPr, 'lnL'), palette) : null) ?? defaultBorder,
      };

      const txBodyEl = firstChild(tc, 'txBody');
      const isHeaderRow = firstRow && rIdx === 0;
      const defaultCellColor: RgbaColor = isHeaderRow
        ? { r: 255, g: 255, b: 255, a: 1 }
        : { r: 15, g: 23, b: 42, a: 1 };

      const textBody: ParsedTextBody = txBodyEl
        ? parseTextBody(txBodyEl, palette, {
            slideNumber,
            defaultTextStyle,
            styleFontColor: defaultCellColor,
          })
        : {
            anchor: 'middle',
            wrap: true,
            padLeftPx: 6,
            padTopPx: 4,
            padRightPx: 6,
            padBottomPx: 4,
            paragraphs: [],
          };

      if (isHeaderRow) {
        for (const p of textBody.paragraphs) {
          for (const run of p.runs) {
            run.bold = true;
          }
        }
      }

      cells.push({
        colSpan,
        rowSpan,
        mergedOut: hMerge || vMerge,
        fill,
        borders,
        textBody,
      });
    }

    rows.push({ heightPx, cells });
  }

  return {
    kind: 'table',
    transform,
    colWidthsPx:
      colWidthsPx.length > 0
        ? colWidthsPx
        : [Math.max(40, transform.w)],
    rows,
  };
}

interface ElementParseEnv {
  zip: JSZip;
  rels: RelsMap;
  palette: ThemeColorPalette;
  slideNumber: number;
  mediaCache: Map<string, MediaAsset | null>;
  layout?: ParsedLayoutOrMaster;
  master?: ParsedLayoutOrMaster;
  defaultTextStyle: Element | null;
  skipPlaceholders?: boolean;
}

async function parseShapeTreeChildren(
  spTreeEl: Element,
  env: ElementParseEnv,
): Promise<SlideElement[]> {
  const elements: SlideElement[] = [];

  for (const child of childElements(spTreeEl)) {
    let targetEl: Element = child;
    if (child.localName === 'AlternateContent') {
      const choice = firstChild(child, 'Choice');
      const fallback = firstChild(child, 'Fallback');
      const inner = (fallback ? childElements(fallback)[0] : null) ??
        (choice ? childElements(choice)[0] : null);
      if (!inner) continue;
      targetEl = inner;
    }

    if (targetEl.localName === 'sp') {
      const ph = parsePlaceholderKey(targetEl);
      const isPlaceholder = Boolean(ph.type || ph.idx);
      if (env.skipPlaceholders && isPlaceholder) continue;

      const layoutPh =
        (ph.type ? env.layout?.placeholdersByType.get(ph.type) : undefined) ??
        (ph.idx ? env.layout?.placeholdersByIdx.get(ph.idx) : undefined);
      const masterPh =
        (ph.type ? env.master?.placeholdersByType.get(ph.type) : undefined) ??
        (ph.idx ? env.master?.placeholdersByIdx.get(ph.idx) : undefined);

      const spPr = firstChild(targetEl, 'spPr');
      const xfrm =
        parseTransform(spPr ? firstChild(spPr, 'xfrm') : null) ??
        layoutPh?.transform ??
        masterPh?.transform;
      if (!xfrm || (xfrm.w <= 0 && xfrm.h <= 0)) continue;

      const styleRefs = resolveStyleReferences(targetEl, env.palette);
      let fill: ParsedFill =
        (spPr
          ? await parseFillFromContainer(
              spPr,
              env.rels,
              env.palette,
              env.zip,
              env.mediaCache,
              styleRefs.fillColor,
            )
          : null) ??
        (styleRefs.fillColor ? { type: 'solid', color: styleRefs.fillColor } : { type: 'none' });

      const stroke = parseStroke(
        spPr ? firstChild(spPr, 'ln') : null,
        env.palette,
        styleRefs.lnColor,
      );

      const custGeom = spPr ? firstChild(spPr, 'custGeom') : null;
      const prstGeom = spPr ? firstChild(spPr, 'prstGeom') : null;
      const preset = (prstGeom ? getAttr(prstGeom, 'prst') : null) ?? 'rect';
      const geom =
        (custGeom ? buildCustomGeometryPath(custGeom, xfrm.w, xfrm.h) : null) ??
        buildPresetGeometryPath(preset, xfrm.w, xfrm.h, parseAdjustValues(prstGeom));

      if (geom.isLineOnly) {
        fill = { type: 'none' };
      }

      const txBodyEl = firstChild(targetEl, 'txBody');
      let masterTextStyle: Element | null = null;
      if (ph.type === 'title' || ph.type === 'ctrTitle') {
        masterTextStyle = env.master?.txStyles?.titleStyle ?? null;
      } else if (ph.type === 'body' || ph.type === 'subTitle' || ph.type === 'obj') {
        masterTextStyle = env.master?.txStyles?.bodyStyle ?? null;
      } else if (isPlaceholder) {
        masterTextStyle = env.master?.txStyles?.otherStyle ?? null;
      }

      const textBody = txBodyEl
        ? parseTextBody(txBodyEl, env.palette, {
            slideNumber: env.slideNumber,
            phType: ph.type,
            shapeLstStyle: firstChild(txBodyEl, 'lstStyle'),
            layoutLstStyle: layoutPh?.lstStyleEl,
            masterLstStyle: masterPh?.lstStyleEl,
            masterTextStyle,
            defaultTextStyle: env.defaultTextStyle,
            styleFontColor: styleRefs.fontColor,
          })
        : null;

      elements.push({
        kind: 'shape',
        transform: xfrm,
        preset,
        pathD: geom.d,
        isLineOnly: geom.isLineOnly,
        fill,
        stroke,
        textBody,
      });
    } else if (targetEl.localName === 'cxnSp') {
      const spPr = firstChild(targetEl, 'spPr');
      const xfrm = parseTransform(spPr ? firstChild(spPr, 'xfrm') : null);
      if (!xfrm) continue;

      const styleRefs = resolveStyleReferences(targetEl, env.palette);
      const prstGeom = spPr ? firstChild(spPr, 'prstGeom') : null;
      const preset = (prstGeom ? getAttr(prstGeom, 'prst') : null) ?? 'straightConnector1';
      const geom = buildPresetGeometryPath(
        preset,
        Math.max(1, xfrm.w),
        Math.max(1, xfrm.h),
        parseAdjustValues(prstGeom),
      );
      const stroke =
        parseStroke(spPr ? firstChild(spPr, 'ln') : null, env.palette, styleRefs.lnColor) ??
        ({
          widthPx: 1.5,
          color: styleRefs.lnColor ?? { r: 71, g: 85, b: 105, a: 1 },
          dash: 'solid',
        } satisfies ParsedStroke);

      elements.push({
        kind: 'shape',
        transform: xfrm,
        preset,
        pathD: geom.d,
        isLineOnly: true,
        fill: { type: 'none' },
        stroke,
        textBody: null,
      });
    } else if (targetEl.localName === 'pic') {
      const spPr = firstChild(targetEl, 'spPr');
      const xfrm = parseTransform(spPr ? firstChild(spPr, 'xfrm') : null);
      if (!xfrm || xfrm.w <= 0 || xfrm.h <= 0) continue;

      const blipFill = firstChild(targetEl, 'blipFill');
      const blip = blipFill ? firstChild(blipFill, 'blip') : null;
      const embedId = blip ? getAttr(blip, 'embed') : null;
      if (!embedId || !env.rels[embedId]) continue;

      const asset = await loadMediaAsset(env.zip, env.rels[embedId], env.mediaCache);
      if (!asset) continue;

      const alphaModFix = blip ? firstChild(blip, 'alphaModFix') : null;
      const opacity = alphaModFix
        ? Math.min(1, Math.max(0, Number(getAttr(alphaModFix, 'amt') ?? 100000) / 100000))
        : 1;
      const prstGeom = spPr ? firstChild(spPr, 'prstGeom') : null;
      const clipPreset = (prstGeom ? getAttr(prstGeom, 'prst') : null) ?? 'rect';
      const stroke = parseStroke(spPr ? firstChild(spPr, 'ln') : null, env.palette);

      elements.push({
        kind: 'image',
        transform: xfrm,
        dataUrl: asset.dataUrl,
        mimeType: asset.mimeType,
        bytes: asset.bytes,
        opacity,
        clipPreset,
        crop: parseCropRect(blipFill ? firstChild(blipFill, 'srcRect') : null),
        stroke,
      });
    } else if (targetEl.localName === 'grpSp') {
      const grpSpPr = firstChild(targetEl, 'grpSpPr');
      const xfrmEl = grpSpPr ? firstChild(grpSpPr, 'xfrm') : null;
      const xfrm = parseTransform(xfrmEl);
      if (!xfrm) continue;

      const chOff = xfrmEl ? firstChild(xfrmEl, 'chOff') : null;
      const chExt = xfrmEl ? firstChild(xfrmEl, 'chExt') : null;
      const chX = chOff ? Number(getAttr(chOff, 'x') ?? 0) / EMU_PER_PX : xfrm.x;
      const chY = chOff ? Number(getAttr(chOff, 'y') ?? 0) / EMU_PER_PX : xfrm.y;
      const chW = chExt ? Math.max(1, Number(getAttr(chExt, 'cx') ?? 0) / EMU_PER_PX) : xfrm.w;
      const chH = chExt ? Math.max(1, Number(getAttr(chExt, 'cy') ?? 0) / EMU_PER_PX) : xfrm.h;

      const children = await parseShapeTreeChildren(targetEl, env);
      if (children.length > 0) {
        elements.push({
          kind: 'group',
          transform: xfrm,
          chX,
          chY,
          chW,
          chH,
          children,
        });
      }
    } else if (targetEl.localName === 'graphicFrame') {
      const xfrm = parseTransform(firstChild(targetEl, 'xfrm'));
      if (!xfrm) continue;

      const graphic = firstChild(targetEl, 'graphic');
      const graphicData = graphic ? firstChild(graphic, 'graphicData') : null;
      if (!graphicData) continue;

      const tbl = firstChild(graphicData, 'tbl');
      if (tbl) {
        elements.push(
          await parseTableElement(
            tbl,
            xfrm,
            env.palette,
            env.slideNumber,
            env.defaultTextStyle,
          ),
        );
        continue;
      }

      const chartRef = firstChild(graphicData, 'chart');
      if (chartRef) {
        const rid = getAttr(chartRef, 'id');
        if (rid && env.rels[rid]) {
          const chartEl = await parseChartXml(env.zip, env.rels[rid], xfrm, env.palette);
          if (chartEl) {
            elements.push(chartEl);
            continue;
          }
        }
      }

      const relIds = firstChild(graphicData, 'relIds');
      if (relIds) {
        const dmId = getAttr(relIds, 'dm');
        if (dmId && env.rels[dmId]) {
          const drawingPath = env.rels[dmId].replace(/data(\d+)\.xml$/, 'drawing$1.xml');
          const drawingDoc = await readZipXml(env.zip, drawingPath);
          const drawingSpTree = drawingDoc?.documentElement
            ? firstChild(drawingDoc.documentElement, 'spTree')
            : null;
          if (drawingSpTree) {
            const drawingRels = await readRels(env.zip, drawingPath);
            const diagramEls = await parseShapeTreeChildren(drawingSpTree, {
              ...env,
              rels: { ...env.rels, ...drawingRels },
              skipPlaceholders: false,
            });
            elements.push(...diagramEls);
          }
        }
      }
    }
  }

  return elements;
}

async function parseBackgroundElement(
  bgEl: Element | null,
  rels: RelsMap,
  palette: ThemeColorPalette,
  zip: JSZip,
  mediaCache: Map<string, MediaAsset | null>,
): Promise<ParsedFill | null> {
  if (!bgEl) return null;
  const bgPr = firstChild(bgEl, 'bgPr');
  if (bgPr) {
    return parseFillFromContainer(bgPr, rels, palette, zip, mediaCache);
  }
  const bgRef = firstChild(bgEl, 'bgRef');
  if (bgRef) {
    const color = resolveColorElement(bgRef, palette);
    if (color) return { type: 'solid', color };
  }
  return null;
}

function collectPlaceholders(spTreeEl: Element | null): {
  byType: Map<string, PlaceholderStyleInfo>;
  byIdx: Map<string, PlaceholderStyleInfo>;
} {
  const byType = new Map<string, PlaceholderStyleInfo>();
  const byIdx = new Map<string, PlaceholderStyleInfo>();
  if (!spTreeEl) return { byType, byIdx };

  for (const sp of childElements(spTreeEl, 'sp')) {
    const ph = parsePlaceholderKey(sp);
    if (!ph.type && !ph.idx) continue;

    const spPr = firstChild(sp, 'spPr');
    const txBody = firstChild(sp, 'txBody');
    const info: PlaceholderStyleInfo = {
      transform: parseTransform(spPr ? firstChild(spPr, 'xfrm') : null) ?? undefined,
      lstStyleEl: txBody ? firstChild(txBody, 'lstStyle') : null,
      txBodyEl: txBody,
    };

    if (ph.type && !byType.has(ph.type)) {
      byType.set(ph.type, info);
    }
    if (ph.idx && !byIdx.has(ph.idx)) {
      byIdx.set(ph.idx, info);
    }
  }

  return { byType, byIdx };
}

async function loadMaster(
  zip: JSZip,
  masterPath: string,
  cache: Map<string, ParsedLayoutOrMaster>,
  mediaCache: Map<string, MediaAsset | null>,
  defaultTextStyle: Element | null,
): Promise<ParsedLayoutOrMaster | null> {
  const cached = cache.get(masterPath);
  if (cached) return cached;

  const doc = await readZipXml(zip, masterPath);
  if (!doc?.documentElement) return null;

  const rels = await readRels(zip, masterPath);
  const themePath = Object.values(rels).find((p) => p.includes('theme/'));
  const themeDoc = themePath ? await readZipXml(zip, themePath) : null;
  let palette = parseThemePalette(themeDoc);
  palette = applyClrMapElement(palette, firstChild(doc.documentElement, 'clrMap'));

  const cSld = firstChild(doc.documentElement, 'cSld');
  const bgEl = cSld ? firstChild(cSld, 'bg') : null;
  const spTree = cSld ? firstChild(cSld, 'spTree') : null;
  const placeholders = collectPlaceholders(spTree);

  const txStylesEl = firstChild(doc.documentElement, 'txStyles');
  const txStyles = txStylesEl
    ? {
        titleStyle: firstChild(txStylesEl, 'titleStyle'),
        bodyStyle: firstChild(txStylesEl, 'bodyStyle'),
        otherStyle: firstChild(txStylesEl, 'otherStyle'),
      }
    : undefined;

  const decorativeElements = spTree
    ? await parseShapeTreeChildren(spTree, {
        zip,
        rels,
        palette,
        slideNumber: 1,
        mediaCache,
        defaultTextStyle,
        skipPlaceholders: true,
      })
    : [];

  const parsed: ParsedLayoutOrMaster = {
    path: masterPath,
    doc,
    rels,
    palette,
    bgEl,
    decorativeElements,
    placeholdersByType: placeholders.byType,
    placeholdersByIdx: placeholders.byIdx,
    txStyles,
  };
  cache.set(masterPath, parsed);
  return parsed;
}

async function loadLayout(
  zip: JSZip,
  layoutPath: string,
  layoutCache: Map<string, ParsedLayoutOrMaster>,
  masterCache: Map<string, ParsedLayoutOrMaster>,
  mediaCache: Map<string, MediaAsset | null>,
  defaultTextStyle: Element | null,
): Promise<{ layout: ParsedLayoutOrMaster; master?: ParsedLayoutOrMaster } | null> {
  const cached = layoutCache.get(layoutPath);
  if (cached) {
    const masterPath = Object.values(cached.rels).find((p) => p.includes('slideMaster'));
    const master = masterPath ? masterCache.get(masterPath) : undefined;
    return { layout: cached, master };
  }

  const doc = await readZipXml(zip, layoutPath);
  if (!doc?.documentElement) return null;

  const rels = await readRels(zip, layoutPath);
  const masterPath = Object.values(rels).find((p) => p.includes('slideMaster'));
  const master = masterPath
    ? await loadMaster(zip, masterPath, masterCache, mediaCache, defaultTextStyle)
    : undefined;

  let palette = master?.palette ?? DEFAULT_THEME_PALETTE;
  const clrMapOvr = firstChild(doc.documentElement, 'clrMapOvr');
  const overrideMapping = clrMapOvr ? firstChild(clrMapOvr, 'overrideClrMapping') : null;
  if (overrideMapping) {
    palette = applyClrMapElement(palette, overrideMapping);
  }

  const cSld = firstChild(doc.documentElement, 'cSld');
  const bgEl = cSld ? firstChild(cSld, 'bg') : null;
  const spTree = cSld ? firstChild(cSld, 'spTree') : null;
  const placeholders = collectPlaceholders(spTree);

  const decorativeElements = spTree
    ? await parseShapeTreeChildren(spTree, {
        zip,
        rels,
        palette,
        slideNumber: 1,
        mediaCache,
        master: master ?? undefined,
        defaultTextStyle,
        skipPlaceholders: true,
      })
    : [];

  const parsed: ParsedLayoutOrMaster = {
    path: layoutPath,
    doc,
    rels,
    palette,
    bgEl,
    decorativeElements,
    placeholdersByType: placeholders.byType,
    placeholdersByIdx: placeholders.byIdx,
  };
  layoutCache.set(layoutPath, parsed);
  return { layout: parsed, master: master ?? undefined };
}

function getRelId(el: Element): string | null {
  const direct = el.getAttribute('r:id');
  if (direct) return direct;
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (
      attr.localName === 'id' &&
      (attr.name.includes(':') || attr.namespaceURI?.includes('relationships'))
    ) {
      return attr.value;
    }
  }
  return null;
}

function getOrderedSlidePaths(
  presDoc: Document | null,
  presRels: RelsMap,
  zip: JSZip,
): string[] {
  if (presDoc?.documentElement) {
    const sldIdLst = firstChild(presDoc.documentElement, 'sldIdLst');
    if (sldIdLst) {
      const paths: string[] = [];
      for (const sldId of childElements(sldIdLst, 'sldId')) {
        const rid = getRelId(sldId);
        if (rid && presRels[rid]) {
          paths.push(presRels[rid]);
        }
      }
      if (paths.length > 0) return paths;
    }
  }

  return Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return na - nb;
    });
}

export async function parsePptxFile(
  file: File,
  signal?: AbortSignal,
): Promise<ParsedPresentation> {
  if (!isLikelyPptxFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Please select a valid .pptx file.');
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);

  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  if (buffer.byteLength === 0) {
    throw new ConverterError('EMPTY_FILE', 'The selected PPTX file is empty.');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Unable to read this PPTX archive. The file may be corrupted or encrypted.',
    );
  }
  throwIfAborted(signal);

  if (zip.file('EncryptedPackage') || zip.file('EncryptionInfo')) {
    throw new ConverterError(
      'PASSWORD_PROTECTED',
      'Password-protected PPTX files are not supported.',
    );
  }

  const presPath = 'ppt/presentation.xml';
  const presDoc = await readZipXml(zip, presPath);
  const presRels = await readRels(zip, presPath);

  const sldSz = presDoc?.documentElement
    ? firstChild(presDoc.documentElement, 'sldSz')
    : null;
  const cxEmu = sldSz ? Number(getAttr(sldSz, 'cx') ?? 12192000) : 12192000;
  const cyEmu = sldSz ? Number(getAttr(sldSz, 'cy') ?? 6858000) : 6858000;

  const widthPx = Math.max(120, Math.round(cxEmu / EMU_PER_PX));
  const heightPx = Math.max(90, Math.round(cyEmu / EMU_PER_PX));
  const widthPt = Math.max(72, cxEmu / EMU_PER_PT);
  const heightPt = Math.max(54, cyEmu / EMU_PER_PT);

  const defaultTextStyle = presDoc?.documentElement
    ? firstChild(presDoc.documentElement, 'defaultTextStyle')
    : null;

  const slidePaths = getOrderedSlidePaths(presDoc, presRels, zip);
  if (slidePaths.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No slides were found in this PPTX file.');
  }

  const fallbackThemePath = Object.values(presRels).find((p) => p.includes('theme/'));
  const fallbackThemeDoc = fallbackThemePath
    ? await readZipXml(zip, fallbackThemePath)
    : await readZipXml(zip, 'ppt/theme/theme1.xml');
  const fallbackPalette = parseThemePalette(fallbackThemeDoc);

  const layoutCache = new Map<string, ParsedLayoutOrMaster>();
  const masterCache = new Map<string, ParsedLayoutOrMaster>();
  const mediaCache = new Map<string, MediaAsset | null>();

  const slides: ParsedSlide[] = [];

  for (let idx = 0; idx < slidePaths.length; idx++) {
    throwIfAborted(signal);
    const slidePath = slidePaths[idx];
    const slideDoc = await readZipXml(zip, slidePath);
    if (!slideDoc?.documentElement) continue;

    const slideNumber = idx + 1;
    const slideRels = await readRels(zip, slidePath);
    const layoutPath = Object.values(slideRels).find((p) => p.includes('slideLayout'));
    const layoutInfo = layoutPath
      ? await loadLayout(zip, layoutPath, layoutCache, masterCache, mediaCache, defaultTextStyle)
      : null;

    let palette = layoutInfo?.layout.palette ?? fallbackPalette;
    const clrMapOvr = firstChild(slideDoc.documentElement, 'clrMapOvr');
    const overrideMapping = clrMapOvr ? firstChild(clrMapOvr, 'overrideClrMapping') : null;
    if (overrideMapping) {
      palette = applyClrMapElement(palette, overrideMapping);
    }

    const cSld = firstChild(slideDoc.documentElement, 'cSld');
    const slideBgEl = cSld ? firstChild(cSld, 'bg') : null;
    const background =
      (await parseBackgroundElement(slideBgEl, slideRels, palette, zip, mediaCache)) ??
      (layoutInfo?.layout.bgEl
        ? await parseBackgroundElement(
            layoutInfo.layout.bgEl,
            layoutInfo.layout.rels,
            palette,
            zip,
            mediaCache,
          )
        : null) ??
      (layoutInfo?.master?.bgEl
        ? await parseBackgroundElement(
            layoutInfo.master.bgEl,
            layoutInfo.master.rels,
            palette,
            zip,
            mediaCache,
          )
        : null);

    const showMasterSp = getAttr(slideDoc.documentElement, 'showMasterSp') !== '0';
    const showMasterLayout = cSld ? getAttr(cSld, 'showMasterSp') !== '0' : true;
    const includeMasterShapes = showMasterSp && showMasterLayout;

    const elements: SlideElement[] = [];
    if (includeMasterShapes && layoutInfo?.master?.decorativeElements.length) {
      elements.push(...layoutInfo.master.decorativeElements);
    }
    if (includeMasterShapes && layoutInfo?.layout.decorativeElements.length) {
      elements.push(...layoutInfo.layout.decorativeElements);
    }

    const spTree = cSld ? firstChild(cSld, 'spTree') : null;
    if (spTree) {
      const slideElements = await parseShapeTreeChildren(spTree, {
        zip,
        rels: slideRels,
        palette,
        slideNumber,
        mediaCache,
        layout: layoutInfo?.layout,
        master: layoutInfo?.master,
        defaultTextStyle,
        skipPlaceholders: false,
      });
      elements.push(...slideElements);
    }

    slides.push({
      slideNumber,
      widthPx,
      heightPx,
      widthPt,
      heightPt,
      background,
      elements,
    });
  }

  if (slides.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No readable slides were found in this PPTX file.');
  }

  const cleanup = () => {
    if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') {
      return;
    }
    for (const asset of mediaCache.values()) {
      if (asset?.dataUrl.startsWith('blob:')) {
        URL.revokeObjectURL(asset.dataUrl);
      }
    }
  };

  return {
    slideCount: slides.length,
    widthPx,
    heightPx,
    widthPt,
    heightPt,
    slides,
    cleanup,
  };
}
