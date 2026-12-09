import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/useI18n';
import { ConverterError } from '../types';
import {
  avifToJpgModule,
  avifToPngModule,
  avifToWebpModule,
  jpgToAvifModule,
  jpgToPngModule,
  jpgToWebpModule,
  pngToAvifModule,
  pngToJpgModule,
  pngToWebpModule,
  webpToJpgModule,
  webpToPngModule,
} from './index';
import { svgToJpgModule, svgToPngModule, svgToWebpModule } from '../svg';
import { normalizeSvgDocument } from '../svg/shared/svgConverter';

describe('Raster Image (JPG/PNG/WEBP/AVIF) & SVG converters', () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalImage = globalThis.Image;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalToBlob = HTMLCanvasElement.prototype.toBlob;

  beforeEach(() => {
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 320,
      height: 180,
      close: vi.fn(),
    }) as unknown as typeof createImageBitmap;

    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    HTMLCanvasElement.prototype.toBlob = vi.fn(function (
      this: HTMLCanvasElement,
      cb: BlobCallback,
      type?: string,
    ) {
      cb(new Blob(['encoded-image-bytes'], { type: type ?? 'image/png' }));
    }) as unknown as typeof HTMLCanvasElement.prototype.toBlob;

    // Mock Image onload for SVG rasterization in jsdom
    class MockImage {
      naturalWidth = 200;
      naturalHeight = 100;
      width = 200;
      height = 100;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => {
          this.onload?.();
        });
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;
  });

  afterEach(() => {
    globalThis.createImageBitmap = originalCreateImageBitmap;
    globalThis.Image = originalImage;
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    HTMLCanvasElement.prototype.toBlob = originalToBlob;
    vi.restoreAllMocks();
  });

  it('converts across all raster pairs including AVIF to JPG, PNG, and WEBP', async () => {
    const cases = [
      {
        mod: jpgToPngModule,
        file: new File(['jpg'], 'photo.jpg', { type: 'image/jpeg' }),
        expectedName: 'photo.png',
        expectedMime: 'image/png',
      },
      {
        mod: jpgToWebpModule,
        file: new File(['jpg'], 'photo.jpeg', { type: 'image/jpeg' }),
        expectedName: 'photo.webp',
        expectedMime: 'image/webp',
      },
      {
        mod: jpgToAvifModule,
        file: new File(['jpg'], 'photo.jpeg', { type: 'image/jpeg' }),
        expectedName: 'photo.avif',
        expectedMime: 'image/avif',
      },
      {
        mod: pngToJpgModule,
        file: new File(['png'], 'logo.png', { type: 'image/png' }),
        expectedName: 'logo.jpg',
        expectedMime: 'image/jpeg',
      },
      {
        mod: pngToWebpModule,
        file: new File(['png'], 'logo.png', { type: 'image/png' }),
        expectedName: 'logo.webp',
        expectedMime: 'image/webp',
      },
      {
        mod: pngToAvifModule,
        file: new File(['png'], 'logo.png', { type: 'image/png' }),
        expectedName: 'logo.avif',
        expectedMime: 'image/avif',
      },
      {
        mod: webpToJpgModule,
        file: new File(['webp'], 'banner.webp', { type: 'image/webp' }),
        expectedName: 'banner.jpg',
        expectedMime: 'image/jpeg',
      },
      {
        mod: webpToPngModule,
        file: new File(['webp'], 'banner.webp', { type: 'image/webp' }),
        expectedName: 'banner.png',
        expectedMime: 'image/png',
      },
      {
        mod: avifToJpgModule,
        file: new File(['avif'], 'hero.avif', { type: 'image/avif' }),
        expectedName: 'hero.jpg',
        expectedMime: 'image/jpeg',
      },
      {
        mod: avifToPngModule,
        file: new File(['avif'], 'hero.avif', { type: 'image/avif' }),
        expectedName: 'hero.png',
        expectedMime: 'image/png',
      },
      {
        mod: avifToWebpModule,
        file: new File(['avif'], 'hero.avif', { type: 'image/avif' }),
        expectedName: 'hero.webp',
        expectedMime: 'image/webp',
      },
    ];

    for (const item of cases) {
      const res = await item.mod.convert(item.file, { quality: 0.9 });
      expect(res.artifacts).toHaveLength(1);
      expect(res.artifacts[0].fileName).toBe(item.expectedName);
      expect(res.artifacts[0].mimeType).toBe(item.expectedMime);
      expect(res.artifacts[0].width).toBe(320);
      expect(res.artifacts[0].height).toBe(180);
    }
  });

  it('validates AVIF inputs and renders background & quality options in AVIF to JPG UI', async () => {
    const wrongFile = new File(['png'], 'image.png', { type: 'image/png' });
    await expect(avifToPngModule.convert(wrongFile)).rejects.toBeInstanceOf(
      ConverterError,
    );
    await expect(
      avifToWebpModule.convert(new File([], 'empty.avif', { type: 'image/avif' })),
    ).rejects.toMatchObject({ code: 'EMPTY_FILE' });

    const AvifToJpgView = avifToJpgModule.View;
    render(
      <I18nProvider initialLocale="en">
        <AvifToJpgView />
      </I18nProvider>,
    );

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    expect(input.accept).toBe('.avif,image/avif');

    const avifFile = new File(['avif-bytes'], 'portrait.avif', {
      type: 'image/avif',
    });
    fireEvent.change(input, { target: { files: [avifFile] } });

    expect(screen.getByText('Background color')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Black' }));
    fireEvent.click(screen.getByTestId('convert-action-button'));

    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });

    expect(screen.getByText('portrait.jpg')).toBeTruthy();
  });

  it('normalizes SVG dimensions from viewBox and converts SVG to PNG, JPG, and WEBP', async () => {
    const svgRaw = '<svg viewBox="0 0 120 80"><circle cx="40" cy="40" r="30"/></svg>';
    const normalized = normalizeSvgDocument(svgRaw);
    expect(normalized.width).toBe(120);
    expect(normalized.height).toBe(80);
    expect(normalized.svgText).toContain('xmlns="http://www.w3.org/2000/svg"');

    const svgFile = new File([svgRaw], 'icon.svg', { type: 'image/svg+xml' });

    const pngRes = await svgToPngModule.convert(svgFile, { scale: 2 });
    expect(pngRes.artifacts[0].fileName).toBe('icon.png');
    expect(pngRes.artifacts[0].mimeType).toBe('image/png');
    expect(pngRes.artifacts[0].width).toBe(240);
    expect(pngRes.artifacts[0].height).toBe(160);

    const jpgRes = await svgToJpgModule.convert(svgFile, { scale: 3, quality: 0.85 });
    expect(jpgRes.artifacts[0].fileName).toBe('icon.jpg');
    expect(jpgRes.artifacts[0].mimeType).toBe('image/jpeg');
    expect(jpgRes.artifacts[0].width).toBe(360);
    expect(jpgRes.artifacts[0].height).toBe(240);

    const webpRes = await svgToWebpModule.convert(svgFile, { scale: 1 });
    expect(webpRes.artifacts[0].fileName).toBe('icon.webp');
    expect(webpRes.artifacts[0].mimeType).toBe('image/webp');
    expect(webpRes.artifacts[0].width).toBe(120);
    expect(webpRes.artifacts[0].height).toBe(80);
  });

  it('renders quality option in PNG to AVIF UI and rejects silent PNG fallback when browser lacks AVIF encode', async () => {
    const PngToAvifView = pngToAvifModule.View;
    const { unmount } = render(
      <I18nProvider initialLocale="id">
        <PngToAvifView />
      </I18nProvider>,
    );

    const pngFile = new File(['png'], 'banner.png', { type: 'image/png' });
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [pngFile] },
    });

    expect(screen.getByText('92%')).toBeTruthy();
    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('banner.avif')).toBeTruthy();
    unmount();

    HTMLCanvasElement.prototype.toBlob = vi.fn(function (
      this: HTMLCanvasElement,
      cb: BlobCallback,
    ) {
      // Simulate browsers where canvas.toBlob('image/avif') silently falls back to image/png
      cb(new Blob(['png-fallback'], { type: 'image/png' }));
    }) as unknown as typeof HTMLCanvasElement.prototype.toBlob;

    await expect(
      jpgToAvifModule.convert(
        new File(['jpg'], 'photo.jpg', { type: 'image/jpeg' }),
      ),
    ).rejects.toMatchObject({ code: 'CONVERSION_FAILED' });
  });
});
