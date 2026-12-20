import { throwIfAborted } from '../../shared/yieldToMain';
import { ConverterError } from '../../types';
import type { DecodedRasterSource } from './imageConverter';

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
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

async function decodeNativeBlob(
  blob: Blob,
  signal?: AbortSignal,
): Promise<DecodedRasterSource> {
  let width = 0;
  let height = 0;
  let drawSource: CanvasImageSource;
  let bitmapToClose: ImageBitmap | null = null;

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      width = bitmap.width;
      height = bitmap.height;
      drawSource = bitmap;
      bitmapToClose = bitmap;
    } catch {
      const img = await loadImageFromBlob(blob);
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      drawSource = img;
    }
  } else {
    const img = await loadImageFromBlob(blob);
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

/**
 * Decode a HEIC/HEIF file locally.
 * Attempts native browser decoding first (zero WASM download on Safari/iOS),
 * then falls back to lazy-loading `heic-to` (client-side WASM libheif decoder).
 */
export async function decodeHeicSource(
  file: File,
  signal?: AbortSignal,
): Promise<DecodedRasterSource> {
  throwIfAborted(signal);

  // Fast path for browsers with native HEIC decoding (e.g., Safari/iOS)
  try {
    return await decodeNativeBlob(file, signal);
  } catch (nativeErr) {
    if (signal?.aborted || (nativeErr instanceof ConverterError && nativeErr.code === 'CANCELLED')) {
      throw nativeErr;
    }
  }

  throwIfAborted(signal);

  // Fallback path: lazy-load WASM decoder only when needed
  let decodedBlob: Blob;
  try {
    const { heicTo } = await import('heic-to');
    throwIfAborted(signal);
    decodedBlob = await heicTo({
      blob: file,
      type: 'image/png',
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof ConverterError && err.code === 'CANCELLED')) {
      throw err;
    }
    throw new ConverterError(
      'CONVERSION_FAILED',
      err instanceof Error && err.message
        ? `Failed to decode HEIC image: ${err.message}`
        : 'Failed to decode HEIC image',
    );
  }

  throwIfAborted(signal);
  return decodeNativeBlob(decodedBlob, signal);
}
