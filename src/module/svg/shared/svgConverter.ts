import { getRasterFormatMeta, type RasterFormat } from '../../image/shared/imageConverter';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { readBlobAsText } from '../../shared/fileReaderUtils';
import { assertFileSizeLimit, MAX_IMAGE_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';

export interface SvgConversionOptions {
  /** Render scale multiplier (default 2). */
  scale?: number;
  /** Output quality between 0.1 and 1 (used for JPG and WEBP). */
  quality?: number;
  /** Preserve transparency for PNG/WEBP (default true). Ignored for JPG. */
  transparentBackground?: boolean;
  /** Solid background fill when not transparent (default '#ffffff'). */
  backgroundColor?: string;
}

export function isLikelySvgFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return lower.endsWith('.svg') || file.type.toLowerCase() === 'image/svg+xml';
}

function parseNumericDimension(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.endsWith('%')) return null;
  const match = /^([0-9]+(?:\.[0-9]+)?)/.exec(trimmed);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export interface NormalizedSvg {
  svgText: string;
  width: number;
  height: number;
}

export function normalizeSvgDocument(rawSvg: string): NormalizedSvg {
  const trimmed = rawSvg.trim();
  if (!trimmed || !trimmed.includes('<svg')) {
    throw new ConverterError('EMPTY_FILE', 'SVG content is empty or invalid');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(trimmed, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl || doc.querySelector('parsererror')) {
    throw new ConverterError('CONVERSION_FAILED', 'Malformed SVG XML');
  }

  let width = parseNumericDimension(svgEl.getAttribute('width'));
  let height = parseNumericDimension(svgEl.getAttribute('height'));

  const viewBox = svgEl.getAttribute('viewBox');
  if ((!width || !height) && viewBox) {
    const parts = viewBox
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      width = width ?? parts[2];
      height = height ?? parts[3];
    }
  }

  const finalWidth = Math.max(1, Math.round(width ?? 512));
  const finalHeight = Math.max(1, Math.round(height ?? 512));

  if (!svgEl.getAttribute('xmlns')) {
    svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  svgEl.setAttribute('width', String(finalWidth));
  svgEl.setAttribute('height', String(finalHeight));
  if (!viewBox) {
    svgEl.setAttribute('viewBox', `0 0 ${finalWidth} ${finalHeight}`);
  }

  const serializer = new XMLSerializer();
  return {
    svgText: serializer.serializeToString(svgEl),
    width: finalWidth,
    height: finalHeight,
  };
}

function loadSvgImage(svgText: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const canUseObjectUrl = typeof URL.createObjectURL === 'function';
    const url = canUseObjectUrl
      ? URL.createObjectURL(
          new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }),
        )
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;

    const cleanup = () => {
      if (canUseObjectUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    };

    const img = new Image();
    img.onload = () => {
      cleanup();
      resolve(img);
    };
    img.onerror = () => {
      cleanup();
      reject(new ConverterError('CONVERSION_FAILED', 'Failed to rasterize SVG'));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(
            new ConverterError(
              'CONVERSION_FAILED',
              'Failed to encode SVG output',
            ),
          );
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

export async function convertSvgToRaster(
  file: File,
  targetFormat: RasterFormat,
  options: SvgConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelySvgFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected SVG file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'SVG file is empty');
  }
  assertFileSizeLimit(file, MAX_IMAGE_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 20 });

  const rawText = await readBlobAsText(file);
  throwIfAborted(signal);
  const normalized = normalizeSvgDocument(rawText);

  const scale = Math.min(4, Math.max(0.5, options.scale ?? 2));
  const outWidth = Math.max(1, Math.round(normalized.width * scale));
  const outHeight = Math.max(1, Math.round(normalized.height * scale));

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 55 });

  const img = await loadSvgImage(normalized.svgText);
  throwIfAborted(signal);

  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ConverterError('CONVERSION_FAILED', 'Canvas 2D context unavailable');
  }

  const transparent =
    targetFormat !== 'jpg' && (options.transparentBackground ?? true);
  if (!transparent) {
    ctx.fillStyle = options.backgroundColor ?? '#ffffff';
    ctx.fillRect(0, 0, outWidth, outHeight);
  }

  ctx.drawImage(img, 0, 0, outWidth, outHeight);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 85 });

  const targetMeta = getRasterFormatMeta(targetFormat);
  const clampedQuality =
    targetFormat === 'png'
      ? undefined
      : Math.min(1, Math.max(0.1, options.quality ?? 0.92));

  const outputBlob = await canvasToBlob(canvas, targetMeta.mime, clampedQuality);

  canvas.width = 0;
  canvas.height = 0;

  if (targetFormat === 'avif' && outputBlob.type !== targetMeta.mime) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Browser does not support native AVIF encoding',
    );
  }

  throwIfAborted(signal);

  const baseName = getBaseFileName(file.name);
  const fileName = `${baseName}.${targetMeta.ext}`;

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName,
        mimeType: targetMeta.mime,
        blob: outputBlob,
        width: outWidth,
        height: outHeight,
      },
    ],
    pageCount: 1,
  };
}

export interface SvgToPdfOptions {
  /** Render scale multiplier (default 2). */
  scale?: number;
  /** Solid background fill behind transparent SVG pixels (default '#ffffff'). */
  backgroundColor?: string;
}

export async function convertSvgToPdf(
  file: File,
  options: SvgToPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelySvgFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected SVG file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'SVG file is empty');
  }
  assertFileSizeLimit(file, MAX_IMAGE_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const rawText = await readBlobAsText(file);
  throwIfAborted(signal);
  const normalized = normalizeSvgDocument(rawText);

  const scale = Math.min(4, Math.max(0.5, options.scale ?? 2));
  const outWidth = Math.max(1, Math.round(normalized.width * scale));
  const outHeight = Math.max(1, Math.round(normalized.height * scale));

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 45 });
  const img = await loadSvgImage(normalized.svgText);
  throwIfAborted(signal);

  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ConverterError('CONVERSION_FAILED', 'Canvas 2D context unavailable');
  }

  ctx.fillStyle = options.backgroundColor ?? '#ffffff';
  ctx.fillRect(0, 0, outWidth, outHeight);
  ctx.drawImage(img, 0, 0, outWidth, outHeight);

  const pngBlob = await canvasToBlob(canvas, 'image/png');
  canvas.width = 0;
  canvas.height = 0;
  throwIfAborted(signal);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 75 });

  const { PDFDocument } = await import('pdf-lib');
  const { bytesToBlob } = await import('../../shared/bufferUtils');
  const pdfDoc = await PDFDocument.create();
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
  const embedded = await pdfDoc.embedPng(pngBytes);

  // Convert CSS px (96 DPI) to PDF pt (72 DPI)
  const pdfWidth = Math.max(1, normalized.width * 0.75);
  const pdfHeight = Math.max(1, normalized.height * 0.75);
  const page = pdfDoc.addPage([pdfWidth, pdfHeight]);
  page.drawImage(embedded, {
    x: 0,
    y: 0,
    width: pdfWidth,
    height: pdfHeight,
  });

  const pdfBytes = await pdfDoc.save();
  throwIfAborted(signal);

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName: `${getBaseFileName(file.name)}.pdf`,
        mimeType: 'application/pdf',
        blob: bytesToBlob(pdfBytes, 'application/pdf'),
        width: Math.round(pdfWidth),
        height: Math.round(pdfHeight),
      },
    ],
    pageCount: 1,
  };
}

export async function convertSvgToIco(
  file: File,
  options: import('../../image/shared/icoEncoder').IcoConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelySvgFile(file)) {
    throw new ConverterError('INVALID_FILE_TYPE', 'Expected SVG file');
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'SVG file is empty');
  }
  assertFileSizeLimit(file, MAX_IMAGE_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const rawText = await readBlobAsText(file);
  throwIfAborted(signal);
  const normalized = normalizeSvgDocument(rawText);

  const img = await loadSvgImage(normalized.svgText);
  throwIfAborted(signal);

  const { convertCanvasSourceToIco } = await import(
    '../../image/shared/icoEncoder'
  );
  return convertCanvasSourceToIco(
    getBaseFileName(file.name),
    img,
    normalized.width,
    normalized.height,
    options,
    onProgress,
    signal,
  );
}
