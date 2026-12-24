import avifEncWasmUrl from '@jsquash/avif/codec/enc/avif_enc.wasm?url';
import { defaultOptions } from '@jsquash/avif/meta.js';
import { ConverterError } from '../../types';

interface AvifEncModule {
  encode: (
    data: Uint8Array,
    width: number,
    height: number,
    options: Record<string, unknown>,
  ) => Uint8Array | null;
}

let cachedModulePromise: Promise<AvifEncModule> | null = null;

async function getAvifEncoder(): Promise<AvifEncModule> {
  if (!cachedModulePromise) {
    cachedModulePromise = (async () => {
      const [encMod, wasmRes] = await Promise.all([
        import('@jsquash/avif/codec/enc/avif_enc.js'),
        fetch(avifEncWasmUrl),
      ]);
      if (!wasmRes.ok) {
        throw new ConverterError('CONVERSION_FAILED', 'Failed to load AVIF encoder WASM');
      }
      const wasmBinary = await wasmRes.arrayBuffer();
      const factory = (encMod.default ?? encMod) as unknown as (
        opts?: Record<string, unknown>,
      ) => Promise<AvifEncModule>;
      return factory({
        wasmBinary,
        locateFile: (filePath: string) =>
          filePath.endsWith('.wasm') ? avifEncWasmUrl : filePath,
      });
    })();
  }
  return cachedModulePromise;
}

export async function encodeImageDataToAvifBlob(
  imageData: ImageData,
  quality = 0.85,
): Promise<Blob> {
  const encoder = await getAvifEncoder();
  const clampedQ = Math.round(Math.min(100, Math.max(10, quality * 100)));
  const encoded = encoder.encode(
    new Uint8Array(imageData.data.buffer),
    imageData.width,
    imageData.height,
    {
      ...defaultOptions,
      quality: clampedQ,
      qualityAlpha: -1,
      speed: 8,
    },
  );
  if (!encoded) {
    throw new ConverterError('CONVERSION_FAILED', 'AVIF WASM encoding failed');
  }
  return new Blob([encoded.slice().buffer], { type: 'image/avif' });
}
