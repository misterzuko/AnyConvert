import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { readBlobAsText } from '../../shared/fileReaderUtils';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';

export interface MdToTxtOptions {
  /** Append link URLs in parentheses after link text (default false). */
  keepLinks?: boolean;
}

export function isLikelyMarkdownFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.md') ||
    lower.endsWith('.markdown') ||
    file.type.toLowerCase() === 'text/markdown' ||
    file.type.toLowerCase() === 'text/x-markdown'
  );
}

/**
 * Convert Markdown syntax into clean, readable plain text.
 */
export function markdownToPlainText(
  markdown: string,
  options: MdToTxtOptions = {},
): string {
  const keepLinks = options.keepLinks ?? false;
  let text = markdown.replace(/\r\n?/g, '\n');

  // Remove YAML frontmatter if present at the top
  text = text.replace(/^---\n[\s\S]*?\n---\n*/m, '');

  // Preserve fenced code block interiors without fence markers
  text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (_match, code: string) => {
    return `${code.trimEnd()}\n`;
  });

  // Remove HTML comments and tags
  text = text.replace(/<!--[\s\S]*?-->/g, '');
  text = text.replace(/<\/?[a-zA-Z][^>]*>/g, '');

  // Convert images: ![alt](url) -> alt
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');

  // Convert links: [label](url) -> label or label (url)
  text = text.replace(
    /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    (_match, label: string, url: string) =>
      keepLinks ? `${label} (${url})` : label,
  );

  // Reference-style links [label][id] -> label
  text = text.replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1');
  // Remove reference link definitions [id]: url
  text = text.replace(/^\s*\[[^\]]+\]:\s+\S+.*$/gm, '');

  // Convert autolinks <https://...> -> https://...
  text = text.replace(/<(https?:\/\/[^>]+)>/g, '$1');

  // Convert horizontal rules to blank line
  text = text.replace(/^\s*(?:[-*_]\s*){3,}$/gm, '');

  // Remove Setext heading underlines
  text = text.replace(/^[=-]{3,}\s*$/gm, '');

  // Remove ATX heading hashes (#, ##, ...)
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+(.*?)[ \t]*#*$/gm, '$1');

  // Strip blockquote markers
  text = text.replace(/^\s*>\s?/gm, '');

  // Simplify markdown tables (drop separator rows, replace pipes with tabs/spaces)
  text = text.replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/gm, '');
  text = text.replace(/^\|(.+)\|$/gm, (_match, row: string) =>
    row
      .split('|')
      .map((cell) => cell.trim())
      .join(' | '),
  );

  // Normalize task list items and unordered bullet markers
  text = text.replace(/^(\s*)[-*+]\s+\[x\]\s+/gim, '$1[x] ');
  text = text.replace(/^(\s*)[-*+]\s+\[\s\]\s+/gm, '$1[ ] ');
  text = text.replace(/^(\s*)[-*+]\s+/gm, '$1• ');

  // Remove inline code backticks
  text = text.replace(/`([^`]+)`/g, '$1');

  // Remove bold, italic, strikethrough formatting
  text = text.replace(/(\*\*|__)(.*?)\1/g, '$2');
  text = text.replace(/(\*|_)(.*?)\1/g, '$2');
  text = text.replace(/~~(.*?)~~/g, '$1');

  // Unescape common markdown backslash escapes
  text = text.replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1');

  // Collapse excessive blank lines
  text = text.replace(/\n{3,}/g, '\n\n').trim();

  return text;
}

export async function convertMdToTxt(
  file: File,
  options: MdToTxtOptions = {},
  onProgress?: ProgressCallback,
): Promise<ConversionResult> {
  if (!isLikelyMarkdownFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected Markdown file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'Markdown file is empty');
  }

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 25 });
  const raw = await readBlobAsText(file);
  if (!raw.trim()) {
    throw new ConverterError('EMPTY_FILE', 'Markdown file has no content');
  }

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 70 });
  const plainText = markdownToPlainText(raw, options);

  const words = plainText.trim() ? plainText.trim().split(/\s+/).length : 0;
  const blocks = plainText.trim() ? plainText.split(/\n{2,}/).length : 0;

  const baseName = getBaseFileName(file.name);
  const fileName = `${baseName}.txt`;
  const blob = new Blob([plainText], { type: 'text/plain;charset=utf-8' });

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName,
        mimeType: 'text/plain;charset=utf-8',
        blob,
      },
    ],
    pageCount: 1,
    previewText: plainText,
    wordCount: words,
    blockCount: blocks,
  };
}
