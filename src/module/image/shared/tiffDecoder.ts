import { readBlobAsArrayBuffer } from '../../shared/fileReaderUtils';
import { throwIfAborted } from '../../shared/yieldToMain';
import { ConverterError } from '../../types';
import type { DecodedRasterSource } from './imageConverter';

/**
 * Lazily decode the first IFD/page of a TIFF file into an HTMLCanvasElement
 * using pure-JS `utif2` so conversion works in browsers without native TIFF
 * decoding support (Chrome, Firefox, Android).
 */
export async function decodeTiffSource(
  file: File,
  signal?: AbortSignal,
): Promise<DecodedRasterSource> {
  const buffer = await readBlobAsArrayBuffer(file);
  throwIfAborted(signal);

  const utifModule = await import('utif2');
  const UTIF =
    (utifModule as unknown as { default?: typeof utifModule }).default ??
    utifModule;
  throwIfAborted(signal);

  let ifds;
  try {
    ifds = UTIF.decode(buffer);
  } catch {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Failed to parse TIFF header',
    );
  }

  if (!ifds || ifds.length === 0) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'TIFF file contains no readable image pages',
    );
  }

  const firstPage = ifds[0];
  let rgba: Uint8Array;
  try {
    UTIF.decodeImage(buffer, firstPage);
    rgba = UTIF.toRGBA8(firstPage);
  } catch {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Failed to decode TIFF pixel data',
    );
  }

  throwIfAborted(signal);

  const width = firstPage.width;
  const height = firstPage.height;
  if (!width || !height || width <= 0 || height <= 0 || rgba.length === 0) {
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Decoded TIFF image has invalid dimensions',
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    throw new ConverterError(
      'CONVERSION_FAILED',
      'Canvas 2D context unavailable',
    );
  }

  const clamped = new Uint8ClampedArray(rgba.length);
  clamped.set(rgba);
  const imageData = new ImageData(clamped, width, height);
  ctx.putImageData(imageData, 0, 0);

  return {
    width,
    height,
    drawSource: canvas,
    close: () => {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
