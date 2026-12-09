import {
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  TextRun,
} from 'docx';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { runSequentialBatch } from '../../shared/batchUtils';
import { readBlobAsText } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';
import { isLikelyTxtFile } from '../to_md/convert';

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface TxtToDocxOptions {
  detectHeadings?: boolean;
  preserveLineBreaks?: boolean;
}

export interface TxtToDocxBatchOptions extends TxtToDocxOptions {
  /** Merge all TXT files into a single DOCX document (default true). */
  merge?: boolean;
}

function isHeadingBlock(line: string, isFirstBlock: boolean): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 80) return false;
  if (/[.!?]$/.test(trimmed)) return false;
  if (/^[-*•–—\d]/.test(trimmed)) return false;
  const letters = trimmed.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 3 && trimmed === trimmed.toUpperCase()) return true;
  return isFirstBlock && trimmed.length <= 60 && !trimmed.includes(':');
}

function buildTxtParagraphs(
  normalized: string,
  detectHeadings: boolean,
  preserveLineBreaks: boolean,
): { paragraphs: Paragraph[]; words: number } {
  const blocks = normalized.split(/\n{2,}/);
  const paragraphs: Paragraph[] = [];

  blocks.forEach((block, blockIndex) => {
    const lines = block.split('\n').map((l) => l.replace(/\s+$/g, ''));

    if (
      detectHeadings &&
      lines.length === 1 &&
      isHeadingBlock(lines[0], blockIndex === 0)
    ) {
      paragraphs.push(
        new Paragraph({
          text: lines[0].trim(),
          heading:
            blockIndex === 0 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
          spacing: { before: blockIndex === 0 ? 0 : 200, after: 120 },
        }),
      );
      return;
    }

    if (preserveLineBreaks) {
      const children: TextRun[] = [];
      lines.forEach((line, idx) => {
        if (idx > 0) {
          children.push(new TextRun({ break: 1, text: line }));
        } else {
          children.push(new TextRun({ text: line }));
        }
      });
      paragraphs.push(
        new Paragraph({
          children,
          spacing: { after: 160 },
        }),
      );
    } else {
      paragraphs.push(
        new Paragraph({
          text: lines.join(' '),
          spacing: { after: 160 },
        }),
      );
    }
  });

  return { paragraphs, words: normalized.split(/\s+/).length };
}

async function readAndValidateTxt(
  file: File,
  signal?: AbortSignal,
): Promise<string> {
  if (!isLikelyTxtFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected TXT file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'Text file is empty');
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);

  const raw = await readBlobAsText(file);
  throwIfAborted(signal);

  const normalized = raw.replace(/\r\n?/g, '\n').trim();
  if (!normalized) {
    throw new ConverterError('EMPTY_FILE', 'Text file has no content');
  }
  return normalized;
}

export async function convertTxtToDocx(
  file: File,
  options: TxtToDocxOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const detectHeadings = options.detectHeadings ?? true;
  const preserveLineBreaks = options.preserveLineBreaks ?? true;

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 25 });
  const normalized = await readAndValidateTxt(file, signal);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 55 });
  const { paragraphs, words } = buildTxtParagraphs(
    normalized,
    detectHeadings,
    preserveLineBreaks,
  );

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 85 });

  const doc = new Document({
    sections: [{ children: paragraphs }],
  });
  const docxBuffer = await Packer.toArrayBuffer(doc);
  throwIfAborted(signal);

  const blob = new Blob([docxBuffer], { type: DOCX_MIME });
  const baseName = getBaseFileName(file.name);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName: `${baseName}.docx`,
        mimeType: DOCX_MIME,
        blob,
      },
    ],
    pageCount: 1,
    wordCount: words,
    blockCount: paragraphs.length,
  };
}

export async function convertTxtsToDocx(
  files: readonly File[],
  options: TxtToDocxBatchOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No TXT files provided');
  }
  const merge = options.merge ?? true;
  if (!merge || files.length === 1) {
    return runSequentialBatch(
      files,
      'docx',
      (file, prog, sig) => convertTxtToDocx(file, options, prog, sig),
      onProgress,
      signal,
    );
  }

  const detectHeadings = options.detectHeadings ?? true;
  const preserveLineBreaks = options.preserveLineBreaks ?? true;
  const allParagraphs: Paragraph[] = [];
  let totalWords = 0;

  for (let i = 0; i < files.length; i++) {
    onProgress?.({
      phase: i === 0 ? 'loading' : 'processing',
      current: i + 1,
      total: files.length,
      percent: Math.round(15 + (i / files.length) * 60),
    });

    const normalized = await readAndValidateTxt(files[i], signal);
    if (i > 0) {
      allParagraphs.push(new Paragraph({ children: [new PageBreak()] }));
    }
    const { paragraphs, words } = buildTxtParagraphs(
      normalized,
      detectHeadings,
      preserveLineBreaks,
    );
    allParagraphs.push(...paragraphs);
    totalWords += words;
  }

  throwIfAborted(signal);
  onProgress?.({
    phase: 'finalizing',
    current: files.length,
    total: files.length,
    percent: 85,
  });

  const doc = new Document({
    sections: [{ children: allParagraphs }],
  });
  const docxBuffer = await Packer.toArrayBuffer(doc);
  throwIfAborted(signal);

  const blob = new Blob([docxBuffer], { type: DOCX_MIME });
  const baseName = getBaseFileName(files[0].name);

  onProgress?.({
    phase: 'finalizing',
    current: files.length,
    total: files.length,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName: `${baseName}.docx`,
        mimeType: DOCX_MIME,
        blob,
      },
    ],
    pageCount: files.length,
    wordCount: totalWords,
    blockCount: allParagraphs.length,
  };
}
