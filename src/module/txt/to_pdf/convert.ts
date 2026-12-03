import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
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

function sanitizeWinAnsi(text: string): string {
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

function wrapLine(
  line: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const safe = sanitizeWinAnsi(line.replace(/\s+$/g, ''));
  if (!safe) return [''];

  const tokens = safe.split(/(\s+)/);
  const wrapped: string[] = [];
  let current = '';

  for (const token of tokens) {
    if (!token) continue;
    const candidate = current + token;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current.trimEnd()) {
      wrapped.push(current.trimEnd());
      current = '';
    }

    const trimmedToken = token.trimStart();
    if (!trimmedToken) continue;

    if (font.widthOfTextAtSize(trimmedToken, fontSize) <= maxWidth) {
      current = trimmedToken;
    } else {
      let chunk = '';
      for (const ch of trimmedToken) {
        if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
          chunk += ch;
        } else {
          if (chunk) wrapped.push(chunk);
          chunk = ch;
        }
      }
      current = chunk;
    }
  }

  if (current.trimEnd()) {
    wrapped.push(current.trimEnd());
  }

  return wrapped.length > 0 ? wrapped : [''];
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

  if (!raw.trim()) {
    throw new ConverterError('EMPTY_FILE', 'Text file has no content');
  }

  const pageSize: TxtPdfPageSize = options.pageSize ?? 'a4';
  const fontFamily: TxtPdfFontFamily = options.fontFamily ?? 'sans';
  const fontSize: TxtPdfFontSize = options.fontSize ?? 11;
  const lineHeight = fontSize * 1.45;

  const [pageWidth, pageHeight] = PAGE_DIMENSIONS[pageSize];
  const contentWidth = pageWidth - MARGIN_X * 2;

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(
    fontFamily === 'mono' ? StandardFonts.Courier : StandardFonts.Helvetica,
  );
  const textColor = rgb(0.1, 0.13, 0.19);

  const rawLines = raw.replace(/\r\n?/g, '\n').split('\n');
  const wrappedLines: string[] = [];
  for (const line of rawLines) {
    wrappedLines.push(...wrapLine(line, font, fontSize, contentWidth));
  }

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - MARGIN_Y;
  const yieldIfNeeded = createYieldController(undefined, signal);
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
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const baseName = getBaseFileName(file.name);
  const words = raw.trim().split(/\s+/).length;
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
