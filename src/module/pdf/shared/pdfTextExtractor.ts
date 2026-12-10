import type {
  PDFDocumentProxy,
  PDFPageProxy,
  TextItem,
  TextMarkedContent,
} from 'pdfjs-dist/types/src/display/api';
import { createYieldController } from '../../shared/yieldToMain';
import type { ProgressCallback } from '../../types';
import {
  buildRichBlocksFromLines,
  buildVisualLinesFromItems,
  extractRepeatingHeadersAndFooters,
  reconstructPageLayout,
  type ExtractedBlock,
  type ExtractedTableBorderEdge,
  type ExtractedTableCell,
  type ExtractedTableRow,
  type ParagraphLayoutMeta,
  type PositionedItem,
  type TextAlignment,
  type TextSpan,
  type VisualLine,
} from './pdfLayoutReconstructor';
import { extractPdfPageGraphics } from './pdfOperatorExtractor';
import {
  extractLinkAnnotations,
  mapStructTreeToMcids,
  type McidSemanticInfo,
} from './pdfStructTreeMapper';

export type {
  ExtractedBlock,
  ExtractedTableBorderEdge,
  ExtractedTableCell,
  ExtractedTableRow,
  ParagraphLayoutMeta,
  TextAlignment,
  TextSpan,
};

export interface ExtractedPage {
  pageNumber: number;
  widthPt?: number;
  heightPt?: number;
  marginsPt?: { top: number; right: number; bottom: number; left: number };
  blocks: ExtractedBlock[];
  headerBlocks?: ExtractedBlock[];
  footerBlocks?: ExtractedBlock[];
}

export interface ExtractedPdfDocument {
  pages: ExtractedPage[];
  pageCount: number;
  wordCount: number;
  blockCount: number;
  hasText: boolean;
  headerBlocks?: ExtractedBlock[];
  footerBlocks?: ExtractedBlock[];
}

function isTextItem(item: unknown): item is TextItem {
  return (
    typeof item === 'object' &&
    item !== null &&
    'str' in item &&
    typeof (item as TextItem).str === 'string'
  );
}

function isMarkedContentItem(item: unknown): item is TextMarkedContent {
  return (
    typeof item === 'object' &&
    item !== null &&
    !('str' in item) &&
    'type' in item &&
    typeof (item as TextMarkedContent).type === 'string'
  );
}

function detectFontStyle(
  fontDescriptor: string,
  commonObjFont?: { name?: string; bold?: boolean; italic?: boolean } | null,
): { bold: boolean; italic: boolean; fontFamily?: string } {
  const combined = `${fontDescriptor} ${commonObjFont?.name ?? ''}`.toLowerCase();
  const bold =
    Boolean(commonObjFont?.bold) ||
    combined.includes('bold') ||
    combined.includes('black') ||
    combined.includes('heavy') ||
    combined.includes('semibold') ||
    combined.includes('demi') ||
    /[-_]bd\b/.test(combined);
  const italic =
    Boolean(commonObjFont?.italic) ||
    combined.includes('italic') ||
    combined.includes('oblique') ||
    /[-_]it\b/.test(combined);

  // Extract clean family hint after subset tag (e.g. ABCDEF+Calibri-Bold -> Calibri)
  let fontFamily: string | undefined;
  const rawName = commonObjFont?.name ?? '';
  const stripped = rawName.replace(/^[A-Z]{6}\+/, '').split(/[-_,]/)[0]?.trim();
  if (stripped && !/^g_d\d+_f\d+$/i.test(stripped)) {
    fontFamily = stripped;
  } else if (combined.includes('mono') || combined.includes('courier')) {
    fontFamily = 'Courier New';
  } else if (combined.includes('serif') && !combined.includes('sans')) {
    fontFamily = 'Times New Roman';
  }

  return { bold, italic, fontFamily };
}

function resolveCommonFontObject(
  page: PDFPageProxy,
  fontName: string,
): { name?: string; bold?: boolean; italic?: boolean } | null {
  try {
    if (page.commonObjs && page.commonObjs.has(fontName)) {
      const obj = page.commonObjs.get(fontName) as
        | { name?: string; bold?: boolean; italic?: boolean }
        | undefined;
      return obj ?? null;
    }
  } catch {
    // Ignore unresolved font object errors
  }
  return null;
}

function computeMedianFontSize(allPagesItems: readonly PositionedItem[][]): number {
  const sizes: number[] = [];
  for (const items of allPagesItems) {
    for (const item of items) {
      if (item.str.trim().length >= 3) {
        sizes.push(Math.round(item.fontSize * 10) / 10);
      }
    }
  }
  if (sizes.length === 0) return 12;
  sizes.sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length / 2)];
}

function countBlockWords(block: ExtractedBlock): number {
  if (block.type === 'image') return 0;
  if (block.type === 'table') {
    let words = 0;
    for (const row of block.rows) {
      for (const cell of row.cells) {
        for (const inner of cell.blocks) {
          words += countBlockWords(inner);
        }
      }
    }
    return words;
  }
  const trimmed = block.text.trim();
  return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
}

/**
 * Legacy helper kept compatible for callers converting pre-built visual lines.
 */
export function buildBlocksFromLines(
  lines: readonly VisualLine[],
  bodyFontSize: number,
): ExtractedBlock[] {
  return buildRichBlocksFromLines(lines, bodyFontSize).map((e) => e.block);
}

interface RawPageCollected {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  items: PositionedItem[];
  graphics: Awaited<ReturnType<typeof extractPdfPageGraphics>>;
  links: ReturnType<typeof extractLinkAnnotations>;
}

/**
 * Extract structured pages and semantic blocks (tables, multi-column text,
 * headings, lists, paragraphs, links, and images) from a loaded PDF document.
 */
export async function extractPdfDocument(
  pdfDoc: PDFDocumentProxy,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ExtractedPdfDocument> {
  const totalPages = pdfDoc.numPages;
  const collectedPages: RawPageCollected[] = [];
  const yieldIfNeeded = createYieldController(undefined, signal);

  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
    onProgress?.({
      phase: 'processing',
      current: pageNumber,
      total: totalPages,
      percent: Math.round(((pageNumber - 1) / totalPages) * 70) + 10,
    });

    const page = await pdfDoc.getPage(pageNumber);
    try {
      const view = Array.isArray(page.view) ? page.view : [0, 0, 595.28, 841.89];
      const widthPt = Math.abs(Number(view[2] ?? 595.28) - Number(view[0] ?? 0)) || 595.28;
      const heightPt = Math.abs(Number(view[3] ?? 841.89) - Number(view[1] ?? 0)) || 841.89;

      const [textContent, structTree, rawAnnotations, graphics] = await Promise.all([
        page.getTextContent({ includeMarkedContent: true }),
        typeof page.getStructTree === 'function'
          ? page.getStructTree().catch(() => null)
          : Promise.resolve(null),
        typeof page.getAnnotations === 'function'
          ? page.getAnnotations().catch(() => [])
          : Promise.resolve([]),
        extractPdfPageGraphics(page, widthPt, heightPt),
      ]);

      const mcidMap = mapStructTreeToMcids(structTree);
      const links = extractLinkAnnotations(rawAnnotations);
      const styles = textContent.styles ?? {};
      const positionedItems: PositionedItem[] = [];
      const mcidStack: Array<string | null> = [];

      const activeMcid = (): McidSemanticInfo | undefined => {
        for (let idx = mcidStack.length - 1; idx >= 0; idx--) {
          const id = mcidStack[idx];
          if (id) {
            const mapped = mcidMap.get(id);
            if (mapped) return mapped;
          }
        }
        return undefined;
      };

      for (const rawItem of textContent.items) {
        if (isMarkedContentItem(rawItem)) {
          if (
            rawItem.type === 'beginMarkedContentProps' ||
            rawItem.type === 'beginMarkedContent'
          ) {
            mcidStack.push(rawItem.id ?? null);
          } else if (rawItem.type === 'endMarkedContent') {
            mcidStack.pop();
          }
          continue;
        }

        if (!isTextItem(rawItem) || !rawItem.str) continue;

        const transform = rawItem.transform;
        const x = Number(transform?.[4] ?? 0);
        const y = Number(transform?.[5] ?? 0);
        const fontSize =
          Math.hypot(Number(transform?.[0] ?? 0), Number(transform?.[1] ?? 0)) ||
          Math.abs(Number(rawItem.height ?? 12)) ||
          12;

        const styleEntry = styles[rawItem.fontName];
        const fontDescriptor = `${rawItem.fontName ?? ''} ${styleEntry?.fontFamily ?? ''}`;
        const commonFont = resolveCommonFontObject(page, rawItem.fontName);
        const { bold, italic, fontFamily } = detectFontStyle(
          fontDescriptor,
          commonFont,
        );

        positionedItems.push({
          str: rawItem.str,
          x,
          y,
          width: Math.abs(Number(rawItem.width ?? 0)),
          fontSize,
          fontFamily,
          bold,
          italic,
          mcidInfo: activeMcid(),
        });
      }

      collectedPages.push({
        pageNumber,
        widthPt,
        heightPt,
        items: positionedItems,
        graphics,
        links,
      });
    } finally {
      page.cleanup();
    }

    onProgress?.({
      phase: 'processing',
      current: pageNumber,
      total: totalPages,
      percent: Math.round((pageNumber / totalPages) * 70) + 10,
    });

    await yieldIfNeeded();
  }

  const bodyFontSize = computeMedianFontSize(collectedPages.map((p) => p.items));
  const reconstructedPages = [];

  for (let i = 0; i < collectedPages.length; i++) {
    const rawPage = collectedPages[i];
    const reconstructed = reconstructPageLayout(
      rawPage.pageNumber,
      rawPage.widthPt,
      rawPage.heightPt,
      rawPage.items,
      rawPage.graphics,
      rawPage.links,
      bodyFontSize,
    );
    reconstructedPages.push(reconstructed);
    await yieldIfNeeded();
  }

  const { headerBlocks, footerBlocks } =
    extractRepeatingHeadersAndFooters(reconstructedPages);

  const pages: ExtractedPage[] = [];
  let wordCount = 0;
  let blockCount = 0;

  for (const page of reconstructedPages) {
    for (const block of page.blocks) {
      blockCount += 1;
      wordCount += countBlockWords(block);
    }
    pages.push({
      pageNumber: page.pageNumber,
      widthPt: page.widthPt,
      heightPt: page.heightPt,
      marginsPt: page.marginsPt,
      blocks: page.blocks,
    });
  }

  return {
    pages,
    pageCount: totalPages,
    wordCount,
    blockCount,
    hasText: wordCount > 0,
    headerBlocks: headerBlocks.length > 0 ? headerBlocks : undefined,
    footerBlocks: footerBlocks.length > 0 ? footerBlocks : undefined,
  };
}

export { buildVisualLinesFromItems };
