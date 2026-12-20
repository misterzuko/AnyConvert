import { describe, expect, it, vi } from 'vitest';
import {
  clearConverterModuleCache,
  loadConverterModule,
} from '../registry';
import { MAX_IMAGE_FILE_BYTES } from '../shared/limits';
import { ConverterError } from '../types';
import { buildIcoBuffer } from './shared/icoEncoder';
import { convertRasterImage, isLikelyRasterFile } from './shared/imageConverter';
import { decodeTiffSource } from './shared/tiffDecoder';

describe('expanded image converters', () => {
  it('builds a valid PNG-in-ICO binary with ICONDIR header and 256px encoded as 0', () => {
    const png16 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]);
    const png256 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 3, 4, 5]);
    const ico = buildIcoBuffer([
      { size: 16, pngBytes: png16 },
      { size: 256, pngBytes: png256 },
    ]);

    const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);
    // ICONDIR header
    expect(view.getUint16(0, true)).toBe(0); // reserved
    expect(view.getUint16(2, true)).toBe(1); // type = icon
    expect(view.getUint16(4, true)).toBe(2); // count = 2

    // Entry 0 (16px)
    const entry0 = 6;
    expect(ico[entry0]).toBe(16);
    expect(ico[entry0 + 1]).toBe(16);
    expect(view.getUint16(entry0 + 4, true)).toBe(1);
    expect(view.getUint16(entry0 + 6, true)).toBe(32);
    expect(view.getUint32(entry0 + 8, true)).toBe(png16.length);
    const offset0 = view.getUint32(entry0 + 12, true);
    expect(offset0).toBe(6 + 32);
    expect(Array.from(ico.slice(offset0, offset0 + png16.length))).toEqual(
      Array.from(png16),
    );

    // Entry 1 (256px -> 0)
    const entry1 = 6 + 16;
    expect(ico[entry1]).toBe(0);
    expect(ico[entry1 + 1]).toBe(0);
    expect(view.getUint32(entry1 + 8, true)).toBe(png256.length);
    const offset1 = view.getUint32(entry1 + 12, true);
    expect(offset1).toBe(offset0 + png16.length);
    expect(Array.from(ico.slice(offset1, offset1 + png256.length))).toEqual(
      Array.from(png256),
    );
  });

  it('rejects empty ICO entry lists with CONVERSION_FAILED', () => {
    expect(() => buildIcoBuffer([])).toThrowError(ConverterError);
  });

  it('recognizes BMP, TIFF, and HEIC/HEIF file extensions and MIME types', () => {
    expect(
      isLikelyRasterFile(new File(['x'], 'photo.bmp', { type: '' }), 'bmp'),
    ).toBe(true);
    expect(
      isLikelyRasterFile(
        new File(['x'], 'scan.tif', { type: 'image/tiff' }),
        'tiff',
      ),
    ).toBe(true);
    expect(
      isLikelyRasterFile(new File(['x'], 'scan.tiff', { type: '' }), 'tiff'),
    ).toBe(true);
    expect(
      isLikelyRasterFile(new File(['x'], 'IMG_001.HEIC', { type: '' }), 'heic'),
    ).toBe(true);
    expect(
      isLikelyRasterFile(
        new File(['x'], 'IMG_002.heif', { type: 'image/heif' }),
        'heic',
      ),
    ).toBe(true);
    expect(
      isLikelyRasterFile(
        new File(['x'], 'wrong.png', { type: 'image/png' }),
        'heic',
      ),
    ).toBe(false);
  });

  it('throws CONVERSION_FAILED for malformed TIFF input', async () => {
    const corrupt = new File([new Uint8Array([1, 2, 3, 4])], 'bad.tiff', {
      type: 'image/tiff',
    });
    await expect(decodeTiffSource(corrupt)).rejects.toMatchObject({
      code: 'CONVERSION_FAILED',
    });
  });

  it('enforces file size limit and AbortSignal cancellation on HEIC conversion', async () => {
    const oversized = new File(['x'], 'huge.heic', { type: 'image/heic' });
    Object.defineProperty(oversized, 'size', {
      value: MAX_IMAGE_FILE_BYTES + 1,
    });
    await expect(
      convertRasterImage(oversized, 'heic', 'jpg'),
    ).rejects.toMatchObject({
      code: 'FILE_TOO_LARGE',
    });

    const controller = new AbortController();
    controller.abort();
    const valid = new File([new Uint8Array([0, 1, 2])], 'photo.heic', {
      type: 'image/heic',
    });
    await expect(
      convertRasterImage(
        valid,
        'heic',
        'jpg',
        {},
        vi.fn(),
        controller.signal,
      ),
    ).rejects.toMatchObject({
      code: 'CANCELLED',
    });
  });

  it('loads all 20 newly registered image and SVG modules cleanly via lazy registry', async () => {
    clearConverterModuleCache();
    const newIds = [
      'webp-to-avif',
      'webp-to-pdf',
      'svg-to-avif',
      'svg-to-pdf',
      'png-to-ico',
      'jpg-to-ico',
      'webp-to-ico',
      'svg-to-ico',
      'bmp-to-png',
      'bmp-to-jpg',
      'bmp-to-webp',
      'bmp-to-pdf',
      'tiff-to-png',
      'tiff-to-jpg',
      'tiff-to-webp',
      'tiff-to-pdf',
      'heic-to-jpg',
      'heic-to-png',
      'heic-to-webp',
      'heic-to-pdf',
    ] as const;

    for (const id of newIds) {
      const mod = await loadConverterModule(id);
      expect(mod).not.toBeNull();
      expect(mod?.id).toBe(id);
    }
  });

  it('uses heicTo type: bitmap fast path when createImageBitmap is available', async () => {
    const mockClose = vi.fn();
    const mockBitmap = {
      width: 640,
      height: 480,
      close: mockClose,
    } as unknown as ImageBitmap;

    const heicToMock = vi.fn(async ({ type }: { type: string }) => {
      if (type === 'bitmap') return mockBitmap;
      throw new Error('Should not fall back to PNG');
    });

    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockRejectedValue(new Error('No native HEIC')),
    );
    vi.doMock('heic-to', () => ({ heicTo: heicToMock }));

    try {
      const { decodeHeicSource } = await import('./shared/heicDecoder');
      const file = new File([new Uint8Array([1, 2, 3])], 'photo.heic', {
        type: 'image/heic',
      });
      const decoded = await decodeHeicSource(file);

      expect(decoded.width).toBe(640);
      expect(decoded.height).toBe(480);
      expect(decoded.drawSource).toBe(mockBitmap);
      expect(heicToMock).toHaveBeenCalledTimes(1);
      expect(heicToMock).toHaveBeenCalledWith({
        blob: file,
        type: 'bitmap',
      });

      decoded.close();
      expect(mockClose).toHaveBeenCalledTimes(1);
    } finally {
      vi.doUnmock('heic-to');
      vi.unstubAllGlobals();
    }
  });

  it('falls back to heicTo image/png when type: bitmap fails', async () => {
    const pngBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], {
      type: 'image/png',
    });
    const fallbackBitmap = {
      width: 320,
      height: 240,
      close: vi.fn(),
    } as unknown as ImageBitmap;

    const heicToMock = vi.fn(async ({ type }: { type: string }) => {
      if (type === 'bitmap') throw new Error('ImageBitmap unsupported');
      if (type === 'image/png') return pngBlob;
      throw new Error(`Unexpected type ${type}`);
    });

    const createImageBitmapMock = vi.fn(async (source: Blob) => {
      if (source === pngBlob) return fallbackBitmap;
      throw new Error('No native HEIC');
    });

    vi.stubGlobal('createImageBitmap', createImageBitmapMock);
    vi.doMock('heic-to', () => ({ heicTo: heicToMock }));

    try {
      const { decodeHeicSource } = await import('./shared/heicDecoder');
      const file = new File([new Uint8Array([1, 2, 3])], 'photo.heic', {
        type: 'image/heic',
      });
      const decoded = await decodeHeicSource(file);

      expect(decoded.width).toBe(320);
      expect(decoded.height).toBe(240);
      expect(heicToMock).toHaveBeenNthCalledWith(1, {
        blob: file,
        type: 'bitmap',
      });
      expect(heicToMock).toHaveBeenNthCalledWith(2, {
        blob: file,
        type: 'image/png',
      });
      decoded.close();
    } finally {
      vi.doUnmock('heic-to');
      vi.unstubAllGlobals();
    }
  });
});
