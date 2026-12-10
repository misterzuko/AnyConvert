import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import type { ConversionResult, ProgressCallback } from '../../types';
import {
  parseDocxFile,
  type DocxBlock,
  type DocxRun,
} from '../shared/docxParser';

export interface DocxToMdOptions {
  /** Render DOCX page breaks as `---` horizontal rules (default true). */
  includePageDividers?: boolean;
}

function formatRunToMarkdown(run: DocxRun): string {
  let content = run.text;
  if (!content) return '';

  const leadingWs = /^\s*/.exec(content)?.[0] ?? '';
  const trailingWs = /\s*$/.exec(content)?.[0] ?? '';
  const core = content.trim();
  if (!core) return content;

  let formatted = core;
  if (run.code) {
    formatted = `\`${formatted.replace(/`/g, '\\`')}\``;
  } else {
    if (run.bold && run.italic) {
      formatted = `***${formatted}***`;
    } else if (run.bold) {
      formatted = `**${formatted}**`;
    } else if (run.italic) {
      formatted = `*${formatted}*`;
    }
    if (run.strike) {
      formatted = `~~${formatted}~~`;
    }
  }

  if (run.linkUrl) {
    formatted = `[${formatted}](${run.linkUrl})`;
  }

  return `${leadingWs}${formatted}${trailingWs}`;
}

function formatRuns(runs: DocxRun[]): string {
  return runs.map(formatRunToMarkdown).join('').trim();
}

function formatTable(
  block: Extract<DocxBlock, { type: 'table' }>,
): string {
  const structured = block.structuredRows;
  if (structured && structured.length > 0) {
    const colCount = Math.max(
      1,
      ...structured.map((r) =>
        r.cells.reduce((sum, c) => sum + (c.colSpan ?? 1), 0),
      ),
    );

    const normalizeStructuredRow = (
      row: (typeof structured)[number],
    ): string[] => {
      const cells: string[] = [];
      for (const cell of row.cells) {
        if (cell.vMergedContinuation) {
          cells.push('');
        } else {
          const formatted = cell.paragraphs
            .map((p) => formatRuns(p.runs))
            .filter((s) => s.trim().length > 0)
            .join(' ')
            .replace(/\|/g, '\\|')
            .replace(/\n/g, ' ')
            .trim();
          cells.push(formatted);
        }
        for (let k = 1; k < (cell.colSpan ?? 1); k++) {
          cells.push('');
        }
      }
      while (cells.length < colCount) cells.push('');
      return cells.slice(0, colCount);
    };

    const header = normalizeStructuredRow(structured[0]);
    const separator = Array.from({ length: colCount }, () => '---');
    const body = structured.slice(1).map(normalizeStructuredRow);
    return [
      `| ${header.join(' | ')} |`,
      `| ${separator.join(' | ')} |`,
      ...body.map((r) => `| ${r.join(' | ')} |`),
    ].join('\n');
  }

  const rows = block.rows;
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const normalizeRow = (row: string[]) =>
    Array.from({ length: colCount }, (_, idx) =>
      (row[idx] ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' '),
    );

  const header = normalizeRow(rows[0]);
  const separator = Array.from({ length: colCount }, () => '---');
  const body = rows.slice(1).map(normalizeRow);

  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${separator.join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ];
  return lines.join('\n');
}

export function docxBlocksToMarkdown(
  blocks: DocxBlock[],
  options: DocxToMdOptions = {},
): string {
  const includePageDividers = options.includePageDividers ?? true;
  const output: string[] = [];
  let orderedCounter = 0;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];

    if (block.type !== 'list-item' || !block.ordered) {
      orderedCounter = 0;
    }

    switch (block.type) {
      case 'heading': {
        const hashes = '#'.repeat(block.level);
        output.push(`${hashes} ${formatRuns(block.runs)}`);
        break;
      }
      case 'paragraph': {
        const text = formatRuns(block.runs);
        if (text) output.push(text);
        break;
      }
      case 'blockquote': {
        const text = formatRuns(block.runs);
        if (text) {
          output.push(
            text
              .split('\n')
              .map((line) => `> ${line}`)
              .join('\n'),
          );
        }
        break;
      }
      case 'list-item': {
        const indent = '  '.repeat(block.level);
        const text = formatRuns(block.runs);
        if (!text) break;
        const marker = block.ordered ? `${++orderedCounter}.` : '-';
        const prev = blocks[i - 1];
        const line = `${indent}${marker} ${text}`;
        if (prev && prev.type === 'list-item' && output.length > 0) {
          output[output.length - 1] = `${output[output.length - 1]}\n${line}`;
        } else {
          output.push(line);
        }
        break;
      }
      case 'table': {
        const mdTable = formatTable(block);
        if (mdTable) output.push(mdTable);
        break;
      }
      case 'page-break': {
        if (includePageDividers && output.length > 0) {
          output.push('---');
        }
        break;
      }
    }
  }

  return output.join('\n\n').trim();
}

export async function convertDocxToMd(
  file: File,
  options: DocxToMdOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  throwIfAborted(signal);
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 20 });
  const parsed = await parseDocxFile(file);
  throwIfAborted(signal);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 65 });
  const markdown = docxBlocksToMarkdown(parsed.blocks, options);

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
    wordCount: parsed.wordCount,
    blockCount: parsed.blocks.length,
  };
}
