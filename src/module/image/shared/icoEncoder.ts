import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { bytesToBlob } from '../../shared/bufferUtils';
import { assertFileSizeLimit, MAX_IMAGE_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';
import {
  canvasToBlob,
  decodeRasterSource,
  isLikelyRasterFile,
  type RasterSourceFormat,
} from './imageConverter';

export const ICO_AVAILABLE_SIZES = [16, 32, 48, 64, 128, 256] as const;
export const DEFAULT_ICO_SIZES: readonly number[] = [16, 32, 48, 256];

export interface IcoConversionOptions {
  /** Requested square icon dimensions in pixels (1..256). */
  sizes?: readonly number[];
  /** Preserve transparency when source image has alpha (default true). */
  transparentBackground?: boolean;
  /** Solid fill color when transparency is disabled (default '#ffffff'). */
  backgroundColor?: string;
}

export interface IcoEntryPayload {
  size: number;
  pngBytes: Uint8Array;
}

/**
 * Pure TypeScript PNG-in-ICO container builder.
 * Writes a 6-byte ICONDIR header, N * 16-byte ICONDIRENTRY entries, and
 * concatenated PNG payloads (modern Windows/macOS/browser ICO format).
 */
export function buildIcoBuffer(entries: readonly IcoEntryPayload[]): Uint8Array {
  if (entries.length === 0) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'At least one icon size must be selected',
    );
  }

  const headerSize = 6;
  const entryTableSize = entries.length * 16;
  const totalPngBytes = entries.reduce((sum, e) => sum + e.pngBytes.length, 0);
  const output = new Uint8Array(headerSize + entryTableSize + totalPngBytes);
  const view = new DataView(output.buffer);

  // ICONDIR header
  view.setUint16(0, 0, true); // reserved = 0
  view.setUint16(2, 1, true); // type = 1 (icon)
  view.setUint16(4, entries.length, true); // count

  let dataOffset = headerSize + entryTableSize;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const clamped = Math.min(256, Math.max(1, Math.round(entry.size)));
    const entryOffset = headerSize + i * 16;

    // In ICO format, 256 px is encoded as 0 in the 1-byte width/height field
    output[entryOffset] = clamped === 256 ? 0 : clamped;
    output[entryOffset + 1] = clamped === 256 ? 0 : clamped;
    output[entryOffset + 2] = 0; // color palette count
    output[entryOffset + 3] = 0; // reserved
    view.setUint16(entryOffset + 4, 1, true); // color planes
    view.setUint16(entryOffset + 6, 32, true); // bits per pixel
    view.setUint32(entryOffset + 8, entry.pngBytes.length, true); // image data size
    view.setUint32(entryOffset + 12, dataOffset, true); // offset from start of file

    output.set(entry.pngBytes, dataOffset);
    dataOffset += entry.pngBytes.length;
  }

  return output;
}

function normalizeSizes(sizes?: readonly number[]): number[] {
  const source = sizes && sizes.length > 0 ? sizes : DEFAULT_ICO_SIZES;
  const unique = Array.from(
    new Set(
      source
        .map((n) => Math.round(n))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 256),
    ),
  ).sort((a, b) => a - b);
  return unique.length > 0 ? unique : [...DEFAULT_ICO_SIZES];
}

function renderSourceToPngEntries(
  drawSource: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  sizes: readonly number[],
  transparentBackground: boolean,
  backgroundColor: string,
  signal?: AbortSignal,
  onStep?: (index: number, total: number) => void,
): Promise<IcoEntryPayload[]> {
  return (async () => {
    const entries: IcoEntryPayload[] = [];
    for (let i = 0; i < sizes.length; i++) {
      throwIfAborted(signal);
      const size = sizes[i];
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d', { alpha: transparentBackground });
      if (!ctx) {
        canvas.width = 0;
        canvas.height = 0;
        throw new ConverterError(
          'CONVERSION_FAILED',
          'Canvas 2D context unavailable',
        );
      }

      if (!transparentBackground) {
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, size, size);
      }

      // Contain-fit preserving aspect ratio centered inside the square icon
      const ratio = Math.min(size / srcWidth, size / srcHeight);
      const drawW = Math.max(1, srcWidth * ratio);
      const drawH = Math.max(1, srcHeight * ratio);
      const drawX = (size - drawW) / 2;
      const drawY = (size - drawH) / 2;

      ctx.drawImage(drawSource, drawX, drawY, drawW, drawH);

      const pngBlob = await canvasToBlob(canvas, 'image/png');
      canvas.width = 0;
      canvas.height = 0;

      const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
      entries.push({ size, pngBytes });
      onStep?.(i + 1, sizes.length);
    }
    return entries;
  })();
}

export async function convertRasterToIco(
  file: File,
  sourceFormat: RasterSourceFormat,
  options: IcoConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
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
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });
  const decoded = await decodeRasterSource(file, signal, sourceFormat);

  const sizes = normalizeSizes(options.sizes);
  const transparent = options.transparentBackground ?? true;
  const backgroundColor = options.backgroundColor ?? '#ffffff';

  let entries: IcoEntryPayload[];
  try {
    entries = await renderSourceToPngEntries(
      decoded.drawSource,
      decoded.width,
      decoded.height,
      sizes,
      transparent,
      backgroundColor,
      signal,
      (current, total) => {
        const percent = 25 + Math.round((current / total) * 60);
        onProgress?.({ phase: 'processing', current, total, percent });
      },
    );
  } finally {
    decoded.close();
  }

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 90 });

  const icoBytes = buildIcoBuffer(entries);
  const outputBlob = bytesToBlob(icoBytes, 'image/x-icon');
  const maxDim = sizes[sizes.length - 1];

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName: `${getBaseFileName(file.name)}.ico`,
        mimeType: 'image/x-icon',
        blob: outputBlob,
        width: maxDim,
        height: maxDim,
      },
    ],
    pageCount: 1,
  };
}

export async function convertCanvasSourceToIco(
  baseFileName: string,
  drawSource: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  options: IcoConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const sizes = normalizeSizes(options.sizes);
  const transparent = options.transparentBackground ?? true;
  const backgroundColor = options.backgroundColor ?? '#ffffff';

  const entries = await renderSourceToPngEntries(
    drawSource,
    srcWidth,
    srcHeight,
    sizes,
    transparent,
    backgroundColor,
    signal,
    (current, total) => {
      const percent = 35 + Math.round((current / total) * 50);
      onProgress?.({ phase: 'processing', current, total, percent });
    },
  );

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 92 });

  const icoBytes = buildIcoBuffer(entries);
  const outputBlob = bytesToBlob(icoBytes, 'image/x-icon');
  const maxDim = sizes[sizes.length - 1];

  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 100 });

  return {
    artifacts: [
      {
        fileName: `${baseFileName}.ico`,
        mimeType: 'image/x-icon',
        blob: outputBlob,
        width: maxDim,
        height: maxDim,
      },
    ],
    pageCount: 1,
  };
}
