import {
  Document,
  HeadingLevel,
  PageBreak,
  Paragraph,
  TextRun,
} from 'docx';
import type { ExtractedBlock, ExtractedPdfDocument, TextSpan } from '../shared/pdfTextExtractor';

export interface PdfToDocsOptions {
  /** Insert a Word page break between PDF pages (default true). */
  preservePageBreaks?: boolean;
}

function spansToTextRuns(spans: readonly TextSpan[]): TextRun[] {
  if (spans.length === 0) {
    return [new TextRun({ text: '' })];
  }
  return spans.map(
    (span) =>
      new TextRun({
        text: span.text,
        bold: span.bold || undefined,
        italics: span.italic || undefined,
      }),
  );
}

function blockToParagraph(block: ExtractedBlock): Paragraph {
  if (block.type === 'heading') {
    const heading =
      block.level === 1
        ? HeadingLevel.HEADING_1
        : block.level === 2
          ? HeadingLevel.HEADING_2
          : HeadingLevel.HEADING_3;

    return new Paragraph({
      heading,
      spacing: { before: 240, after: 120 },
      children: [new TextRun({ text: block.text, bold: true })],
    });
  }

  if (block.type === 'list-item') {
    if (block.ordered) {
      return new Paragraph({
        spacing: { after: 100 },
        indent: { left: 360 },
        children: [
          new TextRun({ text: `${block.marker} `, bold: true }),
          ...spansToTextRuns(block.spans),
        ],
      });
    }

    return new Paragraph({
      bullet: { level: 0 },
      spacing: { after: 100 },
      children: spansToTextRuns(block.spans),
    });
  }

  return new Paragraph({
    spacing: { after: 160, line: 276 },
    children: spansToTextRuns(block.spans),
  });
}

/**
 * Convert an already-extracted structured PDF document into a .docx Document instance.
 */
export function buildDocxDocument(
  extracted: ExtractedPdfDocument,
  options: PdfToDocsOptions = {},
): Document {
  const preservePageBreaks = options.preservePageBreaks ?? true;
  const children: Paragraph[] = [];

  extracted.pages.forEach((page, pageIndex) => {
    if (pageIndex > 0 && preservePageBreaks) {
      children.push(
        new Paragraph({
          children: [new PageBreak()],
        }),
      );
    }

    for (const block of page.blocks) {
      children.push(blockToParagraph(block));
    }
  });

  if (children.length === 0) {
    children.push(new Paragraph({ children: [new TextRun({ text: '' })] }));
  }

  return new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });
}
