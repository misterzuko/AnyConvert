import JSZip from 'jszip';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { ConverterError } from '../../types';

export interface DocxRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  linkUrl?: string;
}

export type DocxBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; runs: DocxRun[] }
  | { type: 'paragraph'; runs: DocxRun[] }
  | { type: 'list-item'; ordered: boolean; level: number; runs: DocxRun[] }
  | { type: 'blockquote'; runs: DocxRun[] }
  | { type: 'table'; rows: string[][] }
  | { type: 'page-break' };

export interface ParsedDocxDocument {
  blocks: DocxBlock[];
  wordCount: number;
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

function isFlagEnabled(rPr: Element | null, flagName: string): boolean {
  if (!rPr) return false;
  const el = findFirstChildByLocalName(rPr, flagName);
  if (!el) return false;
  const val = getAttr(el, 'val');
  if (val === '0' || val === 'false') return false;
  return true;
}

function parseRunElement(runEl: Element, linkUrl?: string): DocxRun | null {
  const rPr = findFirstChildByLocalName(runEl, 'rPr');
  const bold = isFlagEnabled(rPr, 'b');
  const italic = isFlagEnabled(rPr, 'i');
  const strike = isFlagEnabled(rPr, 'strike');

  let code = false;
  if (rPr) {
    const rFonts = findFirstChildByLocalName(rPr, 'rFonts');
    const fontName = (
      getAttr(rFonts, 'ascii') ??
      getAttr(rFonts, 'hAnsi') ??
      ''
    ).toLowerCase();
    if (
      fontName.includes('courier') ||
      fontName.includes('consolas') ||
      fontName.includes('mono') ||
      fontName.includes('menlo')
    ) {
      code = true;
    }
  }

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
  return { text, bold, italic, strike, code, linkUrl };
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
): DocxRun[] {
  const runs: DocxRun[] = [];

  for (let i = 0; i < pEl.childNodes.length; i++) {
    const node = pEl.childNodes[i];
    if (node.nodeType !== 1) continue;
    const el = node as Element;

    if (el.localName === 'r') {
      const parsed = parseRunElement(el);
      if (parsed) runs.push(parsed);
    } else if (el.localName === 'hyperlink') {
      const relId = getAttr(el, 'id');
      const url = relId ? rels.get(relId) : undefined;
      for (const childRun of getDirectChildrenByLocalName(el, 'r')) {
        const parsed = parseRunElement(childRun, url);
        if (parsed) runs.push(parsed);
      }
    }
  }

  return runs;
}

function detectHeadingLevel(styleVal: string | null): 1 | 2 | 3 | 4 | 5 | 6 | null {
  if (!styleVal) return null;
  const lower = styleVal.toLowerCase();
  if (lower === 'title') return 1;
  if (lower === 'subtitle') return 2;
  const match = /heading\s*([1-6])/i.exec(styleVal);
  if (match) {
    return Number(match[1]) as 1 | 2 | 3 | 4 | 5 | 6;
  }
  return null;
}

function parseTable(tblEl: Element, rels: Map<string, string>): DocxBlock | null {
  const trElements = getDirectChildrenByLocalName(tblEl, 'tr');
  const rows: string[][] = [];

  for (const tr of trElements) {
    const tcElements = getDirectChildrenByLocalName(tr, 'tc');
    const cells: string[] = [];
    for (const tc of tcElements) {
      const paragraphs = getDirectChildrenByLocalName(tc, 'p');
      const cellText = paragraphs
        .map((p) =>
          extractParagraphRuns(p, rels)
            .map((r) => r.text)
            .join(''),
        )
        .filter((s) => s.trim().length > 0)
        .join(' ');
      cells.push(cellText.trim());
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  if (rows.length === 0) return null;
  return { type: 'table', rows };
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
  // Maps numId -> isOrdered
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

  const [documentXml, relsXml, numberingXml] = await Promise.all([
    documentEntry.async('string'),
    relsEntry ? relsEntry.async('string') : Promise.resolve(null),
    numberingEntry ? numberingEntry.async('string') : Promise.resolve(null),
  ]);

  const rels = relsXml
    ? parseRelationships(relsXml)
    : new Map<string, string>();
  const numberingOrdered = numberingXml
    ? parseNumberingFormats(numberingXml)
    : new Map<string, boolean>();

  const parser = new DOMParser();
  const doc = parser.parseFromString(documentXml, 'application/xml');
  const body =
    findFirstChildByLocalName(doc.documentElement, 'body') ??
    doc.getElementsByTagName('w:body')[0] ??
    doc.getElementsByTagName('body')[0];

  if (!body) {
    throw new ConverterError('CONVERSION_FAILED', 'Malformed DOCX document');
  }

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
      const numPr = pPr ? findFirstChildByLocalName(pPr, 'numPr') : null;
      const pageBreakBefore =
        (pPr && findFirstChildByLocalName(pPr, 'pageBreakBefore') !== null) ||
        false;

      if (pageBreakBefore && blocks.length > 0) {
        blocks.push({ type: 'page-break' });
      }

      const runs = extractParagraphRuns(el, rels);
      const plainText = runs.map((r) => r.text).join('').trim();

      if (plainText) {
        wordCount += plainText.split(/\s+/).length;

        const headingLevel = detectHeadingLevel(styleVal);
        if (headingLevel) {
          blocks.push({ type: 'heading', level: headingLevel, runs });
        } else if (numPr) {
          const ilvlEl = findFirstChildByLocalName(numPr, 'ilvl');
          const numIdEl = findFirstChildByLocalName(numPr, 'numId');
          const level = Math.max(0, Number(getAttr(ilvlEl, 'val') ?? 0) || 0);
          const numId = getAttr(numIdEl, 'val') ?? '';
          const ordered = numberingOrdered.get(numId) ?? false;
          blocks.push({ type: 'list-item', ordered, level, runs });
        } else if (styleVal && /quote/i.test(styleVal)) {
          blocks.push({ type: 'blockquote', runs });
        } else {
          blocks.push({ type: 'paragraph', runs });
        }
      }

      if (hasExplicitPageBreak(el)) {
        blocks.push({ type: 'page-break' });
      }
    } else if (el.localName === 'tbl') {
      const table = parseTable(el, rels);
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

  return { blocks, wordCount };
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
