import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  PageBreak,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
  type FileChild,
  type IBorderOptions,
} from 'docx';
import type {
  ExtractedBlock,
  ExtractedPdfDocument,
  ExtractedTableBorderEdge,
  TextAlignment,
  TextSpan,
} from '../shared/pdfTextExtractor';

export interface PdfToDocsOptions {
  /** Insert a Word page break between PDF pages (default true). */
  preservePageBreaks?: boolean;
}

const PT_TO_TWIP = 20;
const PT_TO_96PX = 96 / 72;

function toAlignment(
  align?: TextAlignment,
): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
  switch (align) {
    case 'center':
      return AlignmentType.CENTER;
    case 'right':
      return AlignmentType.RIGHT;
    case 'justify':
      return AlignmentType.JUSTIFIED;
    case 'left':
      return AlignmentType.LEFT;
    default:
      return undefined;
  }
}

function createTextRunFromSpan(
  span: TextSpan,
  forceBold?: boolean,
  isLink?: boolean,
): TextRun {
  const sizeHalfPt =
    span.fontSize && Number.isFinite(span.fontSize) && span.fontSize >= 5
      ? Math.round(span.fontSize * 2)
      : undefined;

  return new TextRun({
    text: span.text,
    bold: forceBold || span.bold || undefined,
    italics: span.italic || undefined,
    underline:
      span.underline || isLink ? { type: UnderlineType.SINGLE } : undefined,
    strike: span.strike || undefined,
    color: span.color ?? (isLink ? '2563EB' : undefined),
    size: sizeHalfPt,
    font: span.fontFamily,
  });
}

function spansToInlineChildren(
  spans: readonly TextSpan[],
  fallbackText?: string,
  forceBold?: boolean,
): Array<TextRun | ExternalHyperlink> {
  if (spans.length === 0) {
    return [new TextRun({ text: fallbackText ?? '', bold: forceBold || undefined })];
  }

  const children: Array<TextRun | ExternalHyperlink> = [];
  for (const span of spans) {
    if (span.linkUrl) {
      children.push(
        new ExternalHyperlink({
          link: span.linkUrl,
          children: [createTextRunFromSpan(span, forceBold, true)],
        }),
      );
    } else {
      children.push(createTextRunFromSpan(span, forceBold, false));
    }
  }
  return children;
}

function toBorderOption(
  edge: ExtractedTableBorderEdge | null | undefined,
  borderless: boolean,
): IBorderOptions {
  if (borderless || edge === null) {
    return { style: BorderStyle.NONE, size: 0, color: 'auto' };
  }
  if (!edge) {
    return { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  }
  const eighthPt = Math.max(2, Math.min(24, Math.round((edge.sizePt ?? 0.75) * 8)));
  return {
    style: BorderStyle.SINGLE,
    size: eighthPt,
    color: edge.color ?? '94A3B8',
  };
}

function buildTableBlock(
  block: Extract<ExtractedBlock, { type: 'table' }>,
  printableWidthTwips: number,
): Table {
  const borderless = Boolean(block.borderless);
  const maxCols = Math.max(
    1,
    ...block.rows.map((r) =>
      r.cells.reduce((sum, c) => sum + (c.colSpan ?? 1), 0),
    ),
  );

  const rawRatios =
    block.columnWidths && block.columnWidths.length === maxCols
      ? block.columnWidths
      : Array.from({ length: maxCols }, () => 1 / maxCols);
  const ratioSum = rawRatios.reduce((s, v) => s + v, 0) || 1;
  const colTwips = rawRatios.map((r) =>
    Math.max(360, Math.round((r / ratioSum) * printableWidthTwips)),
  );

  const tableRows = block.rows.map((row) => {
    const cells = row.cells.map((cell) => {
      const cellChildren: Array<Paragraph | Table> = [];
      for (const innerBlock of cell.blocks) {
        const converted = blockToDocxChild(
          innerBlock,
          printableWidthTwips,
          true,
        );
        if (converted instanceof Paragraph || converted instanceof Table) {
          cellChildren.push(converted);
        }
      }
      if (cellChildren.length === 0) {
        cellChildren.push(new Paragraph({ children: [new TextRun({ text: '' })] }));
      }

      const cellWidthTwips = cell.widthRatio
        ? Math.max(360, Math.round(cell.widthRatio * printableWidthTwips))
        : undefined;

      return new TableCell({
        children: cellChildren,
        columnSpan: cell.colSpan && cell.colSpan > 1 ? cell.colSpan : undefined,
        rowSpan: cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : undefined,
        width: cellWidthTwips
          ? { size: cellWidthTwips, type: WidthType.DXA }
          : undefined,
        shading: cell.backgroundColor
          ? {
              fill: cell.backgroundColor,
              type: ShadingType.CLEAR,
              color: 'auto',
            }
          : undefined,
        borders: cell.borders
          ? {
              top: toBorderOption(cell.borders.top, borderless),
              bottom: toBorderOption(cell.borders.bottom, borderless),
              left: toBorderOption(cell.borders.left, borderless),
              right: toBorderOption(cell.borders.right, borderless),
            }
          : borderless
            ? {
                top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
              }
            : undefined,
        margins: { top: 70, bottom: 70, left: 100, right: 100 },
      });
    });

    return new TableRow({
      children: cells,
      tableHeader: row.isHeader || undefined,
      cantSplit: true,
    });
  });

  const defaultBorder: IBorderOptions = borderless
    ? { style: BorderStyle.NONE, size: 0, color: 'auto' }
    : { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };

  return new Table({
    rows: tableRows,
    width: { size: printableWidthTwips, type: WidthType.DXA },
    columnWidths: colTwips,
    layout: TableLayoutType.FIXED,
    borders: {
      top: defaultBorder,
      bottom: defaultBorder,
      left: defaultBorder,
      right: defaultBorder,
      insideHorizontal: defaultBorder,
      insideVertical: defaultBorder,
    },
  });
}

function blockToDocxChild(
  block: ExtractedBlock,
  printableWidthTwips: number,
  insideCell = false,
): FileChild {
  if (block.type === 'table') {
    return buildTableBlock(block, printableWidthTwips);
  }

  if (block.type === 'image') {
    const maxPx = Math.max(48, Math.round((printableWidthTwips / PT_TO_TWIP) * PT_TO_96PX));
    let pxW = Math.max(16, Math.round(block.widthPt * PT_TO_96PX));
    let pxH = Math.max(16, Math.round(block.heightPt * PT_TO_96PX));
    if (pxW > maxPx) {
      const ratio = maxPx / pxW;
      pxW = maxPx;
      pxH = Math.max(16, Math.round(pxH * ratio));
    }

    return new Paragraph({
      alignment: toAlignment(block.alignment),
      spacing: { before: 80, after: 120 },
      children: [
        new ImageRun({
          type: 'png',
          data: block.pngBytes,
          transformation: { width: pxW, height: pxH },
        }),
      ],
    });
  }

  if (block.type === 'heading') {
    const heading =
      block.level === 1
        ? HeadingLevel.HEADING_1
        : block.level === 2
          ? HeadingLevel.HEADING_2
          : HeadingLevel.HEADING_3;

    return new Paragraph({
      heading,
      alignment: toAlignment(block.alignment),
      spacing: {
        before: block.spaceBeforePt
          ? Math.round(block.spaceBeforePt * PT_TO_TWIP)
          : 240,
        after: block.spaceAfterPt
          ? Math.round(block.spaceAfterPt * PT_TO_TWIP)
          : 120,
      },
      children: spansToInlineChildren(block.spans, block.text, true),
    });
  }

  if (block.type === 'list-item') {
    const level = Math.max(0, Math.min(4, block.level ?? 0));
    return new Paragraph({
      numbering: {
        reference: block.ordered ? 'ordered-list' : 'bullet-list',
        level,
      },
      spacing: {
        before: block.spaceBeforePt
          ? Math.round(block.spaceBeforePt * PT_TO_TWIP)
          : undefined,
        after: insideCell ? 60 : 100,
      },
      children: spansToInlineChildren(block.spans, block.text),
    });
  }

  const lineVal = block.lineSpacingMultiplier
    ? Math.round(block.lineSpacingMultiplier * 240)
    : 276;

  return new Paragraph({
    alignment: toAlignment(block.alignment),
    spacing: {
      before: block.spaceBeforePt
        ? Math.round(block.spaceBeforePt * PT_TO_TWIP)
        : undefined,
      after: block.spaceAfterPt
        ? Math.round(block.spaceAfterPt * PT_TO_TWIP)
        : insideCell
          ? 60
          : 160,
      line: lineVal,
    },
    indent:
      block.leftIndentPt || block.firstLineIndentPt
        ? {
            left: block.leftIndentPt
              ? Math.round(block.leftIndentPt * PT_TO_TWIP)
              : undefined,
            firstLine: block.firstLineIndentPt
              ? Math.round(block.firstLineIndentPt * PT_TO_TWIP)
              : undefined,
          }
        : undefined,
    children: spansToInlineChildren(block.spans, block.text),
  });
}

function buildNumberingConfig() {
  const levels = [0, 1, 2, 3, 4];
  const bulletChars = ['•', '◦', '▪', '•', '◦'];

  return {
    config: [
      {
        reference: 'bullet-list',
        levels: levels.map((lvl) => ({
          level: lvl,
          format: LevelFormat.BULLET,
          text: bulletChars[lvl] ?? '•',
          alignment: AlignmentType.LEFT,
          style: {
            paragraph: {
              indent: { left: (lvl + 1) * 360, hanging: 240 },
            },
          },
        })),
      },
      {
        reference: 'ordered-list',
        levels: levels.map((lvl) => ({
          level: lvl,
          format:
            lvl % 3 === 0
              ? LevelFormat.DECIMAL
              : lvl % 3 === 1
                ? LevelFormat.LOWER_LETTER
                : LevelFormat.LOWER_ROMAN,
          text: `%${lvl + 1}.`,
          alignment: AlignmentType.LEFT,
          style: {
            paragraph: {
              indent: { left: (lvl + 1) * 360, hanging: 240 },
            },
          },
        })),
      },
    ],
  };
}

/**
 * Convert an already-extracted structured PDF document into a .docx Document instance.
 */
export function buildDocxDocument(
  extracted: ExtractedPdfDocument,
  options: PdfToDocsOptions = {},
): Document {
  const preservePageBreaks = options.preservePageBreaks ?? true;
  const firstPage = extracted.pages[0];
  const pageWidthPt = firstPage?.widthPt ?? 595.28;
  const pageHeightPt = firstPage?.heightPt ?? 841.89;
  const marginsPt = firstPage?.marginsPt ?? {
    top: 54,
    right: 54,
    bottom: 54,
    left: 54,
  };
  const printableWidthPt = Math.max(
    180,
    pageWidthPt - marginsPt.left - marginsPt.right,
  );
  const printableWidthTwips = Math.round(printableWidthPt * PT_TO_TWIP);

  const children: FileChild[] = [];

  extracted.pages.forEach((page, pageIndex) => {
    if (pageIndex > 0 && preservePageBreaks) {
      children.push(
        new Paragraph({
          children: [new PageBreak()],
        }),
      );
    }

    for (const block of page.blocks) {
      children.push(blockToDocxChild(block, printableWidthTwips));
    }
  });

  if (children.length === 0) {
    children.push(new Paragraph({ children: [new TextRun({ text: '' })] }));
  }

  const headerParagraphs = (extracted.headerBlocks ?? [])
    .map((b) => blockToDocxChild(b, printableWidthTwips))
    .filter((c): c is Paragraph => c instanceof Paragraph);
  const footerParagraphs = (extracted.footerBlocks ?? [])
    .map((b) => blockToDocxChild(b, printableWidthTwips))
    .filter((c): c is Paragraph => c instanceof Paragraph);

  return new Document({
    numbering: buildNumberingConfig(),
    sections: [
      {
        properties: {
          page: {
            size: {
              width: Math.round(pageWidthPt * PT_TO_TWIP),
              height: Math.round(pageHeightPt * PT_TO_TWIP),
              orientation:
                pageWidthPt > pageHeightPt
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT,
            },
            margin: {
              top: Math.round(marginsPt.top * PT_TO_TWIP),
              right: Math.round(marginsPt.right * PT_TO_TWIP),
              bottom: Math.round(marginsPt.bottom * PT_TO_TWIP),
              left: Math.round(marginsPt.left * PT_TO_TWIP),
            },
          },
        },
        headers:
          headerParagraphs.length > 0
            ? { default: new Header({ children: headerParagraphs }) }
            : undefined,
        footers:
          footerParagraphs.length > 0
            ? { default: new Footer({ children: footerParagraphs }) }
            : undefined,
        children,
      },
    ],
  });
}
