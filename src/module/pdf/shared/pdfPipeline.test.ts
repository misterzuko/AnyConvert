import JSZip from 'jszip';
import { describe, it, expect } from 'vitest';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { convertPdfToDocs } from '../to_docs';
import { convertPdfToMd } from '../to_md';

/**
 * Build a genuine, spec-valid 1-page PDF containing selectable text.
 */
function createMinimalPdfBytes(lines: string[]): ArrayBuffer {
  const escapedLines = lines.map((line) =>
    line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'),
  );

  const textOps = escapedLines
    .map((line, index) => {
      const fontSize = index === 0 ? 22 : 12;
      const y = 740 - index * 32;
      return `BT /F1 ${fontSize} Tf 72 ${y} Td (${line}) Tj ET`;
    })
    .join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${textOps.length} >>\nstream\n${textOps}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  const encoded = new TextEncoder().encode(pdf);
  return encoded.buffer.slice(
    encoded.byteOffset,
    encoded.byteOffset + encoded.byteLength,
  );
}

describe('Real PDF end-to-end conversion pipeline', () => {
  it('parses real PDF bytes with pdfjs-dist and converts to Markdown and DOCX', async () => {
    const pdfBytes = createMinimalPdfBytes([
      'AnyConvert Title',
      'This document is converted locally in the browser.',
      '- First local bullet',
    ]);
    const pdfFile = new File([pdfBytes], 'real-sample.pdf', {
      type: 'application/pdf',
    });

    const mdResult = await convertPdfToMd(pdfFile);
    expect(mdResult.pageCount).toBe(1);
    expect(mdResult.hasText).toBe(true);
    expect(mdResult.artifacts[0].fileName).toBe('real-sample.md');
    expect(mdResult.previewText).toContain('# AnyConvert Title');
    expect(mdResult.previewText).toContain(
      'This document is converted locally in the browser.',
    );
    expect(mdResult.previewText).toContain('- First local bullet');

    const docsResult = await convertPdfToDocs(pdfFile);
    expect(docsResult.pageCount).toBe(1);
    expect(docsResult.hasText).toBe(true);
    expect(docsResult.artifacts[0].fileName).toBe('real-sample.docx');

    const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(docsResult.artifacts[0].blob);
    });
    const zip = await JSZip.loadAsync(arrayBuffer);
    const xml = await zip.file('word/document.xml')?.async('string');
    expect(xml).toContain('AnyConvert Title');
    expect(xml).toContain('This document is converted locally in the browser.');
    expect(xml).toContain('First local bullet');
  });

  it('extracts a real vector-bordered PDF table into native DOCX and GFM Markdown tables', async () => {
    const ops = [
      // Draw 2x2 grid: x = 72, 222, 372; y = 700, 670, 640
      '0.8 w 0 0 0 RG',
      '72 700 m 372 700 l S',
      '72 670 m 372 670 l S',
      '72 640 m 372 640 l S',
      '72 640 m 72 700 l S',
      '222 640 m 222 700 l S',
      '372 640 m 372 700 l S',
      // Cell text
      'BT /F1 11 Tf 82 680 Td (Name) Tj ET',
      'BT /F1 11 Tf 232 680 Td (Role) Tj ET',
      'BT /F1 11 Tf 82 650 Td (Alice) Tj ET',
      'BT /F1 11 Tf 232 650 Td (Engineer) Tj ET',
    ].join('\n');

    const objects: string[] = [
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
      '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
      `5 0 obj\n<< /Length ${ops.length} >>\nstream\n${ops}\nendstream\nendobj\n`,
    ];

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];
    for (const obj of objects) {
      offsets.push(pdf.length);
      pdf += obj;
    }
    const xrefStart = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

    const bytes = new TextEncoder().encode(pdf);
    const pdfFile = new File([bytes], 'table-real.pdf', { type: 'application/pdf' });

    const mdResult = await convertPdfToMd(pdfFile);
    expect(mdResult.previewText).toContain('| Name | Role |');
    expect(mdResult.previewText).toContain('| Alice | Engineer |');

    const docsResult = await convertPdfToDocs(pdfFile);
    const ab = await readBlobAsArrayBuffer(docsResult.artifacts[0].blob);
    const zip = await JSZip.loadAsync(ab);
    const xml = await zip.file('word/document.xml')?.async('string');
    expect(xml).toContain('<w:tbl>');
    expect(xml).toContain('Name');
    expect(xml).toContain('Engineer');
  });
});
