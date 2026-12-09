import { PDFDocument, rgb } from 'pdf-lib';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { runSequentialBatch } from '../../shared/batchUtils';
import {
  assertFileSizeLimit,
  MAX_ARCHIVE_FILE_BYTES,
  MAX_IMAGE_FILE_BYTES,
} from '../../shared/limits';
import { throwIfAborted, yieldToMain } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';
import {
  canvasToBlob,
  decodeRasterSource,
  isLikelyRasterFile,
} from './imageConverter';
import { applyBwScannerFilter } from './scannerFilter';

export type ImageToPdfSourceFormat = 'jpg' | 'png' | 'avif';
export type ImagePdfColorMode = 'normal' | 'bw-scanner';
export type ImagePdfPageSize = 'auto' | 'a4' | 'letter';

export interface ImageToPdfOptions {
  /** Visual mode: 'normal' (original colors) or 'bw-scanner' (high-contrast B&W scan). Default 'normal'. */
  colorMode?: ImagePdfColorMode;
  /** PDF page size: 'auto' (match image), 'a4', or 'letter'. Default 'auto'. */
  pageSize?: ImagePdfPageSize;
  /** Merge all images into a single multi-page PDF (default true). */
  merge?: boolean;
}

const STANDARD_PAGE_SIZES: Record<'a4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const PAGE_MARGIN_PT = 24;
const MAX_PDF_PAGE_PT = 14400;
const MIN_PDF_PAGE_PT = 72;

function resolvePageLayout(
  imgWidth: number,
  imgHeight: number,
  pageSize: ImagePdfPageSize,
): {
  pdfWidth: number;
  pdfHeight: number;
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
  fillBackground: boolean;
} {
  let widthPt = imgWidth * 0.75;
  let heightPt = imgHeight * 0.75;

  if (pageSize === 'auto') {
    const maxDim = Math.max(widthPt, heightPt);
    if (maxDim > MAX_PDF_PAGE_PT) {
      const scale = MAX_PDF_PAGE_PT / maxDim;
      widthPt *= scale;
      heightPt *= scale;
    } else if (Math.min(widthPt, heightPt) < MIN_PDF_PAGE_PT) {
      const scale = MIN_PDF_PAGE_PT / Math.min(widthPt, heightPt);
      if (maxDim * scale <= MAX_PDF_PAGE_PT) {
        widthPt *= scale;
        heightPt *= scale;
      }
    }
    return {
      pdfWidth: widthPt,
      pdfHeight: heightPt,
      drawX: 0,
      drawY: 0,
      drawWidth: widthPt,
      drawHeight: heightPt,
      fillBackground: false,
    };
  }

  const [shortSide, longSide] = STANDARD_PAGE_SIZES[pageSize];
  const isLandscape = imgWidth > imgHeight;
  const pdfWidth = isLandscape ? longSide : shortSide;
  const pdfHeight = isLandscape ? shortSide : longSide;

  const maxDrawW = Math.max(1, pdfWidth - PAGE_MARGIN_PT * 2);
  const maxDrawH = Math.max(1, pdfHeight - PAGE_MARGIN_PT * 2);
  const fit = Math.min(maxDrawW / widthPt, maxDrawH / heightPt);
  const drawWidth = widthPt * fit;
  const drawHeight = heightPt * fit;

  return {
    pdfWidth,
    pdfHeight,
    drawX: (pdfWidth - drawWidth) / 2,
    drawY: (pdfHeight - drawHeight) / 2,
    drawWidth,
    drawHeight,
    fillBackground: true,
  };
}

async function renderImagePageBytes(
  file: File,
  sourceFormat: ImageToPdfSourceFormat,
  colorMode: ImagePdfColorMode,
  signal?: AbortSignal,
): Promise<{
  bytes: Uint8Array;
  embedAsPng: boolean;
  width: number;
  height: number;
}> {
  const decoded = await decodeRasterSource(file, signal);
  const { width, height, drawSource } = decoded;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    decoded.close();
    throw new ConverterError('CONVERSION_FAILED', 'Canvas 2D context unavailable');
  }

  try {
    // Composite onto solid white so transparent PNGs or scanned sheets never turn black
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(drawSource, 0, 0, width, height);
    decoded.close();

    throwIfAborted(signal);

    if (colorMode === 'bw-scanner') {
      const imageData = ctx.getImageData(0, 0, width, height);
      await yieldToMain();
      throwIfAborted(signal);
      applyBwScannerFilter(imageData.data, width, height);
      ctx.putImageData(imageData, 0, 0);
    }

    throwIfAborted(signal);

    const embedAsPng =
      colorMode === 'bw-scanner' ||
      sourceFormat === 'png' ||
      sourceFormat === 'avif';
    const encodeMime = embedAsPng ? 'image/png' : 'image/jpeg';
    const encodeQuality = embedAsPng ? undefined : 0.92;
    const encodedBlob = await canvasToBlob(canvas, encodeMime, encodeQuality);
    const bytes = new Uint8Array(await readBlobAsArrayBuffer(encodedBlob));

    return { bytes, embedAsPng, width, height };
  } finally {
    decoded.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Converts one or more JPG or PNG image files into a single multi-page PDF document
 * in-browser, optionally applying a black-and-white document scanner filter.
 */
export async function convertImagesToPdf(
  files: readonly File[],
  sourceFormat: ImageToPdfSourceFormat,
  options: ImageToPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new ConverterError('EMPTY_FILE', 'No image files provided');
  }

  let totalBytes = 0;
  for (const file of files) {
    if (!isLikelyRasterFile(file, sourceFormat)) {
      throw new ConverterError(
        'INVALID_FILE_TYPE',
        `Expected ${sourceFormat} file`,
      );
    }
    if (file.size === 0) {
      throw new ConverterError('EMPTY_FILE', 'Image file is empty');
    }
    assertFileSizeLimit(file, MAX_IMAGE_FILE_BYTES);
    totalBytes += file.size;
  }

  if (totalBytes > MAX_ARCHIVE_FILE_BYTES) {
    throw new ConverterError(
      'FILE_TOO_LARGE',
      'Combined image size exceeds the safe browser memory limit',
    );
  }
  throwIfAborted(signal);

  if (options.merge === false && files.length > 1) {
    return runSequentialBatch(
      files,
      'pdf',
      (file, prog, sig) =>
        convertImagesToPdf(
          [file],
          sourceFormat,
          { ...options, merge: true },
          prog,
          sig,
        ),
      onProgress,
      signal,
    );
  }

  const colorMode: ImagePdfColorMode = options.colorMode ?? 'normal';
  const pageSize: ImagePdfPageSize = options.pageSize ?? 'auto';
  const total = files.length;

  onProgress?.({ phase: 'loading', current: 0, total, percent: 8 });

  const pdfDoc = await PDFDocument.create();

  for (let i = 0; i < total; i++) {
    throwIfAborted(signal);
    const file = files[i];

    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total,
      percent: Math.round(12 + (i / total) * 76),
    });

    const rendered = await renderImagePageBytes(
      file,
      sourceFormat,
      colorMode,
      signal,
    );
    throwIfAborted(signal);

    const embeddedImage = rendered.embedAsPng
      ? await pdfDoc.embedPng(rendered.bytes)
      : await pdfDoc.embedJpg(rendered.bytes);

    const layout = resolvePageLayout(rendered.width, rendered.height, pageSize);
    const page = pdfDoc.addPage([layout.pdfWidth, layout.pdfHeight]);

    if (layout.fillBackground) {
      page.drawRectangle({
        x: 0,
        y: 0,
        width: layout.pdfWidth,
        height: layout.pdfHeight,
        color: rgb(1, 1, 1),
      });
    }

    page.drawImage(embeddedImage, {
      x: layout.drawX,
      y: layout.drawY,
      width: layout.drawWidth,
      height: layout.drawHeight,
    });

    onProgress?.({
      phase: 'processing',
      current: i + 1,
      total,
      percent: Math.round(12 + ((i + 1) / total) * 76),
    });

    if (i + 1 < total) {
      await yieldToMain();
    }
  }

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: total, total, percent: 94 });

  const pdfBytes = await pdfDoc.save();
  throwIfAborted(signal);

  const pdfCopy = new Uint8Array(pdfBytes.byteLength);
  pdfCopy.set(pdfBytes);
  const outputBlob = new Blob([pdfCopy.buffer], { type: 'application/pdf' });
  const baseName = getBaseFileName(files[0].name);
  const pageCount = pdfDoc.getPageCount();

  onProgress?.({
    phase: 'finalizing',
    current: pageCount,
    total: pageCount,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName: `${baseName}.pdf`,
        mimeType: 'application/pdf',
        blob: outputBlob,
        pageNumber: 1,
      },
    ],
    pageCount,
  };
}

/**
 * Converts a single JPG or PNG image file into a PDF document.
 */
export async function convertImageToPdf(
  file: File,
  sourceFormat: ImageToPdfSourceFormat,
  options: ImageToPdfOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  return convertImagesToPdf([file], sourceFormat, options, onProgress, signal);
}
