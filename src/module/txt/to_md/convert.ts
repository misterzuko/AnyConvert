import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { readBlobAsText } from '../../shared/fileReaderUtils';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';

export interface TxtToMdOptions {
  /** Promote short ALL-CAPS or standalone title lines to Markdown headings (default true). */
  detectHeadings?: boolean;
  /** Normalize bullet characters (•, –, —, *) and numbered items into Markdown lists (default true). */
  detectLists?: boolean;
  /** Wrap bare http(s) URLs into Markdown autolinks (default true). */
  autoLinkUrls?: boolean;
}

export function isLikelyTxtFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.txt') ||
    file.type.toLowerCase() === 'text/plain'
  );
}

function isLikelyHeadingLine(line: string, isFirstBlock: boolean): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 80) return false;
  if (/[.!?]$/.test(trimmed)) return false;
  if (/^[-*•–—\d]/.test(trimmed)) return false;

  // All-caps heading (at least 3 letters)
  const letters = trimmed.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 3 && trimmed === trimmed.toUpperCase()) {
    return true;
  }

  // Standalone short first line as document title
  if (isFirstBlock && trimmed.length <= 60 && !trimmed.includes(':')) {
    return true;
  }

  return false;
}

function autoLink(line: string): string {
  return line.replace(
    /(^|[\s(])(https?:\/\/[^\s)<>]+)/g,
    '$1<$2>',
  );
}

/**
 * Convert plain text into structured Markdown.
 */
export function plainTextToMarkdown(
  rawText: string,
  options: TxtToMdOptions = {},
): string {
  const detectHeadings = options.detectHeadings ?? true;
  const detectLists = options.detectLists ?? true;
  const autoLinkUrls = options.autoLinkUrls ?? true;

  const normalized = rawText.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return '';

  const blocks = normalized.split(/\n{2,}/);
  const outputBlocks: string[] = [];

  blocks.forEach((block, blockIndex) => {
    const lines = block.split('\n').map((l) => l.replace(/\s+$/g, ''));

    // Single-line heading detection
    if (
      detectHeadings &&
      lines.length === 1 &&
      isLikelyHeadingLine(lines[0], blockIndex === 0)
    ) {
      const prefix = blockIndex === 0 ? '# ' : '## ';
      const headingText = lines[0].trim();
      outputBlocks.push(`${prefix}${headingText}`);
      return;
    }

    const formattedLines = lines.map((line) => {
      let current = line;
      if (detectLists) {
        // Convert common Unicode bullets or dashes into standard Markdown lists
        if (/^\s*[•●▪◦‣–—*]\s+/.test(current)) {
          current = current.replace(/^(\s*)[•●▪◦‣–—*]\s+/, '$1- ');
        } else if (/^\s*(\d+)[)]\s+/.test(current)) {
          current = current.replace(/^(\s*)(\d+)[)]\s+/, '$1$2. ');
        }
      }
      if (autoLinkUrls) {
        current = autoLink(current);
      }
      return current;
    });

    outputBlocks.push(formattedLines.join('\n'));
  });

  return outputBlocks.join('\n\n').trim();
}

export async function convertTxtToMd(
  file: File,
  options: TxtToMdOptions = {},
  onProgress?: ProgressCallback,
): Promise<ConversionResult> {
  if (!isLikelyTxtFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected TXT file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'Text file is empty');
  }

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 25 });
  const raw = await readBlobAsText(file);
  if (!raw.trim()) {
    throw new ConverterError('EMPTY_FILE', 'Text file has no content');
  }

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 70 });
  const markdown = plainTextToMarkdown(raw, options);

  const words = markdown.trim() ? markdown.trim().split(/\s+/).length : 0;
  const blocks = markdown.trim() ? markdown.split(/\n{2,}/).length : 0;

  const baseName = getBaseFileName(file.name);
  const fileName = `${baseName}.md`;
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName,
        mimeType: 'text/markdown;charset=utf-8',
        blob,
      },
    ],
    pageCount: 1,
    previewText: markdown,
    wordCount: words,
    blockCount: blocks,
  };
}
