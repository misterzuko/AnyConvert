import { convertFilesToTextWithMerge } from '../../shared/batchUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted, yieldToMain } from '../../shared/yieldToMain';
import type { ConversionResult, ProgressCallback } from '../../types';
import { getBaseFileName } from '../shared/downloadUtils';
import { loadPdfDocument } from '../shared/pdfLoader';
import {
  extractPdfDocument,
  type ExtractedBlock,
  type ExtractedPdfDocument,
  type TextSpan,
} from '../shared/pdfTextExtractor';

export interface PdfToMdOptions {
  /** Insert horizontal rule & page comment between pages on multi-page PDFs (default true). */
  includePageDividers?: boolean;
}

export interface PdfToMdBatchOptions extends PdfToMdOptions {
  /** Merge all PDFs into a single Markdown file (default true). */
  merge?: boolean;
}

const MARKDOWN_MIME = 'text/markdown;charset=utf-8';

function formatSpanMarkdown(span: TextSpan): string {
  const raw = span.text;
  if (!raw.trim()) return raw;

  const leading = raw.match(/^\s*/)?.[0] ?? '';
  const trailing = raw.match(/\s*$/)?.[0] ?? '';
  const core = raw.trim();

  if (span.bold && span.italic) {
    return `${leading}***${core}***${trailing}`;
  }
  if (span.bold) {
    return `${leading}**${core}**${trailing}`;
  }
  if (span.italic) {
    return `${leading}*${core}*${trailing}`;
  }
  return raw;
}

function formatSpansInline(spans: readonly TextSpan[], fallback: string): string {
  if (spans.length === 0) return fallback;
  const formatted = spans.map(formatSpanMarkdown).join('').trim();
  return formatted || fallback;
}

function blockToMarkdown(block: ExtractedBlock): string {
  if (block.type === 'heading') {
    const hashes = '#'.repeat(block.level);
    return `${hashes} ${block.text}`;
  }

  if (block.type === 'list-item') {
    const content = formatSpansInline(block.spans, block.text);
    if (block.ordered) {
      const normalizedMarker = block.marker.endsWith(')')
        ? `${block.marker.slice(0, -1)}.`
        : block.marker;
      return `${normalizedMarker} ${content}`;
    }
    return `- ${content}`;
  }

  return formatSpansInline(block.spans, block.text);
}

/**
 * Format an extracted structured PDF document into clean Markdown text.
 */
export function buildMarkdownFromExtracted(
  extracted: ExtractedPdfDocument,
  options: PdfToMdOptions = {},
): string {
  const includePageDividers = options.includePageDividers ?? true;
  const pageSections: string[] = [];

  for (const page of extracted.pages) {
    if (page.blocks.length === 0) continue;

    const lines: string[] = [];
    for (let i = 0; i < page.blocks.length; i++) {
      const block = page.blocks[i];
      const prev = i > 0 ? page.blocks[i - 1] : null;
      const rendered = blockToMarkdown(block);

      if (i > 0) {
        // Keep consecutive list items tight, separate other blocks with blank line
        if (!(prev?.type === 'list-item' && block.type === 'list-item')) {
          lines.push('');
        }
      }
      lines.push(rendered);
    }

    const sectionBody = lines.join('\n');
    if (includePageDividers && extracted.pageCount > 1) {
      pageSections.push(`<!-- Page ${page.pageNumber} -->\n\n${sectionBody}`);
    } else {
      pageSections.push(sectionBody);
    }
  }

  const separator =
    includePageDividers && extracted.pageCount > 1 ? '\n\n---\n\n' : '\n\n';
  return pageSections.join(separator).trim();
}

export async function convertPdfToMd(
  file: File,
  options: PdfToMdOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 5 });
  const { pdfDoc, destroy } = await loadPdfDocument(file);

  try {
    throwIfAborted(signal);
    const extracted = await extractPdfDocument(pdfDoc, onProgress, signal);

    onProgress?.({
      phase: 'finalizing',
      current: extracted.pageCount,
      total: extracted.pageCount,
      percent: 95,
    });

    await yieldToMain();
    throwIfAborted(signal);
    const markdown = buildMarkdownFromExtracted(extracted, options);
    const blob = new Blob([markdown ? `${markdown}\n` : ''], {
      type: MARKDOWN_MIME,
    });
    const baseName = getBaseFileName(file.name);

    onProgress?.({
      phase: 'finalizing',
      current: extracted.pageCount,
      total: extracted.pageCount,
      percent: 100,
    });

    return {
      artifacts: [
        {
          fileName: `${baseName}.md`,
          mimeType: MARKDOWN_MIME,
          blob,
        },
      ],
      pageCount: extracted.pageCount,
      previewText: markdown,
      wordCount: extracted.wordCount,
      blockCount: extracted.blockCount,
      hasText: extracted.hasText,
    };
  } finally {
    await destroy();
  }
}

export async function convertPdfsToMd(
  files: readonly File[],
  options: PdfToMdBatchOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const merge = options.merge ?? true;
  const separator =
    options.includePageDividers === false ? '\n\n' : '\n\n---\n\n';
  return convertFilesToTextWithMerge(
    files,
    'md',
    MARKDOWN_MIME,
    merge,
    separator,
    (file, prog, sig) => convertPdfToMd(file, options, prog, sig),
    onProgress,
    signal,
  );
}
