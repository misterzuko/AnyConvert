import JSZip from 'jszip';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { ConverterError } from '../../types';

export type DocxAlignment = 'left' | 'center' | 'right' | 'justify';

export interface DocxRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  color?: string;
  fontSizePt?: number;
  fontFamily?: string;
  linkUrl?: string;
}

export interface DocxParagraphMeta {
  alignment?: DocxAlignment;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  leftIndentPt?: number;
  firstLineIndentPt?: number;
  lineSpacingMultiplier?: number;
}

export interface DocxTableCellParagraph {
  runs: DocxRun[];
  alignment?: DocxAlignment;
}

export interface DocxTableCell {
  paragraphs: DocxTableCellParagraph[];
  colSpan?: number;
  rowSpan?: number;
  vMergedContinuation?: boolean;
  isHeader?: boolean;
  backgroundColor?: string;
  widthPt?: number;
}

export interface DocxTableRow {
  cells: DocxTableCell[];
  isHeader?: boolean;
}

export type DocxBlock =
  | ({ type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; runs: DocxRun[] } & DocxParagraphMeta)
  | ({ type: 'paragraph'; runs: DocxRun[] } & DocxParagraphMeta)
  | ({
      type: 'list-item';
      ordered: boolean;
      level: number;
      runs: DocxRun[];
    } & DocxParagraphMeta)
  | ({ type: 'blockquote'; runs: DocxRun[] } & DocxParagraphMeta)
  | {
      type: 'table';
      rows: string[][];
      structuredRows?: DocxTableRow[];
      colWidthsPt?: number[];
    }
  | { type: 'page-break' };

export interface DocxPageSetup {
  widthPt: number;
  heightPt: number;
  marginsPt: { top: number; right: number; bottom: number; left: number };
}

export interface ParsedDocxDocument {
  blocks: DocxBlock[];
  wordCount: number;
  pageSetup?: DocxPageSetup;
}

interface ParsedStyleDefinition {
  styleId: string;
  type: 'paragraph' | 'character' | 'table' | 'other';
  name?: string;
  basedOn?: string;
  outlineLevel?: number;
  alignment?: DocxAlignment;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  leftIndentPt?: number;
  firstLineIndentPt?: number;
  lineSpacingMultiplier?: number;
  numId?: string;
  numLevel?: number;
  runProps: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strike?: boolean;
    code?: boolean;
    color?: string;
    fontSizePt?: number;
    fontFamily?: string;
  };
}

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function isLikelyDocxFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return lower.endsWith('.docx') || file.type.toLowerCase() === DOCX_MIME;
}

function getDirectChildrenByLocalName(
  parent: Element,
  localName: string,
): Element[] {
  const result: Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1) {
      const el = node as Element;
      if (el.localName === localName) {
        result.push(el);
      }
    }
  }
  return result;
}

function findFirstChildByLocalName(
  parent: Element,
  localName: string,
): Element | null {
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1) {
      const el = node as Element;
      if (el.localName === localName) {
        return el;
      }
    }
  }
  return null;
}

function getAttr(el: Element | null, localName: string): string | null {
  if (!el) return null;
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (attr.localName === localName || attr.name === localName) {
      return attr.value;
    }
  }
  return null;
}

function readOptionalFlag(rPr: Element | null, flagName: string): boolean | undefined {
  if (!rPr) return undefined;
  const el = findFirstChildByLocalName(rPr, flagName);
  if (!el) return undefined;
  const val = getAttr(el, 'val');
  if (val === '0' || val === 'false') return false;
  return true;
}

function parseHexColor(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/^#/, '').trim().toUpperCase();
  if (/^[0-9A-F]{6}$/.test(cleaned)) {
    return cleaned;
  }
  return undefined;
}

function isMonospaceFont(fontName: string): boolean {
  const lower = fontName.toLowerCase();
  return (
    lower.includes('courier') ||
    lower.includes('consolas') ||
    lower.includes('mono') ||
    lower.includes('menlo')
  );
}

function parseRunStyleProps(
  rPr: Element | null,
): ParsedStyleDefinition['runProps'] {
  if (!rPr) return {};
  const bold = readOptionalFlag(rPr, 'b');
  const italic = readOptionalFlag(rPr, 'i');
  const strike = readOptionalFlag(rPr, 'strike');

  const uEl = findFirstChildByLocalName(rPr, 'u');
  const uVal = getAttr(uEl, 'val');
  const underline = uEl ? uVal !== 'none' : undefined;

  const colorEl = findFirstChildByLocalName(rPr, 'color');
  const color = parseHexColor(getAttr(colorEl, 'val'));

  const szEl = findFirstChildByLocalName(rPr, 'sz');
  const szHalfPt = Number(getAttr(szEl, 'val') ?? 0);
  const fontSizePt = szHalfPt > 0 ? szHalfPt / 2 : undefined;

  const rFonts = findFirstChildByLocalName(rPr, 'rFonts');
  const fontFamily =
    getAttr(rFonts, 'ascii') ??
    getAttr(rFonts, 'hAnsi') ??
    getAttr(rFonts, 'cs') ??
    undefined;

  const code = fontFamily ? isMonospaceFont(fontFamily) : undefined;

  return {
    bold,
    italic,
    underline,
    strike,
    code,
    color,
    fontSizePt,
    fontFamily: fontFamily || undefined,
  };
}

function parseAlignment(val: string | null): DocxAlignment | undefined {
  if (!val) return undefined;
  switch (val.toLowerCase()) {
    case 'center':
      return 'center';
    case 'right':
    case 'end':
      return 'right';
    case 'both':
    case 'distribute':
      return 'justify';
    case 'left':
    case 'start':
      return 'left';
    default:
      return undefined;
  }
}

function parseParagraphStyleProps(pPr: Element | null): Partial<ParsedStyleDefinition> {
  if (!pPr) return {};
  const jcEl = findFirstChildByLocalName(pPr, 'jc');
  const alignment = parseAlignment(getAttr(jcEl, 'val'));

  const outlineEl = findFirstChildByLocalName(pPr, 'outlineLvl');
  const outlineRaw = getAttr(outlineEl, 'val');
  const outlineLevel =
    outlineRaw !== null && Number.isFinite(Number(outlineRaw))
      ? Number(outlineRaw)
      : undefined;

  const spacingEl = findFirstChildByLocalName(pPr, 'spacing');
  const beforeTwips = Number(getAttr(spacingEl, 'before') ?? NaN);
  const afterTwips = Number(getAttr(spacingEl, 'after') ?? NaN);
  const lineRaw = Number(getAttr(spacingEl, 'line') ?? NaN);
  const lineRule = (getAttr(spacingEl, 'lineRule') ?? 'auto').toLowerCase();

  const indEl = findFirstChildByLocalName(pPr, 'ind');
  const leftTwips = Number(getAttr(indEl, 'left') ?? getAttr(indEl, 'start') ?? NaN);
  const firstLineTwips = Number(getAttr(indEl, 'firstLine') ?? NaN);

  const numPr = findFirstChildByLocalName(pPr, 'numPr');
  const numIdEl = numPr ? findFirstChildByLocalName(numPr, 'numId') : null;
  const ilvlEl = numPr ? findFirstChildByLocalName(numPr, 'ilvl') : null;
  const numId = getAttr(numIdEl, 'val') ?? undefined;
  const numLevel =
    ilvlEl !== null ? Math.max(0, Number(getAttr(ilvlEl, 'val') ?? 0) || 0) : undefined;

  return {
    outlineLevel,
    alignment,
    spaceBeforePt: Number.isFinite(beforeTwips) ? beforeTwips / 20 : undefined,
    spaceAfterPt: Number.isFinite(afterTwips) ? afterTwips / 20 : undefined,
    lineSpacingMultiplier:
      Number.isFinite(lineRaw) && lineRule === 'auto' && lineRaw > 0
        ? Math.round((lineRaw / 240) * 100) / 100
        : undefined,
    leftIndentPt: Number.isFinite(leftTwips) ? leftTwips / 20 : undefined,
    firstLineIndentPt: Number.isFinite(firstLineTwips)
      ? firstLineTwips / 20
      : undefined,
    numId,
    numLevel,
  };
}

interface StylesContext {
  stylesById: Map<string, ParsedStyleDefinition>;
  defaultRunProps: ParsedStyleDefinition['runProps'];
  defaultParaProps: Partial<ParsedStyleDefinition>;
}

function parseStylesXml(xmlText: string): StylesContext {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const root = doc.documentElement;
  const rawStyles = new Map<string, ParsedStyleDefinition>();
  let defaultRunProps: ParsedStyleDefinition['runProps'] = {};
  let defaultParaProps: Partial<ParsedStyleDefinition> = {};

  if (!root) {
    return { stylesById: rawStyles, defaultRunProps, defaultParaProps };
  }

  const docDefaults = findFirstChildByLocalName(root, 'docDefaults');
  if (docDefaults) {
    const rPrDefault = findFirstChildByLocalName(docDefaults, 'rPrDefault');
    const rPr = rPrDefault ? findFirstChildByLocalName(rPrDefault, 'rPr') : null;
    defaultRunProps = parseRunStyleProps(rPr);

    const pPrDefault = findFirstChildByLocalName(docDefaults, 'pPrDefault');
    const pPr = pPrDefault ? findFirstChildByLocalName(pPrDefault, 'pPr') : null;
    defaultParaProps = parseParagraphStyleProps(pPr);
  }

  for (const styleEl of getDirectChildrenByLocalName(root, 'style')) {
    const styleId = getAttr(styleEl, 'styleId');
    if (!styleId) continue;

    const rawType = (getAttr(styleEl, 'type') ?? '').toLowerCase();
    const type: ParsedStyleDefinition['type'] =
      rawType === 'paragraph' || rawType === 'character' || rawType === 'table'
        ? rawType
        : 'other';

    const nameEl = findFirstChildByLocalName(styleEl, 'name');
    const basedOnEl = findFirstChildByLocalName(styleEl, 'basedOn');
    const pPr = findFirstChildByLocalName(styleEl, 'pPr');
    const rPr = findFirstChildByLocalName(styleEl, 'rPr');

    const pProps = parseParagraphStyleProps(pPr);
    const runProps = parseRunStyleProps(rPr);

    rawStyles.set(styleId, {
      styleId,
      type,
      name: getAttr(nameEl, 'val') ?? undefined,
      basedOn: getAttr(basedOnEl, 'val') ?? undefined,
      ...pProps,
      runProps,
    });
  }

  // Resolve basedOn inheritance chain safely with cycle guard
  const resolved = new Map<string, ParsedStyleDefinition>();
  const resolveStyle = (
    id: string,
    visiting: Set<string>,
  ): ParsedStyleDefinition | undefined => {
    const cached = resolved.get(id);
    if (cached) return cached;
    const raw = rawStyles.get(id);
    if (!raw) return undefined;
    if (visiting.has(id)) return raw;

    visiting.add(id);
    const parent = raw.basedOn ? resolveStyle(raw.basedOn, visiting) : undefined;
    visiting.delete(id);

    const merged: ParsedStyleDefinition = parent
      ? {
          styleId: raw.styleId,
          type: raw.type,
          name: raw.name ?? parent.name,
          basedOn: raw.basedOn,
          outlineLevel: raw.outlineLevel ?? parent.outlineLevel,
          alignment: raw.alignment ?? parent.alignment,
          spaceBeforePt: raw.spaceBeforePt ?? parent.spaceBeforePt,
          spaceAfterPt: raw.spaceAfterPt ?? parent.spaceAfterPt,
          leftIndentPt: raw.leftIndentPt ?? parent.leftIndentPt,
          firstLineIndentPt: raw.firstLineIndentPt ?? parent.firstLineIndentPt,
          lineSpacingMultiplier:
            raw.lineSpacingMultiplier ?? parent.lineSpacingMultiplier,
          numId: raw.numId ?? parent.numId,
          numLevel: raw.numLevel ?? parent.numLevel,
          runProps: {
            ...parent.runProps,
            ...Object.fromEntries(
              Object.entries(raw.runProps).filter(([, v]) => v !== undefined),
            ),
          },
        }
      : raw;

    resolved.set(id, merged);
    return merged;
  };

  for (const id of rawStyles.keys()) {
    resolveStyle(id, new Set());
  }

  return { stylesById: resolved, defaultRunProps, defaultParaProps };
}

function detectHeadingLevel(
  styleVal: string | null,
  resolvedStyle?: ParsedStyleDefinition,
): 1 | 2 | 3 | 4 | 5 | 6 | null {
  if (
    resolvedStyle?.outlineLevel !== undefined &&
    resolvedStyle.outlineLevel >= 0 &&
    resolvedStyle.outlineLevel <= 5
  ) {
    return (resolvedStyle.outlineLevel + 1) as 1 | 2 | 3 | 4 | 5 | 6;
  }

  const candidates = [styleVal, resolvedStyle?.name, resolvedStyle?.basedOn];
  for (const cand of candidates) {
    if (!cand) continue;
    const lower = cand.toLowerCase();
    if (lower === 'title') return 1;
    if (lower === 'subtitle') return 2;
    const match = /heading\s*([1-6])/i.exec(cand);
    if (match) {
      return Number(match[1]) as 1 | 2 | 3 | 4 | 5 | 6;
    }
  }
  return null;
}

function parseRunElement(
  runEl: Element,
  stylesCtx: StylesContext,
  paraRunDefaults: ParsedStyleDefinition['runProps'],
  linkUrl?: string,
): DocxRun | null {
  const rPr = findFirstChildByLocalName(runEl, 'rPr');
  const rStyleEl = rPr ? findFirstChildByLocalName(rPr, 'rStyle') : null;
  const rStyleId = getAttr(rStyleEl, 'val');
  const charStyle = rStyleId ? stylesCtx.stylesById.get(rStyleId) : undefined;
  const directProps = parseRunStyleProps(rPr);

  const bold =
    directProps.bold ??
    charStyle?.runProps.bold ??
    paraRunDefaults.bold ??
    stylesCtx.defaultRunProps.bold ??
    false;
  const italic =
    directProps.italic ??
    charStyle?.runProps.italic ??
    paraRunDefaults.italic ??
    stylesCtx.defaultRunProps.italic ??
    false;
  const underline =
    directProps.underline ??
    charStyle?.runProps.underline ??
    paraRunDefaults.underline ??
    stylesCtx.defaultRunProps.underline ??
    false;
  const strike =
    directProps.strike ??
    charStyle?.runProps.strike ??
    paraRunDefaults.strike ??
    stylesCtx.defaultRunProps.strike ??
    false;
  const fontFamily =
    directProps.fontFamily ??
    charStyle?.runProps.fontFamily ??
    paraRunDefaults.fontFamily ??
    stylesCtx.defaultRunProps.fontFamily;
  const code =
    directProps.code ??
    charStyle?.runProps.code ??
    paraRunDefaults.code ??
    (fontFamily ? isMonospaceFont(fontFamily) : false);
  const color =
    directProps.color ??
    charStyle?.runProps.color ??
    paraRunDefaults.color ??
    stylesCtx.defaultRunProps.color;
  const fontSizePt =
    directProps.fontSizePt ??
    charStyle?.runProps.fontSizePt ??
    paraRunDefaults.fontSizePt ??
    stylesCtx.defaultRunProps.fontSizePt;

  let text = '';
  for (let i = 0; i < runEl.childNodes.length; i++) {
    const child = runEl.childNodes[i];
    if (child.nodeType !== 1) continue;
    const el = child as Element;
    if (el.localName === 't' || el.localName === 'delText') {
      text += el.textContent ?? '';
    } else if (el.localName === 'tab') {
      text += '\t';
    } else if (el.localName === 'br') {
      const brType = getAttr(el, 'type');
      if (brType !== 'page') {
        text += '\n';
      }
    }
  }

  if (!text) return null;
  return {
    text,
    bold: bold || undefined,
    italic: italic || undefined,
    underline: underline || undefined,
    strike: strike || undefined,
    code: code || undefined,
    color,
    fontSizePt,
    fontFamily,
    linkUrl,
  };
}

function hasExplicitPageBreak(pEl: Element): boolean {
  const runs = getDirectChildrenByLocalName(pEl, 'r');
  for (const r of runs) {
    for (const br of getDirectChildrenByLocalName(r, 'br')) {
      if (getAttr(br, 'type') === 'page') {
        return true;
      }
    }
  }
  return false;
}

function extractParagraphRuns(
  pEl: Element,
  rels: Map<string, string>,
  stylesCtx: StylesContext,
  paraRunDefaults: ParsedStyleDefinition['runProps'],
): DocxRun[] {
  const runs: DocxRun[] = [];

  for (let i = 0; i < pEl.childNodes.length; i++) {
    const node = pEl.childNodes[i];
    if (node.nodeType !== 1) continue;
    const el = node as Element;

    if (el.localName === 'r') {
      const parsed = parseRunElement(el, stylesCtx, paraRunDefaults);
      if (parsed) runs.push(parsed);
    } else if (el.localName === 'hyperlink') {
      const relId = getAttr(el, 'id');
      const url = relId ? rels.get(relId) : undefined;
      for (const childRun of getDirectChildrenByLocalName(el, 'r')) {
        const parsed = parseRunElement(childRun, stylesCtx, paraRunDefaults, url);
        if (parsed) runs.push(parsed);
      }
    }
  }

  return runs;
}

function parseTable(
  tblEl: Element,
  rels: Map<string, string>,
  stylesCtx: StylesContext,
): DocxBlock | null {
  const tblGrid = findFirstChildByLocalName(tblEl, 'tblGrid');
  const colWidthsPt = tblGrid
    ? getDirectChildrenByLocalName(tblGrid, 'gridCol')
        .map((gc) => Number(getAttr(gc, 'w') ?? 0) / 20)
        .filter((w) => Number.isFinite(w) && w > 0)
    : undefined;

  const trElements = getDirectChildrenByLocalName(tblEl, 'tr');
  const structuredRows: DocxTableRow[] = [];
  const plainRows: string[][] = [];

  // Track active vMerge restarts per visual column index
  const activeVerticalMerges = new Map<number, DocxTableCell>();

  for (const tr of trElements) {
    const trPr = findFirstChildByLocalName(tr, 'trPr');
    const tblHeaderEl = trPr ? findFirstChildByLocalName(trPr, 'tblHeader') : null;
    const tblHeaderVal = tblHeaderEl ? getAttr(tblHeaderEl, 'val')?.toLowerCase() : undefined;
    const isHeaderRow = Boolean(
      tblHeaderEl && tblHeaderVal !== '0' && tblHeaderVal !== 'false',
    );
    const tcElements = getDirectChildrenByLocalName(tr, 'tc');

    const cells: DocxTableCell[] = [];
    const plainCells: string[] = [];
    let colCursor = 0;

    for (const tc of tcElements) {
      const tcPr = findFirstChildByLocalName(tc, 'tcPr');
      const gridSpanEl = tcPr ? findFirstChildByLocalName(tcPr, 'gridSpan') : null;
      const colSpan = Math.max(1, Number(getAttr(gridSpanEl, 'val') ?? 1) || 1);

      const vMergeEl = tcPr ? findFirstChildByLocalName(tcPr, 'vMerge') : null;
      const vMergeVal = vMergeEl
        ? (getAttr(vMergeEl, 'val') ?? 'continue').toLowerCase()
        : null;

      const shdEl = tcPr ? findFirstChildByLocalName(tcPr, 'shd') : null;
      const shdFill = parseHexColor(getAttr(shdEl, 'fill'));
      const backgroundColor =
        shdFill && shdFill !== 'FFFFFF' ? shdFill : undefined;

      const tcWEl = tcPr ? findFirstChildByLocalName(tcPr, 'tcW') : null;
      const tcWVal = Number(getAttr(tcWEl, 'w') ?? 0);
      const tcWType = (getAttr(tcWEl, 'type') ?? 'dxa').toLowerCase();
      const widthPt =
        tcWVal > 0 && tcWType === 'dxa' ? tcWVal / 20 : undefined;

      const pElements = getDirectChildrenByLocalName(tc, 'p');
      const paragraphs: DocxTableCellParagraph[] = [];
      for (const p of pElements) {
        const pPr = findFirstChildByLocalName(p, 'pPr');
        const pStyle = pPr ? findFirstChildByLocalName(pPr, 'pStyle') : null;
        const styleId = getAttr(pStyle, 'val');
        const resolved = styleId ? stylesCtx.stylesById.get(styleId) : undefined;
        const directP = parseParagraphStyleProps(pPr);
        const runs = extractParagraphRuns(
          p,
          rels,
          stylesCtx,
          resolved?.runProps ?? {},
        );
        if (runs.length > 0) {
          paragraphs.push({
            runs,
            alignment: directP.alignment ?? resolved?.alignment,
          });
        }
      }

      const cellText = paragraphs
        .map((p) => p.runs.map((r) => r.text).join(''))
        .filter((s) => s.trim().length > 0)
        .join(' ')
        .trim();

      let isVMergeContinuation = false;
      if (vMergeVal === 'restart') {
        const cell: DocxTableCell = {
          paragraphs,
          colSpan: colSpan > 1 ? colSpan : undefined,
          rowSpan: 1,
          isHeader: isHeaderRow || undefined,
          backgroundColor,
          widthPt,
        };
        activeVerticalMerges.set(colCursor, cell);
        cells.push(cell);
      } else if (vMergeVal === 'continue' && activeVerticalMerges.has(colCursor)) {
        const rootCell = activeVerticalMerges.get(colCursor)!;
        rootCell.rowSpan = (rootCell.rowSpan ?? 1) + 1;
        isVMergeContinuation = true;
        cells.push({
          paragraphs,
          colSpan: colSpan > 1 ? colSpan : undefined,
          vMergedContinuation: true,
          isHeader: isHeaderRow || undefined,
          backgroundColor,
          widthPt,
        });
      } else {
        activeVerticalMerges.delete(colCursor);
        cells.push({
          paragraphs,
          colSpan: colSpan > 1 ? colSpan : undefined,
          isHeader: isHeaderRow || undefined,
          backgroundColor,
          widthPt,
        });
      }

      if (!isVMergeContinuation) {
        plainCells.push(cellText);
      } else {
        plainCells.push('');
      }
      for (let k = 1; k < colSpan; k++) {
        plainCells.push('');
      }

      colCursor += colSpan;
    }

    if (cells.length > 0) {
      structuredRows.push({ cells, isHeader: isHeaderRow || undefined });
      plainRows.push(plainCells);
    }
  }

  if (plainRows.length === 0) return null;
  return {
    type: 'table',
    rows: plainRows,
    structuredRows,
    colWidthsPt: colWidthsPt && colWidthsPt.length > 0 ? colWidthsPt : undefined,
  };
}

function parseRelationships(xmlText: string): Map<string, string> {
  const map = new Map<string, string>();
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const relElements = doc.getElementsByTagName('Relationship');
  for (let i = 0; i < relElements.length; i++) {
    const el = relElements[i];
    const id = el.getAttribute('Id');
    const target = el.getAttribute('Target');
    if (id && target) {
      map.set(id, target);
    }
  }
  return map;
}

function parseNumberingFormats(xmlText: string): Map<string, boolean> {
  const abstractFormats = new Map<string, boolean>();
  const numToAbstract = new Map<string, string>();

  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const root = doc.documentElement;
  if (!root) return new Map();

  for (const abs of getDirectChildrenByLocalName(root, 'abstractNum')) {
    const absId = getAttr(abs, 'abstractNumId');
    if (!absId) continue;
    const lvl = findFirstChildByLocalName(abs, 'lvl');
    const numFmt = lvl ? findFirstChildByLocalName(lvl, 'numFmt') : null;
    const val = (getAttr(numFmt, 'val') ?? '').toLowerCase();
    const ordered =
      val === 'decimal' ||
      val === 'lowerroman' ||
      val === 'upperroman' ||
      val === 'lowerletter' ||
      val === 'upperletter';
    abstractFormats.set(absId, ordered);
  }

  for (const num of getDirectChildrenByLocalName(root, 'num')) {
    const numId = getAttr(num, 'numId');
    const absRef = findFirstChildByLocalName(num, 'abstractNumId');
    const absId = getAttr(absRef, 'val');
    if (numId && absId) {
      numToAbstract.set(numId, absId);
    }
  }

  const result = new Map<string, boolean>();
  for (const [numId, absId] of numToAbstract.entries()) {
    result.set(numId, abstractFormats.get(absId) ?? false);
  }
  return result;
}

function parsePageSetup(body: Element): DocxPageSetup | undefined {
  const sectPr = findFirstChildByLocalName(body, 'sectPr');
  if (!sectPr) return undefined;
  const pgSz = findFirstChildByLocalName(sectPr, 'pgSz');
  const pgMar = findFirstChildByLocalName(sectPr, 'pgMar');

  const wTwips = Number(getAttr(pgSz, 'w') ?? 11906);
  const hTwips = Number(getAttr(pgSz, 'h') ?? 16838);
  const widthPt = wTwips > 0 ? wTwips / 20 : 595.28;
  const heightPt = hTwips > 0 ? hTwips / 20 : 841.89;

  const toMargin = (attrName: string, fallback = 54) => {
    const v = Number(getAttr(pgMar, attrName) ?? NaN);
    return Number.isFinite(v) && v >= 0 ? v / 20 : fallback;
  };

  return {
    widthPt,
    heightPt,
    marginsPt: {
      top: toMargin('top'),
      right: toMargin('right'),
      bottom: toMargin('bottom'),
      left: toMargin('left'),
    },
  };
}

export async function parseDocxBuffer(
  buffer: ArrayBuffer,
): Promise<ParsedDocxDocument> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Unable to open DOCX archive',
    );
  }

  const documentEntry = zip.file('word/document.xml');
  if (!documentEntry) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'DOCX archive is missing word/document.xml',
    );
  }

  const relsEntry = zip.file('word/_rels/document.xml.rels');
  const numberingEntry = zip.file('word/numbering.xml');
  const stylesEntry = zip.file('word/styles.xml');

  const [documentXml, relsXml, numberingXml, stylesXml] = await Promise.all([
    documentEntry.async('string'),
    relsEntry ? relsEntry.async('string') : Promise.resolve(null),
    numberingEntry ? numberingEntry.async('string') : Promise.resolve(null),
    stylesEntry ? stylesEntry.async('string') : Promise.resolve(null),
  ]);

  const rels = relsXml
    ? parseRelationships(relsXml)
    : new Map<string, string>();
  const numberingOrdered = numberingXml
    ? parseNumberingFormats(numberingXml)
    : new Map<string, boolean>();
  const stylesCtx: StylesContext = stylesXml
    ? parseStylesXml(stylesXml)
    : {
        stylesById: new Map(),
        defaultRunProps: {},
        defaultParaProps: {},
      };

  const parser = new DOMParser();
  const doc = parser.parseFromString(documentXml, 'application/xml');
  const body =
    findFirstChildByLocalName(doc.documentElement, 'body') ??
    doc.getElementsByTagName('w:body')[0] ??
    doc.getElementsByTagName('body')[0];

  if (!body) {
    throw new ConverterError('CONVERSION_FAILED', 'Malformed DOCX document');
  }

  const pageSetup = parsePageSetup(body);
  const blocks: DocxBlock[] = [];
  let wordCount = 0;

  for (let i = 0; i < body.childNodes.length; i++) {
    const node = body.childNodes[i];
    if (node.nodeType !== 1) continue;
    const el = node as Element;

    if (el.localName === 'p') {
      const pPr = findFirstChildByLocalName(el, 'pPr');
      const pStyle = pPr ? findFirstChildByLocalName(pPr, 'pStyle') : null;
      const styleVal = getAttr(pStyle, 'val');
      const resolvedStyle = styleVal
        ? stylesCtx.stylesById.get(styleVal)
        : undefined;
      const directParaProps = parseParagraphStyleProps(pPr);

      const pageBreakBefore =
        (pPr && findFirstChildByLocalName(pPr, 'pageBreakBefore') !== null) ||
        false;

      if (pageBreakBefore && blocks.length > 0) {
        blocks.push({ type: 'page-break' });
      }

      const runs = extractParagraphRuns(
        el,
        rels,
        stylesCtx,
        resolvedStyle?.runProps ?? {},
      );
      const plainText = runs.map((r) => r.text).join('').trim();

      if (plainText) {
        wordCount += plainText.split(/\s+/).length;

        const meta: DocxParagraphMeta = {
          alignment:
            directParaProps.alignment ??
            resolvedStyle?.alignment ??
            stylesCtx.defaultParaProps.alignment,
          spaceBeforePt:
            directParaProps.spaceBeforePt ??
            resolvedStyle?.spaceBeforePt ??
            stylesCtx.defaultParaProps.spaceBeforePt,
          spaceAfterPt:
            directParaProps.spaceAfterPt ??
            resolvedStyle?.spaceAfterPt ??
            stylesCtx.defaultParaProps.spaceAfterPt,
          leftIndentPt:
            directParaProps.leftIndentPt ??
            resolvedStyle?.leftIndentPt ??
            stylesCtx.defaultParaProps.leftIndentPt,
          firstLineIndentPt:
            directParaProps.firstLineIndentPt ??
            resolvedStyle?.firstLineIndentPt ??
            stylesCtx.defaultParaProps.firstLineIndentPt,
          lineSpacingMultiplier:
            directParaProps.lineSpacingMultiplier ??
            resolvedStyle?.lineSpacingMultiplier ??
            stylesCtx.defaultParaProps.lineSpacingMultiplier,
        };

        const effectiveNumId = directParaProps.numId ?? resolvedStyle?.numId;
        const effectiveNumLevel =
          directParaProps.numLevel ?? resolvedStyle?.numLevel ?? 0;

        const headingLevel = detectHeadingLevel(styleVal, resolvedStyle);
        if (headingLevel) {
          blocks.push({ type: 'heading', level: headingLevel, runs, ...meta });
        } else if (effectiveNumId) {
          const ordered = numberingOrdered.get(effectiveNumId) ?? false;
          blocks.push({
            type: 'list-item',
            ordered,
            level: effectiveNumLevel,
            runs,
            ...meta,
          });
        } else if (
          (styleVal && /quote/i.test(styleVal)) ||
          (resolvedStyle?.name && /quote/i.test(resolvedStyle.name))
        ) {
          blocks.push({ type: 'blockquote', runs, ...meta });
        } else {
          blocks.push({ type: 'paragraph', runs, ...meta });
        }
      }

      if (hasExplicitPageBreak(el)) {
        blocks.push({ type: 'page-break' });
      }
    } else if (el.localName === 'tbl') {
      const table = parseTable(el, rels, stylesCtx);
      if (table && table.type === 'table') {
        for (const row of table.rows) {
          for (const cell of row) {
            if (cell.trim()) {
              wordCount += cell.trim().split(/\s+/).length;
            }
          }
        }
        blocks.push(table);
      }
    }
  }

  if (blocks.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'DOCX contains no readable content');
  }

  return { blocks, wordCount, pageSetup };
}

export async function parseDocxFile(file: File): Promise<ParsedDocxDocument> {
  if (!isLikelyDocxFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected DOCX file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'DOCX file is empty');
  }
  const buffer = await readBlobAsArrayBuffer(file);
  return parseDocxBuffer(buffer);
}
