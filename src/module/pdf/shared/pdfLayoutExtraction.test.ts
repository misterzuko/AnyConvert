import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFPageProxy } from 'pdfjs-dist/types/src/display/api';
import { describe, expect, it } from 'vitest';
import {
  extractRepeatingHeadersAndFooters,
  reconstructPageLayout,
  type PositionedItem,
} from './pdfLayoutReconstructor';
import {
  encodeRgbaToPng,
  extractPdfPageGraphics,
} from './pdfOperatorExtractor';
import {
  extractLinkAnnotations,
  findMatchingLinkUrl,
  mapStructTreeToMcids,
} from './pdfStructTreeMapper';

const OPS = pdfjsLib.OPS;

describe('pdfStructTreeMapper (Task 2.1)', () => {
  it('maps StructTreeNode headings, lists, and table spans to MCID semantic info', () => {
    const structTree = {
      role: 'Root',
      children: [
        { role: 'H1', children: [{ type: 'content', id: 'p0_mc1' }] },
        {
          role: 'L',
          children: [
            {
              role: 'LI',
              children: [
                { role: 'Lbl', children: [{ type: 'content', id: 'p0_mc2' }] },
                { role: 'LBody', children: [{ type: 'content', id: 'p0_mc3' }] },
              ],
            },
          ],
        },
        {
          role: 'Table',
          children: [
            {
              role: 'TR',
              children: [
                {
                  role: 'TH',
                  colSpan: 2,
                  children: [{ type: 'content', id: 'p0_mc4' }],
                },
              ],
            },
            {
              role: 'TR',
              children: [
                { role: 'TD', children: [{ type: 'content', id: 'p0_mc5' }] },
                { role: 'TD', children: [{ type: 'content', id: 'p0_mc6' }] },
              ],
            },
          ],
        },
      ],
    };

    const map = mapStructTreeToMcids(structTree);
    expect(map.get('p0_mc1')?.headingLevel).toBe(1);
    expect(map.get('p0_mc3')?.listInfo?.level).toBe(0);
    expect(map.get('p0_mc4')?.tableCell).toMatchObject({
      rowIndex: 0,
      colIndex: 0,
      isHeader: true,
      colSpan: 2,
    });
    expect(map.get('p0_mc6')?.tableCell).toMatchObject({
      rowIndex: 1,
      colIndex: 1,
      isHeader: false,
      colSpan: 1,
    });
  });

  it('extracts safe external link annotations and matches overlapping text boxes', () => {
    const links = extractLinkAnnotations([
      { subtype: 'Link', url: 'https://anyconvert.my.id', rect: [100, 680, 220, 700] },
      { subtype: 'Link', url: 'javascript:alert(1)', rect: [100, 650, 200, 670] },
      { subtype: 'Text', rect: [10, 10, 50, 50] },
    ]);

    expect(links).toHaveLength(1);
    expect(
      findMatchingLinkUrl({ x: 110, y: 685, width: 80, height: 12 }, links),
    ).toBe('https://anyconvert.my.id');
    expect(
      findMatchingLinkUrl({ x: 300, y: 685, width: 80, height: 12 }, links),
    ).toBeUndefined();
  });
});

describe('pdfOperatorExtractor (Task 2.2)', () => {
  it('tracks CTM stack, extracts vector lines, filled shading rects, text colors, and PNG images', async () => {
    // 2x2 RGB image (red/green/blue/white)
    const imgObj = {
      width: 2,
      height: 2,
      kind: 2, // RGB_24BPP
      data: new Uint8Array([
        255, 0, 0, 0, 255, 0,
        0, 0, 255, 255, 255, 255,
      ]),
    };

    const fakePage = {
      objs: {
        has: (id: string) => id === 'img_0',
        get: (id: string) => (id === 'img_0' ? imgObj : null),
      },
      getOperatorList: async () => ({
        fnArray: [
          OPS.save,
          OPS.transform,
          OPS.setFillRGBColor,
          OPS.rectangle,
          OPS.fill,
          OPS.setStrokeRGBColor,
          OPS.constructPath,
          OPS.restore,
          OPS.save,
          OPS.transform,
          OPS.paintImageXObject,
          OPS.restore,
          OPS.beginText,
          OPS.setFillRGBColor,
          OPS.setTextMatrix,
          OPS.showText,
        ],
        argsArray: [
          [],
          [1, 0, 0, 1, 50, 500],
          ['#dce6f5'],
          [0, 0, 200, 24],
          [],
          ['#334155'],
          [
            OPS.stroke,
            [new Float32Array([0, 0, 0, 1, 200, 0])],
            [0, 0, 200, 0],
          ],
          [],
          [],
          [120, 0, 0, 80, 60, 200],
          ['img_0'],
          [],
          [],
          ['#1e40af'],
          [[1, 0, 0, 1, 72, 700]],
          [[]],
        ],
      }),
    } as unknown as PDFPageProxy;

    const graphics = await extractPdfPageGraphics(fakePage, 595, 842);

    expect(graphics.filledRects).toHaveLength(1);
    expect(graphics.filledRects[0]).toMatchObject({
      xMin: 50,
      yMin: 500,
      xMax: 250,
      yMax: 524,
      color: 'DCE6F5',
    });

    expect(graphics.lines).toHaveLength(1);
    expect(graphics.lines[0]).toMatchObject({
      x1: 50,
      y1: 500,
      x2: 250,
      y2: 500,
      color: '334155',
    });

    expect(graphics.textColors).toContainEqual({
      x: 72,
      y: 700,
      color: '1E40AF',
    });

    expect(graphics.images).toHaveLength(1);
    expect(graphics.images[0].widthPx).toBe(2);
    expect(graphics.images[0].heightPx).toBe(2);
    expect(graphics.images[0].pngBytes.slice(0, 4)).toEqual(
      new Uint8Array([137, 80, 78, 71]),
    );
  });

  it('encodes raw RGBA pixels into valid PNG bytes via encodeRgbaToPng', () => {
    const png = encodeRgbaToPng(new Uint8Array([255, 0, 0, 255]), 1, 1);
    expect(Array.from(png.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });
});

describe('pdfLayoutReconstructor (Task 2.3)', () => {
  it('reconstructs bordered table with merged header, shading, and cell content while separating underline decorations', () => {
    const items: PositionedItem[] = [
      // Underlined title above table
      { str: 'Summary Report', x: 50, y: 740, width: 120, fontSize: 18, bold: true, italic: false },
      // Merged header row (cols 0..1)
      { str: 'Quarterly Metrics', x: 120, y: 690, width: 110, fontSize: 11, bold: true, italic: false },
      // Data row 1
      { str: 'Revenue', x: 60, y: 660, width: 55, fontSize: 11, bold: false, italic: false },
      { str: '$120k', x: 220, y: 660, width: 40, fontSize: 11, bold: false, italic: false },
    ];

    const graphics = {
      lines: [
        // Underline beneath Summary Report (no vertical edges touching)
        { x1: 50, y1: 737, x2: 170, y2: 737, color: '000000', lineWidth: 1 },
        // Table grid: x = 50, 200, 350; y = 710, 680, 650 (no internal divider at x=200 in top row)
        { x1: 50, y1: 710, x2: 350, y2: 710, color: '000000', lineWidth: 1 },
        { x1: 50, y1: 680, x2: 350, y2: 680, color: '000000', lineWidth: 1 },
        { x1: 50, y1: 650, x2: 350, y2: 650, color: '000000', lineWidth: 1 },
        { x1: 50, y1: 650, x2: 50, y2: 710, color: '000000', lineWidth: 1 },
        { x1: 200, y1: 650, x2: 200, y2: 680, color: '000000', lineWidth: 1 },
        { x1: 350, y1: 650, x2: 350, y2: 710, color: '000000', lineWidth: 1 },
      ],
      filledRects: [
        { xMin: 50, yMin: 680, xMax: 350, yMax: 710, color: 'E2E8F0' },
      ],
      textColors: [],
      images: [],
    };

    const page = reconstructPageLayout(1, 595, 842, items, graphics, [], 11);
    expect(page.blocks).toHaveLength(2);
    expect(page.blocks[0].type).toBe('heading');
    if (page.blocks[0].type === 'heading') {
      expect(page.blocks[0].spans[0].underline).toBe(true);
    }

    expect(page.blocks[1].type).toBe('table');
    if (page.blocks[1].type === 'table') {
      expect(page.blocks[1].rows).toHaveLength(2);
      expect(page.blocks[1].rows[0].cells).toHaveLength(1);
      expect(page.blocks[1].rows[0].cells[0].colSpan).toBe(2);
      expect(page.blocks[1].rows[0].cells[0].backgroundColor).toBe('E2E8F0');
      expect(page.blocks[1].rows[0].cells[0].blocks[0].text).toBe('Quarterly Metrics');
      expect(page.blocks[1].rows[1].cells).toHaveLength(2);
      expect(page.blocks[1].rows[1].cells[0].blocks[0].text).toBe('Revenue');
      expect(page.blocks[1].rows[1].cells[1].blocks[0].text).toBe('$120k');
    }
  });

  it('reconstructs borderless stream tables with >= 3 aligned columns', () => {
    const items: PositionedItem[] = [
      { str: 'Item', x: 50, y: 700, width: 30, fontSize: 11, bold: true, italic: false },
      { str: 'Qty', x: 220, y: 700, width: 25, fontSize: 11, bold: true, italic: false },
      { str: 'Price', x: 360, y: 700, width: 35, fontSize: 11, bold: true, italic: false },
      { str: 'Widget A', x: 50, y: 682, width: 60, fontSize: 11, bold: false, italic: false },
      { str: '4', x: 220, y: 682, width: 10, fontSize: 11, bold: false, italic: false },
      { str: '$40', x: 360, y: 682, width: 25, fontSize: 11, bold: false, italic: false },
    ];

    const page = reconstructPageLayout(
      1,
      595,
      842,
      items,
      { lines: [], filledRects: [], textColors: [], images: [] },
      [],
      11,
    );
    expect(page.blocks).toHaveLength(1);
    expect(page.blocks[0].type).toBe('table');
    if (page.blocks[0].type === 'table') {
      expect(page.blocks[0].borderless).toBe(true);
      expect(page.blocks[0].rows).toHaveLength(2);
      expect(page.blocks[0].rows[1].cells.map((c) => c.blocks[0].text)).toEqual([
        'Widget A',
        '4',
        '$40',
      ]);
    }
  });

  it('separates two-column prose layouts left-before-right without mixing across the gutter', () => {
    const items: PositionedItem[] = [
      // Left column (x: 50..250)
      { str: 'Left column first line of text.', x: 50, y: 700, width: 190, fontSize: 11, bold: false, italic: false },
      { str: 'Left column second line continues.', x: 50, y: 684, width: 195, fontSize: 11, bold: false, italic: false },
      { str: 'Left column third line finishes.', x: 50, y: 668, width: 185, fontSize: 11, bold: false, italic: false },
      // Right column (x: 320..520)
      { str: 'Right column begins separately here.', x: 320, y: 700, width: 195, fontSize: 11, bold: false, italic: false },
      { str: 'Right column second line follows.', x: 320, y: 684, width: 190, fontSize: 11, bold: false, italic: false },
      { str: 'Right column third line concludes.', x: 320, y: 668, width: 185, fontSize: 11, bold: false, italic: false },
    ];

    const page = reconstructPageLayout(
      1,
      595,
      842,
      items,
      { lines: [], filledRects: [], textColors: [], images: [] },
      [],
      11,
    );

    expect(page.blocks).toHaveLength(2);
    expect(page.blocks[0].text).toContain('Left column first line');
    expect(page.blocks[0].text).toContain('Left column third line');
    expect(page.blocks[0].text).not.toContain('Right column');
    expect(page.blocks[1].text).toContain('Right column begins');
  });

  it('extracts repeating headers and footers across multiple pages', () => {
    const mkPage = (pageNumber: number, bodyText: string) =>
      reconstructPageLayout(
        pageNumber,
        595,
        842,
        [
          { str: 'Annual Financial Report', x: 50, y: 800, width: 140, fontSize: 10, bold: false, italic: false },
          { str: bodyText, x: 50, y: 600, width: 200, fontSize: 12, bold: false, italic: false },
          { str: `Page ${pageNumber}`, x: 270, y: 40, width: 45, fontSize: 10, bold: false, italic: false },
        ],
        { lines: [], filledRects: [], textColors: [], images: [] },
        [],
        12,
      );

    const pages = [mkPage(1, 'First page body.'), mkPage(2, 'Second page body.')];
    const { headerBlocks, footerBlocks } = extractRepeatingHeadersAndFooters(pages);

    expect(headerBlocks).toHaveLength(1);
    expect(headerBlocks[0].text).toBe('Annual Financial Report');
    expect(footerBlocks).toHaveLength(1);
    expect(pages[0].blocks.map((b) => b.text)).toEqual(['First page body.']);
    expect(pages[1].blocks.map((b) => b.text)).toEqual(['Second page body.']);
  });

  it('merges multi-line headings with inline emphasis and preserves multilevel wrapped lists', () => {
    const items: PositionedItem[] = [
      { str: 'Comprehensive Guide to', x: 50, y: 740, width: 180, fontSize: 20, bold: true, italic: false },
      { str: 'Client-Side ', x: 50, y: 716, width: 95, fontSize: 20, bold: true, italic: false },
      { str: 'Conversion', x: 147, y: 716, width: 95, fontSize: 20, bold: true, italic: true },
      { str: '• Top level bullet starts here and', x: 50, y: 670, width: 220, fontSize: 11, bold: false, italic: false },
      { str: 'wraps cleanly onto the next line.', x: 64, y: 655, width: 200, fontSize: 11, bold: false, italic: false },
      { str: '1. Nested ordered sub-item', x: 72, y: 635, width: 160, fontSize: 11, bold: false, italic: false },
    ];

    const page = reconstructPageLayout(
      1,
      595,
      842,
      items,
      { lines: [], filledRects: [], textColors: [], images: [] },
      [],
      11,
    );

    expect(page.blocks).toHaveLength(3);
    expect(page.blocks[0].type).toBe('heading');
    if (page.blocks[0].type === 'heading') {
      expect(page.blocks[0].level).toBe(1);
      expect(page.blocks[0].text).toBe('Comprehensive Guide to Client-Side Conversion');
      expect(page.blocks[0].spans.some((s) => s.italic && s.text.includes('Conversion'))).toBe(true);
    }

    expect(page.blocks[1].type).toBe('list-item');
    if (page.blocks[1].type === 'list-item') {
      expect(page.blocks[1].ordered).toBe(false);
      expect(page.blocks[1].level).toBe(0);
      expect(page.blocks[1].text).toBe(
        'Top level bullet starts here and wraps cleanly onto the next line.',
      );
    }

    expect(page.blocks[2].type).toBe('list-item');
    if (page.blocks[2].type === 'list-item') {
      expect(page.blocks[2].ordered).toBe(true);
      expect(page.blocks[2].level).toBeGreaterThanOrEqual(1);
    }
  });
});
