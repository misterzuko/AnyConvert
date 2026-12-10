import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from 'docx';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { I18nProvider } from '../../i18n/useI18n';
import { ensurePdfWorkerConfigured } from '../pdf/shared/pdfLoader';
import { readBlobAsArrayBuffer } from '../shared/fileReaderUtils';
import { parseDocxBuffer } from './shared/docxParser';
import { convertDocxToMd } from './to_md/convert';
import { DocxToMdView } from './to_md/DocxToMdView';
import { convertDocxToPdf, renderDocxBlocksToPdfBytes } from './to_pdf/convert';
import {
  annotateDocxTableHeaders,
  materializeListMarkers,
  paginateSectionElement,
} from './to_pdf/domPaginator';
import {
  renderPaginatedDomPagesToVectorPdf,
  synchronizeVectorDomFonts,
} from './to_pdf/domToVectorPdf';
import { PdfFontResolver } from './to_pdf/docxFontRegistry';
import { DocxToPdfView } from './to_pdf/DocxToPdfView';
import { paginateSectionCanvas } from './to_pdf/visualRenderer';

async function buildSampleDocxFile(name = 'sample.docx'): Promise<File> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            text: 'Project Overview',
            heading: HeadingLevel.HEADING_1,
          }),
          new Paragraph({
            children: [
              new TextRun('Hello '),
              new TextRun({ text: 'AnyConvert', bold: true }),
              new TextRun(' '),
              new TextRun({ text: 'world', italics: true }),
              new TextRun('.'),
            ],
          }),
          new Paragraph({
            text: 'First bullet item',
            bullet: { level: 0 },
          }),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Name')] }),
                  new TableCell({ children: [new Paragraph('Format')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Report')] }),
                  new TableCell({ children: [new Paragraph('PDF')] }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  const bytes = new Uint8Array(buffer);
  return new File([bytes], name, {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

describe('DOCX converters (DOCX to MD & DOCX to PDF)', () => {
  it('converts a real DOCX archive to Markdown preserving headings, styles, lists, and tables', async () => {
    const file = await buildSampleDocxFile('quarterly.docx');
    const result = await convertDocxToMd(file);

    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0].fileName).toBe('quarterly.md');
    expect(result.artifacts[0].mimeType).toContain('text/markdown');
    expect(result.previewText).toContain('# Project Overview');
    expect(result.previewText).toContain('**AnyConvert**');
    expect(result.previewText).toContain('*world*');
    expect(result.previewText).toContain('- First bullet item');
    expect(result.previewText).toContain('| Name | Format |');
    expect(result.previewText).toContain('| Report | PDF |');
  });

  it('converts a real DOCX archive to a valid multi-element PDF via pdf-lib', async () => {
    const file = await buildSampleDocxFile('proposal.docx');
    const result = await convertDocxToPdf(file, { pageSize: 'a4' });

    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0].fileName).toBe('proposal.pdf');
    expect(result.artifacts[0].mimeType).toBe('application/pdf');
    expect(result.pageCount).toBeGreaterThanOrEqual(1);

    const pdfBytes = new Uint8Array(
      await readBlobAsArrayBuffer(result.artifacts[0].blob),
    );
    const header = new TextDecoder().decode(pdfBytes.subarray(0, 5));
    expect(header).toBe('%PDF-');

    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBe(result.pageCount);
  });

  it('rejects invalid file extensions with INVALID_FILE_TYPE', async () => {
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await expect(convertDocxToMd(badFile)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });
    await expect(convertDocxToPdf(badFile)).rejects.toMatchObject({
      code: 'INVALID_FILE_TYPE',
    });
  });

  it('renders DocxToMdView and converts an uploaded DOCX file', async () => {
    const file = await buildSampleDocxFile('ui-test.docx');
    render(
      <I18nProvider>
        <DocxToMdView />
      </I18nProvider>,
    );

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.getByTestId('selected-file-card')).toBeTruthy();

    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByTestId('text-preview').textContent).toContain(
      '# Project Overview',
    );
  });

  it('renders DocxToPdfView with Render Quality and Match DOCX/A4/Letter options and converts an uploaded DOCX file', async () => {
    const file = await buildSampleDocxFile('ui-pdf.docx');
    render(
      <I18nProvider>
        <DocxToPdfView />
      </I18nProvider>,
    );

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    const matchDocxBtn = screen.getByRole('button', { name: 'Match DOCX' });
    expect(matchDocxBtn.getAttribute('aria-pressed')).toBe('true');

    const losslessBtn = screen.getByRole('button', { name: 'Ultra (Lossless)' });
    fireEvent.click(losslessBtn);
    expect(losslessBtn.getAttribute('aria-pressed')).toBe('true');

    const letterBtn = screen.getByRole('button', { name: 'Letter' });
    fireEvent.click(letterBtn);
    expect(letterBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('ui-pdf.pdf')).toBeTruthy();
  });

  it('paginates tall overflowing DOCX section canvases into multiple page canvases cleanly', () => {
    const singleCanvas = document.createElement('canvas');
    singleCanvas.width = 1600;
    singleCanvas.height = 2200;
    expect(paginateSectionCanvas(singleCanvas, 1100, 64, 64, 2)).toHaveLength(1);

    const tallCanvas = document.createElement('canvas');
    tallCanvas.width = 1600;
    tallCanvas.height = 5000;
    const slices = paginateSectionCanvas(tallCanvas, 1100, 64, 64, 2);
    expect(slices.length).toBeGreaterThanOrEqual(2);
    for (const slice of slices) {
      expect(slice.width).toBe(1600);
      expect(slice.height).toBe(2200);
    }
  });

  it('resolves word/styles.xml inheritance and structured merged table cells in parseDocxBuffer and DOCX to MD (Task 3.1)', async () => {
    const zip = new JSZip();
    zip.file(
      'word/styles.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:style w:type="paragraph" w:styleId="BaseHeading">
          <w:name w:val="heading 2"/>
          <w:pPr><w:outlineLvl w:val="1"/><w:jc w:val="center"/></w:pPr>
          <w:rPr><w:b/></w:rPr>
        </w:style>
        <w:style w:type="paragraph" w:styleId="CustomSectionTitle">
          <w:name w:val="Custom Section"/>
          <w:basedOn w:val="BaseHeading"/>
        </w:style>
      </w:styles>`,
    );
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p>
            <w:pPr><w:pStyle w:val="CustomSectionTitle"/></w:pPr>
            <w:r><w:t>Inherited Heading</w:t></w:r>
          </w:p>
          <w:tbl>
            <w:tblGrid><w:gridCol w:w="2880"/><w:gridCol w:w="5760"/></w:tblGrid>
            <w:tr>
              <w:trPr><w:tblHeader/></w:trPr>
              <w:tc>
                <w:tcPr><w:gridSpan w:val="2"/><w:shd w:fill="E2E8F0"/></w:tcPr>
                <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Merged Header</w:t></w:r></w:p>
              </w:tc>
            </w:tr>
            <w:tr>
              <w:tc>
                <w:tcPr><w:vMerge w:val="restart"/></w:tcPr>
                <w:p><w:r><w:t>Group</w:t></w:r></w:p>
              </w:tc>
              <w:tc><w:p><w:r><w:t>Row 1</w:t></w:r></w:p></w:tc>
            </w:tr>
            <w:tr>
              <w:tc>
                <w:tcPr><w:vMerge/></w:tcPr>
                <w:p><w:r><w:t/></w:r></w:p>
              </w:tc>
              <w:tc><w:p><w:r><w:t>Row 2</w:t></w:r></w:p></w:tc>
            </w:tr>
          </w:tbl>
        </w:body>
      </w:document>`,
    );

    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    const parsed = await parseDocxBuffer(buf);

    expect(parsed.blocks[0]).toMatchObject({
      type: 'heading',
      level: 2,
      alignment: 'center',
    });
    expect(parsed.blocks[1].type).toBe('table');
    if (parsed.blocks[1].type === 'table') {
      expect(parsed.blocks[1].colWidthsPt).toEqual([144, 288]);
      expect(parsed.blocks[1].structuredRows?.[0].isHeader).toBe(true);
      expect(parsed.blocks[1].structuredRows?.[0].cells[0].colSpan).toBe(2);
      expect(parsed.blocks[1].structuredRows?.[0].cells[0].backgroundColor).toBe('E2E8F0');
      expect(parsed.blocks[1].structuredRows?.[1].cells[0].rowSpan).toBe(2);
      expect(parsed.blocks[1].structuredRows?.[2].cells[0].vMergedContinuation).toBe(true);
    }

    const mdRes = await convertDocxToMd(
      new File([buf], 'styled.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
    );
    expect(mdRes.previewText).toContain('## **Inherited Heading**');
    expect(mdRes.previewText).toContain('| **Merged Header** |  |');
    expect(mdRes.previewText).toContain('| Group | Row 1 |');
  });

  it('renders Unicode text via @pdf-lib/fontkit, mixed inline runs, and multi-page repeating-header tables in CPU fallback (Task 3.2)', async () => {
    const carlitoReg = new Uint8Array(
      readFileSync(resolve(process.cwd(), 'public/fonts/Carlito-Regular.ttf')),
    );
    const carlitoBold = new Uint8Array(
      readFileSync(resolve(process.cwd(), 'public/fonts/Carlito-Bold.ttf')),
    );

    const manyRows = Array.from({ length: 48 }, (_, idx) => ({
      isHeader: idx === 0,
      cells: [
        {
          isHeader: idx === 0,
          paragraphs: [
            {
              runs: [
                {
                  text: idx === 0 ? 'Item Header' : `Row ${idx} — €100 ✓`,
                  bold: idx === 0,
                },
              ],
            },
          ],
        },
        {
          isHeader: idx === 0,
          paragraphs: [
            {
              runs: [
                {
                  text: idx === 0 ? 'Notes' : `Details for ğüşöçı entry #${idx}`,
                  bold: idx === 0,
                },
              ],
            },
          ],
        },
      ],
    }));

    const { pdfBytes, pageCount } = await renderDocxBlocksToPdfBytes(
      [
        {
          type: 'paragraph',
          runs: [
            { text: 'Unicode price: €49.99 ' },
            { text: 'Confirmed αβ ≤ Д', bold: true },
            { text: ' (ğüşöçı)', italic: true },
          ],
        },
        {
          type: 'table',
          rows: manyRows.map((r) =>
            r.cells.map((c) => c.paragraphs[0].runs.map((x) => x.text).join('')),
          ),
          structuredRows: manyRows,
          colWidthsPt: [160, 320],
        },
      ],
      {
        pageSize: 'a4',
        preloadedFonts: {
          'carlito-regular.ttf': carlitoReg,
          'carlito-bold.ttf': carlitoBold,
        },
      },
    );

    expect(pageCount).toBeGreaterThanOrEqual(2);

    ensurePdfWorkerConfigured();
    // Extract text back via pdfjs-dist to verify real Unicode glyphs (no WinAnsi '?' corruption)
    const loadingTask = pdfjsLib.getDocument({ data: pdfBytes });
    const pdfDoc = await loadingTask.promise;
    const p1Text = (await (await pdfDoc.getPage(1)).getTextContent()).items
      .map((i) => ('str' in i ? i.str : ''))
      .join(' ');
    const p2Text = (await (await pdfDoc.getPage(2)).getTextContent()).items
      .map((i) => ('str' in i ? i.str : ''))
      .join(' ');

    expect(p1Text).toContain('€49.99');
    expect(p1Text).toContain('αβ ≤ Д');
    expect(p1Text).toContain('ğüşöçı');
    expect(p2Text).toContain('Item Header');
    await loadingTask.destroy();
  });

  it('paginates overflowing DOM tables cleanly at <tr> boundaries, repeats tblHeader, keeps vMerge groups atomic, and clones headers/footers (Task 4.1)', () => {
    const section = document.createElement('section');
    section.className = 'docx';
    Object.defineProperty(section, 'offsetWidth', { value: 794, configurable: true });
    Object.defineProperty(section, 'offsetHeight', { value: 640, configurable: true });
    Object.defineProperty(section, 'scrollHeight', { value: 640, configurable: true });

    const header = document.createElement('header');
    header.textContent = 'Running Doc Header';
    Object.defineProperty(header, 'offsetHeight', { value: 30, configurable: true });

    const footer = document.createElement('footer');
    footer.textContent = 'Running Doc Footer';
    Object.defineProperty(footer, 'offsetHeight', { value: 30, configurable: true });

    const article = document.createElement('article');
    const table = document.createElement('table');
    const tbody = document.createElement('tbody');

    const rowLabels = ['Header Row', 'Row 1', 'Merged A', 'Merged B', 'Row 4'];
    rowLabels.forEach((label, idx) => {
      const tr = document.createElement('tr');
      Object.defineProperty(tr, 'offsetHeight', { value: 90, configurable: true });
      const td = document.createElement('td');
      td.textContent = label;
      if (idx === 2) {
        td.rowSpan = 2;
      }
      tr.appendChild(td);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    Object.defineProperty(table, 'offsetHeight', { value: 450, configurable: true });

    article.appendChild(table);
    section.appendChild(header);
    section.appendChild(article);
    section.appendChild(footer);

    // Annotate row 0 as w:tblHeader via AST metadata
    annotateDocxTableHeaders(section, {
      documentPart: {
        body: {
          children: [
            {
              type: 'table',
              children: [
                { type: 'row', isHeader: true },
                { type: 'row', isHeader: false },
                { type: 'row', isHeader: false },
                { type: 'row', isHeader: false },
                { type: 'row', isHeader: false },
              ],
            },
          ],
        },
      },
    });

    // Materialize numbered list marker check
    const listPara = document.createElement('p');
    listPara.className = 'docx-num-7-0';
    listPara.textContent = 'List entry';
    Object.defineProperty(listPara, 'offsetHeight', { value: 24, configurable: true });
    article.insertBefore(listPara, table);
    materializeListMarkers(section, {
      numberingPart: {
        domNumberings: [
          { id: '7', level: 0, start: 1, format: 'decimal', levelText: '%1.' },
        ],
      },
    });
    expect(listPara.textContent).toContain('1.');

    const pages = paginateSectionElement(section, {
      nominalHeightPx: 360,
      padTopPx: 40,
      padBottomPx: 40,
    });
    // maxBodyHeight = 360 - 40 - 40 - 30 - 30 = 220px -> splits cleanly across pages
    expect(pages.length).toBeGreaterThanOrEqual(2);
    for (const p of pages) {
      expect(p.querySelector('header')?.textContent).toBe('Running Doc Header');
      expect(p.querySelector('footer')?.textContent).toBe('Running Doc Footer');
    }

    const p2Rows = Array.from(pages[1].querySelectorAll('table tr')).map(
      (r) => r.textContent?.trim(),
    );
    // Repeated header row at start of continuation page + atomic Merged A/B together
    expect(p2Rows[0]).toBe('Header Row');
    expect(p2Rows).toContain('Merged A');
    expect(p2Rows).toContain('Merged B');
  });

  it('renders paginated DOM into selectable Vector PDF with borders, background fill, and link annotation (Task 4.2)', async () => {
    const carlitoReg = new Uint8Array(
      readFileSync(resolve(process.cwd(), 'public/fonts/Carlito-Regular.ttf')),
    );

    const host = document.createElement('div');
    const pageSec = document.createElement('section');
    pageSec.className = 'docx';
    pageSec.style.width = '794px';
    pageSec.style.height = '1123px';
    pageSec.style.backgroundColor = 'rgb(255, 255, 255)';

    const table = document.createElement('table');
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.style.backgroundColor = 'rgb(226, 232, 240)';
    td.style.borderTop = '1px solid rgb(51, 65, 85)';
    td.style.borderBottom = '1px solid rgb(51, 65, 85)';

    const link = document.createElement('a');
    link.href = 'https://anyconvert.my.id';
    link.style.fontFamily = 'Calibri, sans-serif';
    link.style.fontSize = '16px';
    link.style.color = 'rgb(37, 99, 235)';
    link.textContent = 'Vector Selectable Link';
    td.appendChild(link);
    tr.appendChild(td);
    table.appendChild(tr);
    pageSec.appendChild(table);
    host.appendChild(pageSec);
    document.body.appendChild(host);

    const secRect = new DOMRect(0, 0, 794, 1123);
    const tdRect = new DOMRect(60, 80, 300, 32);
    const linkRect = new DOMRect(68, 86, 180, 18);

    vi.spyOn(pageSec, 'getBoundingClientRect').mockReturnValue(secRect);
    vi.spyOn(table, 'getBoundingClientRect').mockReturnValue(tdRect);
    vi.spyOn(tr, 'getBoundingClientRect').mockReturnValue(tdRect);
    vi.spyOn(td, 'getBoundingClientRect').mockReturnValue(tdRect);
    vi.spyOn(link, 'getBoundingClientRect').mockReturnValue(linkRect);
    const hadGetClientRects = 'getClientRects' in Range.prototype;
    const origGetClientRects = Range.prototype.getClientRects;
    Range.prototype.getClientRects = vi.fn(
      () => [linkRect] as unknown as DOMRectList,
    );

    try {
      const pdfBytes = await renderPaginatedDomPagesToVectorPdf(
        [pageSec],
        {
          pageSize: 'auto',
          embeddedFonts: { 'carlito-regular.ttf': carlitoReg },
        },
      );

      ensurePdfWorkerConfigured();
      const task = pdfjsLib.getDocument({ data: pdfBytes });
      const pdfDoc = await task.promise;
      const page = await pdfDoc.getPage(1);
      const textContent = await page.getTextContent();
      const extractedText = textContent.items
        .map((i) => ('str' in i ? i.str : ''))
        .join(' ');
      const annots = await page.getAnnotations();

      expect(extractedText).toContain('Vector Selectable Link');
      expect(
        annots.some(
          (a) => a.subtype === 'Link' && String(a.url).includes('anyconvert.my.id'),
        ),
      ).toBe(true);

      await task.destroy();
    } finally {
      if (hadGetClientRects) {
        Range.prototype.getClientRects = origGetClientRects;
      } else {
        delete (Range.prototype as unknown as { getClientRects?: unknown })
          .getClientRects;
      }
      host.remove();
    }
  });

  it('displays Text Base output mode by default and switches to Image Base & Indonesian labels (Task 4.3)', async () => {
    const file = await buildSampleDocxFile('ui-mode.docx');
    const { unmount } = render(
      <I18nProvider initialLocale="en">
        <DocxToPdfView />
      </I18nProvider>,
    );

    const enInput = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(enInput, { target: { files: [file] } });

    const vectorBtn = screen.getByRole('button', { name: 'Text Base' });
    const visualBtn = screen.getByRole('button', { name: 'Image Base' });
    expect(vectorBtn.getAttribute('aria-pressed')).toBe('true');
    expect(visualBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(visualBtn);
    expect(visualBtn.getAttribute('aria-pressed')).toBe('true');
    expect(vectorBtn.getAttribute('aria-pressed')).toBe('false');
    unmount();

    render(
      <I18nProvider initialLocale="id">
        <DocxToPdfView />
      </I18nProvider>,
    );
    const idInput = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(idInput, { target: { files: [file] } });

    expect(screen.getByText('Mode output')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Text Base' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Image Base' })).toBeTruthy();
  });

  it('locks unembedded Office fonts, keeps subpixel-jittered lines whole, supports justify and rotated table text', async () => {
    const carlitoReg = new Uint8Array(
      readFileSync(resolve(process.cwd(), 'public/fonts/Carlito-Regular.ttf')),
    );
    const libSansReg = new Uint8Array(
      readFileSync(resolve(process.cwd(), 'public/fonts/LiberationSans-Regular.ttf')),
    );

    // 1. Standard alias family ignores corrupted DOCX-embedded buffer and uses verified local TTF
    const testDoc = await PDFDocument.create();
    const resolver = new PdfFontResolver(testDoc, {
      'calibri::regular': new Uint8Array([1, 2, 3, 4]),
      'carlito-regular.ttf': carlitoReg,
    });
    const resolvedCalibri = await resolver.resolveFont('Calibri', false, false);
    expect(resolvedCalibri.isCustomUnicode).toBe(true);

    // 2. synchronizeVectorDomFonts normalizes unknown/custom font stacks while preserving CJK/Arabic
    const bodyHost = document.createElement('div');
    const customSpan = document.createElement('span');
    customSpan.style.fontFamily = '"UnknownCorpFont", Georgia, serif';
    customSpan.textContent = 'Corporate Heading';
    const exoticSpan = document.createElement('span');
    exoticSpan.style.fontFamily = 'Meiryo, sans-serif';
    exoticSpan.textContent = '日本語テスト';
    const unknownSans = document.createElement('span');
    unknownSans.style.fontFamily = '"Bierstadt"';
    unknownSans.textContent = 'Body text';
    bodyHost.append(customSpan, exoticSpan, unknownSans);
    document.body.appendChild(bodyHost);
    synchronizeVectorDomFonts(bodyHost, {});
    expect(customSpan.style.fontFamily).toContain('Georgia');
    expect(exoticSpan.style.fontFamily).toContain('Meiryo');
    expect(unknownSans.style.fontFamily).toContain('Liberation Sans');
    bodyHost.remove();

    // 3. Subpixel Y jitter (100.4 vs 100.7 across /3 rounding boundary), justified text, & vertical rotated cell
    const pageSec = document.createElement('section');
    pageSec.className = 'docx';
    const pJustify = document.createElement('p');
    pJustify.style.fontFamily = 'Liberation Sans';
    pJustify.style.fontSize = '16px';
    pJustify.style.textAlign = 'justify';
    pJustify.textContent = 'Single line with subpixel jitter';
    const vertDiv = document.createElement('div');
    vertDiv.style.fontFamily = 'Liberation Sans';
    vertDiv.style.fontSize = '14px';
    vertDiv.style.writingMode = 'vertical-rl';
    vertDiv.textContent = 'Vertical';
    pageSec.append(pJustify, vertDiv);
    document.body.appendChild(pageSec);

    const secRect = new DOMRect(0, 0, 794, 1123);
    const jitterRect1 = new DOMRect(60, 100.4, 140, 18);
    const jitterRect2 = new DOMRect(202, 100.7, 160, 18);
    const vertRect = new DOMRect(40, 200, 18, 90);
    vi.spyOn(pageSec, 'getBoundingClientRect').mockReturnValue(secRect);
    vi.spyOn(pJustify, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(60, 100.4, 302, 18.3),
    );
    vi.spyOn(vertDiv, 'getBoundingClientRect').mockReturnValue(vertRect);

    const hadGetClientRects = 'getClientRects' in Range.prototype;
    const origGetClientRects = Range.prototype.getClientRects;
    Range.prototype.getClientRects = vi.fn(function (this: Range) {
      if (this.startContainer === vertDiv.firstChild) {
        return [vertRect] as unknown as DOMRectList;
      }
      return [jitterRect1, jitterRect2] as unknown as DOMRectList;
    });

    try {
      const pdfBytes = await renderPaginatedDomPagesToVectorPdf([pageSec], {
        pageSize: 'auto',
        embeddedFonts: { 'liberationsans-regular.ttf': libSansReg },
      });
      ensurePdfWorkerConfigured();
      const task = pdfjsLib.getDocument({ data: pdfBytes });
      const pdfDoc = await task.promise;
      const pg = await pdfDoc.getPage(1);
      const tc = await pg.getTextContent();
      const txt = tc.items.map((i) => ('str' in i ? i.str : '')).join(' ');
      expect(txt).toContain('Single');
      expect(txt).toContain('jitter');
      expect(txt).toContain('Vertical');
      // Must NOT fragment into isolated single-letter items on the subpixel boundary
      const singleCharItems = tc.items.filter(
        (i) => 'str' in i && i.str.trim().length === 1,
      );
      expect(singleCharItems.length).toBe(0);
      await task.destroy();
    } finally {
      if (hadGetClientRects) {
        Range.prototype.getClientRects = origGetClientRects;
      } else {
        delete (Range.prototype as unknown as { getClientRects?: unknown })
          .getClientRects;
      }
      pageSec.remove();
    }
  });

  it('embeds Carlito without TTFSubset glyf corruption or OpenType ti/ft/tti ligature ToUnicode garbage', async () => {
    const carlitoReg = new Uint8Array(
      readFileSync(resolve(process.cwd(), 'public/fonts/Carlito-Regular.ttf')),
    );
    const pdfDoc = await PDFDocument.create();
    const resolver = new PdfFontResolver(pdfDoc, {
      'carlito-regular.ttf': carlitoReg,
    });
    const entry = await resolver.resolveFont('Calibri', false, false);
    const page = pdfDoc.addPage([595, 842]);
    const sample =
      'Pengembangan Sistem penelitian Executive Dashboard Setting terdaftar aktif';
    page.drawText(sample, { x: 50, y: 760, size: 12, font: entry.font });
    const bytes = await pdfDoc.save();

    ensurePdfWorkerConfigured();
    const task = pdfjsLib.getDocument({ data: bytes });
    const loaded = await task.promise;
    const p1 = await loaded.getPage(1);
    const tc = await p1.getTextContent();
    const extracted = tc.items.map((i) => ('str' in i ? i.str : '')).join(' ');
    expect(extracted).toContain('penelitian');
    expect(extracted).toContain('Executive');
    expect(extracted).toContain('Setting');
    expect(extracted).toContain('terdaftar');
    expect(extracted).toContain('aktif');
    expect(/[\u0800-\u08FF\uFFFD]/.test(extracted)).toBe(false);
    await task.destroy();
  });
});
