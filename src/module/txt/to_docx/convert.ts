import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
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

function isHeadingBlock(line: string, isFirstBlock: boolean): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 80) return false;
  if (/[.!?]$/.test(trimmed)) return false;
  if (/^[-*•–—\d]/.test(trimmed)) return false;
  const letters = trimmed.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 3 && trimmed === trimmed.toUpperCase()) return true;
  return isFirstBlock && trimmed.length <= 60 && !trimmed.includes(':');
}

export async function convertTxtToDocx(
  file: File,
  options: TxtToDocxOptions = {},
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

  const detectHeadings = options.detectHeadings ?? true;
  const preserveLineBreaks = options.preserveLineBreaks ?? true;

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 25 });
  const raw = await readBlobAsText(file);
  throwIfAborted(signal);

  const normalized = raw.replace(/\r\n?/g, '\n').trim();
  if (!normalized) {
    throw new ConverterError('EMPTY_FILE', 'Text file has no content');
  }

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 55 });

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

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 85 });

  const doc = new Document({
    sections: [{ children: paragraphs }],
  });
  const docxBuffer = await Packer.toArrayBuffer(doc);
  throwIfAborted(signal);

  const blob = new Blob([docxBuffer], { type: DOCX_MIME });
  const baseName = getBaseFileName(file.name);
  const words = normalized.split(/\s+/).length;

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
