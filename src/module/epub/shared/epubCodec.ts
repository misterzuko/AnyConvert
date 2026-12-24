import JSZip from 'jszip';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { readBlobAsArrayBuffer, readBlobAsText } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_DOCUMENT_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';

export interface EpubChapter {
  id: string;
  title: string;
  xhtml: string;
  plainText: string;
  markdown: string;
}

export interface ParsedEpub {
  title: string;
  chapters: EpubChapter[];
}

export function isLikelyEpubFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return lower.endsWith('.epub') || file.type === 'application/epub+zip';
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveZipPath(baseDir: string, relativePath: string): string {
  const raw = baseDir ? `${baseDir}/${relativePath}` : relativePath;
  const parts = raw.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') resolved.pop();
    else resolved.push(part);
  }
  return resolved.join('/');
}

function htmlNodeToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? '').replace(/\s+/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === 'script' || tag === 'style' || tag === 'head') return '';

  const children = () => Array.from(el.childNodes).map(htmlNodeToMarkdown).join('');

  switch (tag) {
    case 'h1':
      return `\n\n# ${children().trim()}\n\n`;
    case 'h2':
      return `\n\n## ${children().trim()}\n\n`;
    case 'h3':
      return `\n\n### ${children().trim()}\n\n`;
    case 'h4':
    case 'h5':
    case 'h6':
      return `\n\n#### ${children().trim()}\n\n`;
    case 'p':
      return `\n\n${children().trim()}\n\n`;
    case 'br':
      return '\n';
    case 'strong':
    case 'b':
      return `**${children().trim()}**`;
    case 'em':
    case 'i':
      return `*${children().trim()}*`;
    case 'code':
      return `\`${children()}\``;
    case 'pre':
      return `\n\n\`\`\`\n${el.textContent ?? ''}\n\`\`\`\n\n`;
    case 'blockquote':
      return `\n\n> ${children().trim().replace(/\n/g, '\n> ')}\n\n`;
    case 'li':
      return `\n- ${children().trim()}`;
    case 'ul':
    case 'ol':
      return `\n${children()}\n`;
    case 'hr':
      return '\n\n---\n\n';
    default:
      return children();
  }
}

function parseXhtmlContent(xhtml: string, fallbackTitle: string): {
  title: string;
  plainText: string;
  markdown: string;
} {
  const parser = new DOMParser();
  let doc = parser.parseFromString(xhtml, 'application/xhtml+xml');
  if (doc.querySelector('parsererror')) {
    doc = parser.parseFromString(xhtml, 'text/html');
  }
  const heading = doc.querySelector('h1, h2, title');
  const title = heading?.textContent?.trim() || fallbackTitle;
  const body = doc.body ?? doc.documentElement;
  const rawMd = htmlNodeToMarkdown(body);
  const markdown = rawMd.replace(/\n{3,}/g, '\n\n').trim();
  const plainText = (body.textContent ?? '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
  return { title, plainText, markdown };
}

export async function parseEpubFile(file: File): Promise<ParsedEpub> {
  if (!isLikelyEpubFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected EPUB file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'EPUB file is empty');
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);

  const buffer = await readBlobAsArrayBuffer(file);
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new ConverterError('CONVERSION_FAILED', 'Corrupted or unreadable EPUB archive');
  }

  const containerEntry = zip.file('META-INF/container.xml');
  if (!containerEntry) {
    throw new ConverterError('CONVERSION_FAILED', 'Invalid EPUB: missing META-INF/container.xml');
  }

  const containerXml = await containerEntry.async('string');
  const parser = new DOMParser();
  const containerDoc = parser.parseFromString(containerXml, 'application/xml');
  const rootfile = containerDoc.querySelector('rootfile');
  const opfPath = rootfile?.getAttribute('full-path');
  if (!opfPath) {
    throw new ConverterError('CONVERSION_FAILED', 'Invalid EPUB: missing rootfile full-path');
  }

  const opfEntry = zip.file(opfPath);
  if (!opfEntry) {
    throw new ConverterError('CONVERSION_FAILED', `Invalid EPUB: missing package file ${opfPath}`);
  }

  const opfXml = await opfEntry.async('string');
  const opfDoc = parser.parseFromString(opfXml, 'application/xml');
  const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';

  const titleNode = opfDoc.getElementsByTagNameNS('*', 'title')[0] ?? opfDoc.querySelector('title');
  const title = titleNode?.textContent?.trim() || getBaseFileName(file.name);

  const manifestMap = new Map<string, string>();
  const manifestItems = Array.from(opfDoc.querySelectorAll('manifest > item'));
  for (const item of manifestItems) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) {
      manifestMap.set(id, resolveZipPath(baseDir, href));
    }
  }

  const spineIds = Array.from(opfDoc.querySelectorAll('spine > itemref'))
    .map((ref) => ref.getAttribute('idref'))
    .filter((id): id is string => Boolean(id));

  const chapters: EpubChapter[] = [];
  for (let i = 0; i < spineIds.length; i++) {
    const id = spineIds[i];
    const targetPath = manifestMap.get(id);
    if (!targetPath) continue;
    const entry = zip.file(targetPath);
    if (!entry) continue;
    const xhtml = await entry.async('string');
    const content = parseXhtmlContent(xhtml, `Chapter ${i + 1}`);
    if (content.plainText || content.markdown) {
      chapters.push({
        id,
        title: content.title,
        xhtml,
        plainText: content.plainText,
        markdown: content.markdown,
      });
    }
  }

  if (chapters.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No readable chapters found in EPUB');
  }

  return { title, chapters };
}

function markdownToBodyHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let inList = false;
  let inCode = false;
  let codeBuffer: string[] = [];

  const closeList = () => {
    if (inList) {
      htmlParts.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      closeList();
      if (inCode) {
        htmlParts.push(`<pre><code>${escapeXml(codeBuffer.join('\n'))}</code></pre>`);
        codeBuffer = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuffer.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      continue;
    }
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      closeList();
      const level = Math.min(6, headingMatch[1].length);
      htmlParts.push(`<h${level}>${escapeXml(headingMatch[2])}</h${level}>`);
      continue;
    }
    if (/^[-*+]\s+/.test(trimmed)) {
      if (!inList) {
        htmlParts.push('<ul>');
        inList = true;
      }
      htmlParts.push(`<li>${escapeXml(trimmed.replace(/^[-*+]\s+/, ''))}</li>`);
      continue;
    }
    closeList();
    htmlParts.push(`<p>${escapeXml(trimmed)}</p>`);
  }
  closeList();
  if (inCode && codeBuffer.length > 0) {
    htmlParts.push(`<pre><code>${escapeXml(codeBuffer.join('\n'))}</code></pre>`);
  }
  return htmlParts.join('\n');
}

export async function buildEpubBlob(title: string, bodyHtml: string): Promise<Blob> {
  const zip = new JSZip();
  const safeTitle = escapeXml(title || 'Document');
  const uuid = `urn:uuid:${Date.now().toString(16)}-anyconvert`;

  // Per EPUB spec, mimetype must be first and uncompressed.
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${escapeXml(uuid)}</dc:identifier>
    <dc:title>${safeTitle}</dc:title>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="chapter1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="chapter1"/>
  </spine>
</package>`,
  );

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
  <head><title>Navigation</title></head>
  <body>
    <nav epub:type="toc" id="toc">
      <h1>Table of Contents</h1>
      <ol>
        <li><a href="chapter1.xhtml">${safeTitle}</a></li>
      </ol>
    </nav>
  </body>
</html>`,
  );

  zip.file(
    'OEBPS/chapter1.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>${safeTitle}</title></head>
  <body>
    ${bodyHtml}
  </body>
</html>`,
  );

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
  });
}

export async function convertEpubToTxt(
  file: File,
  _options?: Record<string, unknown>,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 20 });
  const parsed = await parseEpubFile(file);
  throwIfAborted(signal);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 70 });
  const text = parsed.chapters.map((c) => c.plainText).join('\n\n---\n\n');
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const baseName = getBaseFileName(file.name);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });
  return {
    artifacts: [{ fileName: `${baseName}.txt`, mimeType: 'text/plain', blob }],
    pageCount: parsed.chapters.length,
    previewText: text.slice(0, 1200),
    hasText: true,
  };
}

export async function convertEpubToMd(
  file: File,
  _options?: Record<string, unknown>,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 20 });
  const parsed = await parseEpubFile(file);
  throwIfAborted(signal);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 70 });
  const md = parsed.chapters.map((c) => c.markdown).join('\n\n---\n\n');
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const baseName = getBaseFileName(file.name);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });
  return {
    artifacts: [{ fileName: `${baseName}.md`, mimeType: 'text/markdown', blob }],
    pageCount: parsed.chapters.length,
    previewText: md.slice(0, 1200),
    hasText: true,
  };
}

export async function convertEpubToPdf(
  file: File,
  _options?: Record<string, unknown>,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const parsed = await parseEpubFile(file);
  throwIfAborted(signal);

  onProgress?.({ phase: 'processing', current: 0, total: parsed.chapters.length, percent: 40 });
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(parsed.title);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 48;
  const fontSize = 11;
  const lineHeight = 16;
  const maxWidth = pageWidth - margin * 2;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - margin;

  const sanitizePdfText = (input: string) => input.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');

  const writeLine = (line: string) => {
    if (cursorY < margin + lineHeight) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - margin;
    }
    page.drawText(sanitizePdfText(line), {
      x: margin,
      y: cursorY,
      size: fontSize,
      font,
      color: rgb(0.09, 0.09, 0.11),
    });
    cursorY -= lineHeight;
  };

  for (let i = 0; i < parsed.chapters.length; i++) {
    throwIfAborted(signal);
    const chapter = parsed.chapters[i];
    if (i > 0) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - margin;
    }
    const paragraphs = chapter.plainText.split(/\n{2,}/);
    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      let currentLine = '';
      for (const word of words) {
        const candidate = currentLine ? `${currentLine} ${word}` : word;
        const width = font.widthOfTextAtSize(sanitizePdfText(candidate), fontSize);
        if (width > maxWidth && currentLine) {
          writeLine(currentLine);
          currentLine = word;
        } else {
          currentLine = candidate;
        }
      }
      if (currentLine) writeLine(currentLine);
      cursorY -= lineHeight * 0.5;
    }
    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total: parsed.chapters.length,
      percent: 40 + Math.round(((i + 1) / parsed.chapters.length) * 50),
    });
  }

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([pdfBytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
  const baseName = getBaseFileName(file.name);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });
  return {
    artifacts: [{ fileName: `${baseName}.pdf`, mimeType: 'application/pdf', blob }],
    pageCount: pdfDoc.getPageCount(),
  };
}

export async function convertMdToEpub(
  file: File,
  _options?: Record<string, unknown>,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'Markdown file is empty');
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 20 });
  const text = await readBlobAsText(file);
  throwIfAborted(signal);

  const headingMatch = /^#\s+(.+)$/m.exec(text);
  const title = headingMatch?.[1]?.trim() || getBaseFileName(file.name);
  const bodyHtml = markdownToBodyHtml(text);

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 70 });
  const blob = await buildEpubBlob(title, bodyHtml);
  const baseName = getBaseFileName(file.name);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });
  return {
    artifacts: [{ fileName: `${baseName}.epub`, mimeType: 'application/epub+zip', blob }],
    pageCount: 1,
  };
}

export async function convertTxtToEpub(
  file: File,
  _options?: Record<string, unknown>,
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'Text file is empty');
  }
  assertFileSizeLimit(file, MAX_DOCUMENT_FILE_BYTES);
  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 20 });
  const text = await readBlobAsText(file);
  throwIfAborted(signal);

  const title = getBaseFileName(file.name);
  const paragraphs = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const bodyHtml = [
    `<h1>${escapeXml(title)}</h1>`,
    ...paragraphs.map((p) => `<p>${escapeXml(p).replace(/\n/g, '<br/>')}</p>`),
  ].join('\n');

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 70 });
  const blob = await buildEpubBlob(title, bodyHtml);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });
  return {
    artifacts: [{ fileName: `${title}.epub`, mimeType: 'application/epub+zip', blob }],
    pageCount: 1,
  };
}
