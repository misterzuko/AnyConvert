import { PDFDocument, rgb } from 'pdf-lib';
import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { runSequentialBatch } from '../../shared/batchUtils';
import {
  bytesToBlob,
  compressZlib,
  drawFlateImageOnPdfPage,
} from '../../shared/bufferUtils';
import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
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
import { computeBwScannerGrayscale } from './scannerFilter';

export type ImageToPdfSourceFormat =
  | 'jpg'
  | 'png'
  | 'webp'
  | 'avif'
  | 'bmp'
  | 'tiff'
  | 'heic';
export type ImagePdfColorMode = 'normal' | 'bw-scanner';
export type ImagePdfPageSize = 'auto' | 'a4' | 'letter';

export interface ImageToPdfOptions {
  /** 'normal' preserves original color; 'bw-scanner' applies document scanner filter. */
  colorMode?: ImagePdfColorMode;
  /** 'auto' matches image dimensions; 'a4' or 'letter' fits centered with clean margin. */
  pageSize?: ImagePdfPageSize;
  /** Merge all selected images into a single multi-page PDF (default true). */
  merge?: boolean;
  /** Optional override list of allowed source raster formats (defaults to [sourceFormat]). */
  acceptFormats?: readonly ImageToPdfSourceFormat[];
}

const PAGE_DIMENSIONS: Record<'a4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const FIT_MARGIN_PT = 24;

interface PageLayout {
  pdfWidth: number;
  pdfHeight: number;
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
  fillBackground: boolean;
}

function resolvePageLayout(
  imgWidthPx: number,
  imgHeightPx: number,
  pageSize: ImagePdfPageSize,
): PageLayout {
  const safeW = Math.max(1, imgWidthPx);
  const safeH = Math.max(1, imgHeightPx);

  if (pageSize === 'auto') {
    // Standard 96 DPI CSS px -> 72 pt PDF unit ratio (0.75)
    const pdfWidth = safeW * 0.75;
    const pdfHeight = safeH * 0.75;
    return {
      pdfWidth,
      pdfHeight,
      drawX: 0,
      drawY: 0,
      drawWidth: pdfWidth,
      drawHeight: pdfHeight,
      fillBackground: false,
    };
  }

  const [baseW, baseH] = PAGE_DIMENSIONS[pageSize];
  const isLandscape = safeW > safeH;
  const pdfWidth = isLandscape ? baseH : baseW;
  const pdfHeight = isLandscape ? baseW : baseH;

  const availW = pdfWidth - FIT_MARGIN_PT * 2;
  const availH = pdfHeight - FIT_MARGIN_PT * 2;
  const ratio = Math.min(availW / safeW, availH / safeH);
  const drawWidth = safeW * ratio;
  const drawHeight = safeH * ratio;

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

/**
 * Inspect EXIF APP1 TIFF IFD0 for the Orientation tag (0x0112).
 * Returns orientation value (1..8) if present, or 1 if absent/unparseable.
 */
function readExifOrientation(
  bytes: Uint8Array,
  segmentStart: number,
  segmentLength: number,
): number {
  // Check "Exif\0\0" header
  if (
    segmentLength < 14 ||
    bytes[segmentStart] !== 0x45 ||
    bytes[segmentStart + 1] !== 0x78 ||
    bytes[segmentStart + 2] !== 0x69 ||
    bytes[segmentStart + 3] !== 0x66 ||
    bytes[segmentStart + 4] !== 0x00 ||
    bytes[segmentStart + 5] !== 0x00
  ) {
    return 1;
  }

  const tiffStart = segmentStart + 6;
  const segmentEnd = segmentStart + segmentLength;
  if (tiffStart + 8 > segmentEnd) return 1;

  const littleEndian =
    bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49;
  const bigEndian =
    bytes[tiffStart] === 0x4d && bytes[tiffStart + 1] === 0x4d;
  if (!littleEndian && !bigEndian) return 1;

  const readU16 = (off: number) =>
    littleEndian
      ? bytes[off] | (bytes[off + 1] << 8)
      : (bytes[off] << 8) | bytes[off + 1];
  const readU32 = (off: number) =>
    littleEndian
      ? (bytes[off] |
          (bytes[off + 1] << 8) |
          (bytes[off + 2] << 16) |
          (bytes[off + 3] << 24)) >>>
        0
      : ((bytes[off] << 24) |
          (bytes[off + 1] << 16) |
          (bytes[off + 2] << 8) |
          bytes[off + 3]) >>>
        0;

  if (readU16(tiffStart + 2) !== 42) return 1;
  const ifdOffset = readU32(tiffStart + 4);
  const ifdStart = tiffStart + ifdOffset;
  if (ifdStart + 2 > segmentEnd) return 1;

  const entryCount = readU16(ifdStart);
  for (let i = 0; i < entryCount; i++) {
    const entryOff = ifdStart + 2 + i * 12;
    if (entryOff + 12 > segmentEnd) break;
    const tag = readU16(entryOff);
    if (tag === 0x0112) {
      return readU16(entryOff + 8);
    }
  }
  return 1;
}

/**
 * Validate whether raw JPEG bytes can be embedded directly into PDF via
 * `/DCTDecode` without decoding to a canvas (fast-path for standard 1/3-channel
 * JPEGs with EXIF orientation 1 or absent).
 */
function inspectDirectEmbedJpeg(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }

  let offset = 2;
  let width = 0;
  let height = 0;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset++;
    }
    if (offset >= bytes.length) break;

    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) {
      // EOI or SOS (image scan starts)
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      // Standalone markers without length
      continue;
    }
    if (offset + 2 > bytes.length) return null;
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) return null;

    if (marker === 0xe1) {
      const orientation = readExifOrientation(bytes, offset + 2, length - 2);
      if (orientation !== 1) {
        // Non-default EXIF rotation/flip -> fall back to browser decode/canvas
        return null;
      }
    } else if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      // Baseline / Extended / Progressive DCT SOF
      if (length < 8) return null;
      const precision = bytes[offset + 2];
      const sofHeight = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const sofWidth = (bytes[offset + 5] << 8) | bytes[offset + 6];
      const components = bytes[offset + 7];
      // pdf-lib JpegEmbedder handles 8-bit 1-channel (Gray) and 3-channel (RGB/YCbCr)
      if (precision !== 8 || (components !== 1 && components !== 3)) {
        return null;
      }
      width = sofWidth;
      height = sofHeight;
    }

    offset += length;
  }

  if (width > 0 && height > 0) {
    return { width, height };
  }
  return null;
}

type PreparedPdfImage =
  | { kind: 'jpeg'; bytes: Uint8Array; width: number; height: number }
  | { kind: 'png'; bytes: Uint8Array; width: number; height: number }
  | {
      kind: 'flate';
      compressedBytes: Uint8Array;
      colorSpace: 'DeviceRGB' | 'DeviceGray';
      width: number;
      height: number;
    };

async function renderImagePageBytes(
  file: File,
  sourceFormat: ImageToPdfSourceFormat,
  colorMode: ImagePdfColorMode,
  signal?: AbortSignal,
): Promise<PreparedPdfImage> {
  // Fast path: directly embed standard upright JPEGs without decode/re-encode
  if (sourceFormat === 'jpg' && colorMode === 'normal') {
    const rawBuf = await readBlobAsArrayBuffer(file);
    throwIfAborted(signal);
    const rawBytes = new Uint8Array(rawBuf);
    const directInfo = inspectDirectEmbedJpeg(rawBytes);
    if (directInfo) {
      return {
        kind: 'jpeg',
        bytes: rawBytes,
        width: directInfo.width,
        height: directInfo.height,
      };
    }
  }

  const decoded = await decodeRasterSource(file, signal, sourceFormat);
  const { width, height, drawSource } = decoded;

  const needsPixelReadback =
    colorMode === 'bw-scanner' || sourceFormat === 'png';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext(
    '2d',
    needsPixelReadback ? { willReadFrequently: true } : { alpha: false },
  );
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

    // B&W Scanner: compute 1-channel DeviceGray directly and compress via native
    // zlib, bypassing RGBA putImageData -> PNG encode -> UPNG decode -> pako deflate.
    if (colorMode === 'bw-scanner') {
      const imageData = ctx.getImageData(0, 0, width, height);
      await yieldToMain();
      throwIfAborted(signal);
      const grayBytes = computeBwScannerGrayscale(imageData.data, width, height);
      const compressedBytes = await compressZlib(grayBytes);
      throwIfAborted(signal);
      return {
        kind: 'flate',
        compressedBytes,
        colorSpace: 'DeviceGray',
        width,
        height,
      };
    }

    // PNG normal: pack opaque RGB bytes directly and compress via native zlib
    // instead of PNG encode -> pure-JS UPNG decode -> pure-JS pako deflate.
    if (sourceFormat === 'png') {
      try {
        const rgba = ctx.getImageData(0, 0, width, height).data;
        const totalPixels = width * height;
        const rgbBytes = new Uint8Array(totalPixels * 3);
        for (let i = 0, j = 0; i < totalPixels * 4; i += 4, j += 3) {
          rgbBytes[j] = rgba[i];
          rgbBytes[j + 1] = rgba[i + 1];
          rgbBytes[j + 2] = rgba[i + 2];
        }
        const compressedBytes = await compressZlib(rgbBytes);
        throwIfAborted(signal);
        return {
          kind: 'flate',
          compressedBytes,
          colorSpace: 'DeviceRGB',
          width,
          height,
        };
      } catch (err) {
        if (err instanceof ConverterError && err.code === 'CANCELLED') {
          throw err;
        }
        // Fallback to PNG blob if getImageData is unavailable/tainted
        const encodedBlob = await canvasToBlob(canvas, 'image/png', undefined);
        const bytes = new Uint8Array(await readBlobAsArrayBuffer(encodedBlob));
        return { kind: 'png', bytes, width, height };
      }
    }

    // JPG (fallback for EXIF-rotated/non-standard) & AVIF (already composited
    // opaque over white): encode as high-quality JPEG for fast /DCTDecode embed.
    const encodedBlob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
    const bytes = new Uint8Array(await readBlobAsArrayBuffer(encodedBlob));
    return { kind: 'jpeg', bytes, width, height };
  } finally {
    decoded.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Converts one or more JPG, PNG, or AVIF image files into a single multi-page PDF document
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

  const allowedFormats: readonly ImageToPdfSourceFormat[] =
    options.acceptFormats && options.acceptFormats.length > 0
      ? options.acceptFormats
      : [sourceFormat];

  let totalBytes = 0;
  for (const file of files) {
    if (!allowedFormats.some((fmt) => isLikelyRasterFile(file, fmt))) {
      throw new ConverterError(
        'INVALID_FILE_TYPE',
        `Expected ${allowedFormats.join(' or ')} file`,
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

    const detectedFormat =
      allowedFormats.find((fmt) => isLikelyRasterFile(file, fmt)) ?? sourceFormat;
    const rendered = await renderImagePageBytes(
      file,
      detectedFormat,
      colorMode,
      signal,
    );
    throwIfAborted(signal);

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

    if (rendered.kind === 'flate') {
      drawFlateImageOnPdfPage(
        pdfDoc,
        page,
        rendered.compressedBytes,
        rendered.width,
        rendered.height,
        rendered.colorSpace,
        {
          x: layout.drawX,
          y: layout.drawY,
          width: layout.drawWidth,
          height: layout.drawHeight,
        },
      );
    } else {
      const embeddedImage =
        rendered.kind === 'png'
          ? await pdfDoc.embedPng(rendered.bytes)
          : await pdfDoc.embedJpg(rendered.bytes);

      page.drawImage(embeddedImage, {
        x: layout.drawX,
        y: layout.drawY,
        width: layout.drawWidth,
        height: layout.drawHeight,
      });
    }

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

  const outputBlob = bytesToBlob(pdfBytes, 'application/pdf');
  const baseName = getBaseFileName(files[0].name);
  const pageCount = pdfDoc.getPageCount();

  onProgress?.({
    phase: 'finalizing',
    current: total,
    total,
    percent: 100,
  });

  return {
    artifacts: [
      {
        fileName: `${baseName}.pdf`,
        mimeType: 'application/pdf',
        blob: outputBlob,
      },
    ],
    pageCount,
  };
}

/**
 * Convenience wrapper for converting a single JPG, PNG, or AVIF image into a PDF.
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
