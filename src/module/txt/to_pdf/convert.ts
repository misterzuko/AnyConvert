import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { bytesToBlob } from '../../shared/bufferUtils';
import { readBlobAsText } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { createYieldController, throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';
import { isLikelyTxtFile } from '../to_md/convert';

export type TxtPdfPageSize = 'a4' | 'letter';
export type TxtPdfFontFamily = 'sans' | 'mono';
export type TxtPdfFontSize = 10 | 11 | 12;

export interface TxtToPdfOptions {
  pageSize?: TxtPdfPageSize;
  fontFamily?: TxtPdfFontFamily;
  fontSize?: TxtPdfFontSize;
}

const PAGE_DIMENSIONS: Record<TxtPdfPageSize, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const MARGIN_X = 52;
const MARGIN_Y = 56;

const NEEDS_SANITIZE_RE = /[\t\u00A0\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]|[^\x20-\x7E]/;

function sanitizeWinAnsi(text: string): string {
  if (!text || !NEEDS_SANITIZE_RE.test(text)) {
    return text;
  }
  return text
    .replace(/\t/g, '    ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function buildWidthTable(font: PDFFont, fontSize: number): Float32Array {
  const table = new Float32Array(256);
  const fallback = font.widthOfTextAtSize('?', fontSize);
  table.fill(fallback);
  for (let code = 32; code <= 126; code++) {
    table[code] = font.widthOfTextAtSize(String.fromCharCode(code), fontSize);
  }
  for (let code = 160; code <= 255; code++) {
    table[code] = font.widthOfTextAtSize(String.fromCharCode(code), fontSize);
  }
  return table;
}

function measureWithTable(text: string, widthTable: Float32Array): number {
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    w += code < 256 ? widthTable[code] : widthTable[63];
  }
  return w;
}

function countWordsFast(text: string): number {
  let count = 0;
  let inWord = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    const isSpace = c === 32 || c === 9 || c === 10 || c === 13 || c === 160;
    if (isSpace) {
      inWord = false;
    } else if (!inWord) {
      inWord = true;
      count++;
    }
  }
  return count;
}

function appendWrappedLine(
  out: string[],
  line: string,
  widthTable: Float32Array | null,
  monoCharWidth: number,
  maxWidth: number,
): void {
  const safe = sanitizeWinAnsi(line.replace(/\s+$/g, ''));
  if (!safe) {
    out.push('');
    return;
  }

  const measure = (s: string) =>
    widthTable ? measureWithTable(s, widthTable) : s.length * monoCharWidth;

  // Fast path: whole line fits without wrapping
  if (measure(safe) <= maxWidth) {
    out.push(safe);
    return;
  }

  const tokens = safe.split(/(\s+)/);
  let current = '';
  let currentWidth = 0;
  const startLen = out.length;

  for (let ti = 0; ti < tokens.length; ti++) {
    const token = tokens[ti];
    if (!token) continue;
    const tokenWidth = measure(token);
    if (currentWidth + tokenWidth <= maxWidth) {
      current += token;
      currentWidth += tokenWidth;
      continue;
    }

    const trimmedCurrent = current.trimEnd();
    if (trimmedCurrent) {
      out.push(trimmedCurrent);
      current = '';
      currentWidth = 0;
    }

    const trimmedToken = token.trimStart();
    if (!trimmedToken) continue;

    const trimmedWidth = measure(trimmedToken);
    if (trimmedWidth <= maxWidth) {
      current = trimmedToken;
      currentWidth = trimmedWidth;
    } else {
      let chunk = '';
      let chunkWidth = 0;
      for (let ci = 0; ci < trimmedToken.length; ci++) {
        const chWidth = widthTable
          ? (trimmedToken.charCodeAt(ci) < 256
              ? widthTable[trimmedToken.charCodeAt(ci)]
              : widthTable[63])
          : monoCharWidth;
        if (chunkWidth + chWidth <= maxWidth) {
          chunk += trimmedToken[ci];
          chunkWidth += chWidth;
        } else {
          if (chunk) out.push(chunk);
          chunk = trimmedToken[ci];
          chunkWidth = chWidth;
        }
      }
      current = chunk;
      currentWidth = chunkWidth;
    }
  }

  const tail = current.trimEnd();
  if (tail) {
    out.push(tail);
  }

  if (out.length === startLen) {
    out.push('');
  }
}

export async function convertTxtToPdf(
  file: File,
  options: TxtToPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelyTxtFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected TXT file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'Text file is empty');
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 20 });
  const raw = await readBlobAsText(file);
  throwIfAborted(signal);

  if (!/\S/.test(raw)) {
    throw new ConverterError('EMPTY_FILE', 'Text file has no content');
  }

  const pageSize: TxtPdfPageSize = options.pageSize ?? 'a4';
  const fontFamily: TxtPdfFontFamily = options.fontFamily ?? 'sans';
  const fontSize: TxtPdfFontSize = options.fontSize ?? 11;
  const lineHeight = fontSize * 1.45;

  const [pageWidth, pageHeight] = PAGE_DIMENSIONS[pageSize];
  const contentWidth = pageWidth - MARGIN_X * 2;

  const pdfDoc = await PDFDocument.create();
  const isMono = fontFamily === 'mono';
  const font = await pdfDoc.embedFont(
    isMono ? StandardFonts.Courier : StandardFonts.Helvetica,
  );
  const textColor = rgb(0.1, 0.13, 0.19);
  const monoCharWidth = isMono ? font.widthOfTextAtSize('M', fontSize) : 0;
  const widthTable = isMono ? null : buildWidthTable(font, fontSize);

  const yieldIfNeeded = createYieldController(undefined, signal);
  const rawLines = raw.replace(/\r\n?/g, '\n').split('\n');
  const wrappedLines: string[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    appendWrappedLine(
      wrappedLines,
      rawLines[i],
      widthTable,
      monoCharWidth,
      contentWidth,
    );
    if ((i + 1) % 200 === 0) {
      await yieldIfNeeded();
    }
  }
  throwIfAborted(signal);

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - MARGIN_Y;
  const totalLines = Math.max(1, wrappedLines.length);

  for (let i = 0; i < wrappedLines.length; i++) {
    if (cursorY - lineHeight < MARGIN_Y) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - MARGIN_Y;
    }

    const line = wrappedLines[i];
    if (line) {
      page.drawText(line, {
        x: MARGIN_X,
        y: cursorY - fontSize,
        size: fontSize,
        font,
        color: textColor,
      });
    }
    cursorY -= lineHeight;

    if ((i + 1) % 80 === 0) {
      onProgress?.({
        phase: 'processing',
        current: i + 1,
        total: totalLines,
        percent: Math.round(30 + ((i + 1) / totalLines) * 55),
      });
      await yieldIfNeeded();
    }
  }

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 95 });
  const pdfBytes = await pdfDoc.save();
  const blob = bytesToBlob(pdfBytes, 'application/pdf');
  const baseName = getBaseFileName(file.name);
  const words = countWordsFast(raw);
  const pageCount = pdfDoc.getPageCount();

  onProgress?.({
    phase: 'finalizing',
    current: pageCount,
    total: pageCount,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName: `${baseName}.pdf`,
        mimeType: 'application/pdf',
        blob,
      },
    ],
    pageCount,
    wordCount: words,
  };
}
