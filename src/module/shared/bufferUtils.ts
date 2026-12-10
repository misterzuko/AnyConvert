import { zlibSync } from 'fflate';
import {
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  scale,
  translate,
  type PDFDocument,
  type PDFPage,
} from 'pdf-lib';
import type { ConversionProgress, ProgressCallback } from '../types';

/**
 * Return the underlying `ArrayBuffer` zero-copy when `bytes` spans the entire
 * standalone `ArrayBuffer`; otherwise copy only the active slice.
 */
export function toOwnedArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  return bytes.slice().buffer;
}

/**
 * Construct a `Blob` from a `Uint8Array` without duplicating the full buffer
 * when it already owns its `ArrayBuffer`.
 */
export function bytesToBlob(bytes: Uint8Array, type: string): Blob {
  return new Blob([toOwnedArrayBuffer(bytes)], { type });
}

/**
 * Throttle high-frequency progress callbacks (e.g., per-entry archive loops)
 * while always forwarding phase changes, start (0%), and completion (100%).
 */
export function createThrottledProgress(
  onProgress?: ProgressCallback,
  minIntervalMs = 60,
): ProgressCallback | undefined {
  if (!onProgress) return undefined;
  let lastEmitTime = -Infinity;
  let lastPhase: ConversionProgress['phase'] | null = null;
  let lastPercent = -1;

  return (progress: ConversionProgress) => {
    const now =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    const isBoundary =
      progress.phase !== lastPhase ||
      progress.percent >= 100 ||
      progress.percent <= 0 ||
      (progress.total > 0 && progress.current >= progress.total);

    if (
      isBoundary ||
      (now - lastEmitTime >= minIntervalMs && progress.percent !== lastPercent)
    ) {
      lastEmitTime = now;
      lastPhase = progress.phase;
      lastPercent = progress.percent;
      onProgress(progress);
    }
  };
}

/**
 * Compress raw bytes into an RFC 1950 zlib stream (`/FlateDecode` compatible).
 * Uses the native browser `CompressionStream('deflate')` off-main-thread when
 * available, falling back to `fflate.zlibSync` (level 1).
 */
export async function compressZlib(rawBytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([toOwnedArrayBuffer(rawBytes)])
        .stream()
        .pipeThrough(new CompressionStream('deflate'));
      const compressed = await new Response(stream).arrayBuffer();
      return new Uint8Array(compressed);
    } catch {
      // Fallback to fflate below if runtime rejects 'deflate'
    }
  }
  return zlibSync(rawBytes, { level: 1 });
}

/**
 * Embed a pre-compressed `/FlateDecode` image XObject (`DeviceRGB` or
 * `DeviceGray`) directly into a `pdf-lib` document and draw it on `page`,
 * bypassing `pdfDoc.embedPng` (which runs pure-JS UPNG decode + pako deflate).
 */
export function drawFlateImageOnPdfPage(
  pdfDoc: PDFDocument,
  page: PDFPage,
  compressedBytes: Uint8Array,
  imageWidth: number,
  imageHeight: number,
  colorSpace: 'DeviceRGB' | 'DeviceGray',
  rect: { x: number; y: number; width: number; height: number },
): void {
  const xObject = pdfDoc.context.stream(compressedBytes, {
    Type: 'XObject',
    Subtype: 'Image',
    BitsPerComponent: 8,
    Width: imageWidth,
    Height: imageHeight,
    ColorSpace: colorSpace,
    Filter: 'FlateDecode',
  });
  const ref = pdfDoc.context.register(xObject);
  const xObjectKey = page.node.newXObject('Image', ref);
  page.pushOperators(
    pushGraphicsState(),
    translate(rect.x, rect.y),
    scale(rect.width, rect.height),
    drawObject(xObjectKey),
    popGraphicsState(),
  );
}
