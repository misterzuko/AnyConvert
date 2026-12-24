import { getBaseFileName } from '../../pdf/shared/downloadUtils';
import { assertFileSizeLimit, MAX_IMAGE_FILE_BYTES } from '../../shared/limits';
import { throwIfAborted } from '../../shared/yieldToMain';
import {
  ConverterError,
  type ConversionResult,
  type ProgressCallback,
} from '../../types';

export type RasterFormat = 'jpg' | 'png' | 'webp' | 'avif';
export type RasterSourceFormat = RasterFormat | 'bmp' | 'tiff' | 'heic';

export interface RasterConversionOptions {
  /** Compression quality between 0.1 and 1 (used for JPG, WEBP, and AVIF). */
  quality?: number;
  /** Fill color behind transparent pixels when targeting JPG (default '#ffffff'). */
  backgroundColor?: string;
}

const FORMAT_META: Record<
  RasterSourceFormat,
  {
    mime: string;
    ext: string;
    accept: string;
    extensionsHint: string;
    validMimes: readonly string[];
    validExts: readonly string[];
  }
> = {
  jpg: {
    mime: 'image/jpeg',
    ext: 'jpg',
    accept: '.jpg,.jpeg,image/jpeg',
    extensionsHint: '.jpg, .jpeg',
    validMimes: ['image/jpeg', 'image/jpg'],
    validExts: ['.jpg', '.jpeg'],
  },
  png: {
    mime: 'image/png',
    ext: 'png',
    accept: '.png,image/png',
    extensionsHint: '.png',
    validMimes: ['image/png'],
    validExts: ['.png'],
  },
  webp: {
    mime: 'image/webp',
    ext: 'webp',
    accept: '.webp,image/webp',
    extensionsHint: '.webp',
    validMimes: ['image/webp'],
    validExts: ['.webp'],
  },
  avif: {
    mime: 'image/avif',
    ext: 'avif',
    accept: '.avif,image/avif',
    extensionsHint: '.avif',
    validMimes: ['image/avif'],
    validExts: ['.avif'],
  },
  bmp: {
    mime: 'image/bmp',
    ext: 'bmp',
    accept: '.bmp,image/bmp,image/x-ms-bmp',
    extensionsHint: '.bmp',
    validMimes: ['image/bmp', 'image/x-ms-bmp', 'image/x-bmp'],
    validExts: ['.bmp'],
  },
  tiff: {
    mime: 'image/tiff',
    ext: 'tiff',
    accept: '.tif,.tiff,image/tiff',
    extensionsHint: '.tif, .tiff',
    validMimes: ['image/tiff', 'image/tif', 'image/x-tiff'],
    validExts: ['.tif', '.tiff'],
  },
  heic: {
    mime: 'image/heic',
    ext: 'heic',
    accept: '.heic,.heif,image/heic,image/heif',
    extensionsHint: '.heic, .heif',
    validMimes: [
      'image/heic',
      'image/heif',
      'image/heic-sequence',
      'image/heif-sequence',
    ],
    validExts: ['.heic', '.heif'],
  },
};

export function getRasterFormatMeta(format: RasterSourceFormat) {
  return FORMAT_META[format];
}

export function isLikelyRasterFile(
  file: File,
  format: RasterSourceFormat,
): boolean {
  const meta = FORMAT_META[format];
  const lowerName = file.name.toLowerCase();
  const hasExt = meta.validExts.some((ext) => lowerName.endsWith(ext));
  const hasMime = meta.validMimes.includes(file.type.toLowerCase());
  return hasExt || hasMime;
}

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ConverterError('CONVERSION_FAILED', 'Failed to decode image'));
    };
    img.src = url;
  });
}

export function canvasToBlob(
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
              'Failed to encode output image',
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

export interface DecodedRasterSource {
  width: number;
  height: number;
  drawSource: CanvasImageSource;
  close: () => void;
}

/**
 * Decode a raster image File into a CanvasImageSource with its dimensions.
 */
export async function decodeRasterSource(
  file: File,
  signal?: AbortSignal,
  sourceFormat?: RasterSourceFormat,
): Promise<DecodedRasterSource> {
  if (sourceFormat === 'tiff') {
    const { decodeTiffSource } = await import('./tiffDecoder');
    return decodeTiffSource(file, signal);
  }
  if (sourceFormat === 'heic') {
    const { decodeHeicSource } = await import('./heicDecoder');
    return decodeHeicSource(file, signal);
  }

  let width = 0;
  let height = 0;
  let drawSource: CanvasImageSource;
  let bitmapToClose: ImageBitmap | null = null;

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      drawSource = bitmap;
      bitmapToClose = bitmap;
    } catch {
      const img = await loadImageElement(file);
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      drawSource = img;
    }
  } else {
    const img = await loadImageElement(file);
    width = img.naturalWidth || img.width;
    height = img.naturalHeight || img.height;
    drawSource = img;
  }

  const close = () => {
    bitmapToClose?.close();
    bitmapToClose = null;
  };

  if (signal?.aborted) {
    close();
    throwIfAborted(signal);
  }

  if (width <= 0 || height <= 0) {
    close();
    throw new ConverterError('EMPTY_FILE', 'Image has zero dimensions');
  }

  return { width, height, drawSource, close };
}

export async function convertRasterImage(
  file: File,
  sourceFormat: RasterSourceFormat,
  targetFormat: RasterFormat,
  options: RasterConversionOptions = {},
  onProgress?: ProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (!isLikelyRasterFile(file, sourceFormat)) {
    throw new ConverterError('INVALID_FILE_TYPE', `Expected ${sourceFormat} file`);
  }
  if (file.size === 0) {
    throw new ConverterError('EMPTY_FILE', 'Image file is empty');
  }
  assertFileSizeLimit(file, MAX_IMAGE_FILE_BYTES);
  throwIfAborted(signal);

  onProgress?.({ phase: 'loading', current: 0, total: 1, percent: 15 });

  const decoded = await decodeRasterSource(file, signal, sourceFormat);
  const { width, height, drawSource } = decoded;

  onProgress?.({ phase: 'processing', current: 1, total: 1, percent: 60 });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: targetFormat !== 'jpg' });
  if (!ctx) {
    decoded.close();
    throw new ConverterError('CONVERSION_FAILED', 'Canvas 2D context unavailable');
  }

  if (targetFormat === 'jpg') {
    ctx.fillStyle = options.backgroundColor ?? '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.drawImage(drawSource, 0, 0, width, height);
  decoded.close();

  throwIfAborted(signal);
  onProgress?.({ phase: 'finalizing', current: 1, total: 1, percent: 85 });

  const targetMeta = FORMAT_META[targetFormat];
  const clampedQuality =
    targetFormat === 'png'
      ? undefined
      : Math.min(1, Math.max(0.1, options.quality ?? 0.92));

  let outputBlob = await canvasToBlob(canvas, targetMeta.mime, clampedQuality);

  if (targetFormat === 'avif' && outputBlob.type !== targetMeta.mime) {
    if (typeof ctx.getImageData !== 'function') {
      canvas.width = 0;
      canvas.height = 0;
      throw new ConverterError(
        'CONVERSION_FAILED',
        'Browser does not support native AVIF encoding',
      );
    }
    const imageData = ctx.getImageData(0, 0, width, height);
    const { encodeImageDataToAvifBlob } = await import('./avifEncoder');
    outputBlob = await encodeImageDataToAvifBlob(imageData, clampedQuality ?? 0.85);
  }

  // Release canvas memory
  canvas.width = 0;
  canvas.height = 0;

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
        width,
        height,
      },
    ],
    pageCount: 1,
  };
}
