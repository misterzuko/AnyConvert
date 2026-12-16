import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/useI18n';
import { readBlobAsArrayBuffer } from '../shared/fileReaderUtils';
import { ConverterError } from '../types';
import { avifToPdfModule, jpgToPdfModule, pngToPdfModule } from './index';
import { convertImagesToPdf } from './shared/imageToPdf';
import { applyBwScannerFilter } from './shared/scannerFilter';

// Valid 1x1 white PNG
const TINY_PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
  0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00,
  0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

// Valid 1x1 white JPEG (267 bytes)
const TINY_JPEG_BYTES = Uint8Array.from(
  atob(
    '/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKpAB//Z',
  ),
  (c) => c.charCodeAt(0),
);

describe('B&W Scanner filter & JPG/PNG to PDF converters', () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalToBlob = HTMLCanvasElement.prototype.toBlob;

  let getImageDataSpy: ReturnType<typeof vi.fn>;
  let putImageDataSpy: ReturnType<typeof vi.fn>;
  let encodedMimes: string[];
  let mockDimensions: { width: number; height: number };

  beforeEach(() => {
    encodedMimes = [];
    mockDimensions = { width: 800, height: 400 };

    globalThis.createImageBitmap = vi.fn(async () => ({
      width: mockDimensions.width,
      height: mockDimensions.height,
      close: vi.fn(),
    })) as unknown as typeof createImageBitmap;

    getImageDataSpy = vi.fn((_x: number, _y: number, w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4).fill(240),
    }));
    putImageDataSpy = vi.fn();

    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: getImageDataSpy,
      putImageData: putImageDataSpy,
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    HTMLCanvasElement.prototype.toBlob = vi.fn(function (
      this: HTMLCanvasElement,
      cb: BlobCallback,
      type?: string,
    ) {
      const mime = type ?? 'image/png';
      encodedMimes.push(mime);
      const bytes = mime === 'image/jpeg' ? TINY_JPEG_BYTES : TINY_PNG_BYTES;
      cb(new Blob([bytes], { type: mime }));
    }) as unknown as typeof HTMLCanvasElement.prototype.toBlob;
  });

  afterEach(() => {
    globalThis.createImageBitmap = originalCreateImageBitmap;
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    HTMLCanvasElement.prototype.toBlob = originalToBlob;
    vi.restoreAllMocks();
  });

  it('normalizes uneven shadowed paper to white and dark ink to black in applyBwScannerFilter', () => {
    const width = 64;
    const height = 32;
    const data = new Uint8ClampedArray(width * height * 4);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        // Left half shadowed warm paper, right half bright paper
        const isShadowed = x < width / 2;
        const isInk = y >= 12 && y <= 18 && x % 8 >= 2 && x % 8 <= 4;

        if (isInk) {
          data[idx] = isShadowed ? 45 : 60;
          data[idx + 1] = isShadowed ? 45 : 60;
          data[idx + 2] = isShadowed ? 55 : 65;
        } else {
          data[idx] = isShadowed ? 165 : 245;
          data[idx + 1] = isShadowed ? 160 : 245;
          data[idx + 2] = isShadowed ? 150 : 242;
        }
        data[idx + 3] = 255;
      }
    }

    // Also include a transparent pixel to ensure alpha composites over white
    data[3] = 0;

    applyBwScannerFilter(data, width, height);

    // Every pixel must be monochrome (R === G === B) with full opacity
    for (let i = 0; i < width * height; i++) {
      const idx = i * 4;
      expect(data[idx]).toBe(data[idx + 1]);
      expect(data[idx + 1]).toBe(data[idx + 2]);
      expect(data[idx + 3]).toBe(255);
    }

    // Transparent corner -> pure white
    expect(data[0]).toBe(255);

    // Shadowed paper sample -> pure white
    const shadowPaperIdx = (4 * width + 10) * 4;
    expect(data[shadowPaperIdx]).toBe(255);

    // Bright paper sample -> pure white
    const brightPaperIdx = (4 * width + 50) * 4;
    expect(data[brightPaperIdx]).toBe(255);

    // Ink in shadowed region -> pure black
    const shadowInkIdx = (15 * width + 3) * 4;
    expect(data[shadowInkIdx]).toBe(0);

    // Ink in bright region -> pure black
    const brightInkIdx = (15 * width + 51) * 4;
    expect(data[brightInkIdx]).toBe(0);
  });

  it('converts JPG to PDF in normal and bw-scanner modes with valid PDF output', async () => {
    const jpgFile = new File(['jpg-data'], 'receipt.jpg', {
      type: 'image/jpeg',
    });

    const normalRes = await jpgToPdfModule.convert(jpgFile, {
      colorMode: 'normal',
      pageSize: 'auto',
    });
    expect(normalRes.pageCount).toBe(1);
    expect(normalRes.artifacts[0].fileName).toBe('receipt.pdf');
    expect(normalRes.artifacts[0].mimeType).toBe('application/pdf');
    expect(encodedMimes).toEqual(['image/jpeg']);
    expect(getImageDataSpy).not.toHaveBeenCalled();

    const normalPdf = await PDFDocument.load(
      await readBlobAsArrayBuffer(normalRes.artifacts[0].blob),
    );
    expect(normalPdf.getPageCount()).toBe(1);
    const autoPage = normalPdf.getPage(0).getSize();
    expect(autoPage.width).toBeCloseTo(600, 1);
    expect(autoPage.height).toBeCloseTo(300, 1);

    encodedMimes = [];
    const scanRes = await jpgToPdfModule.convert(jpgFile, {
      colorMode: 'bw-scanner',
      pageSize: 'a4',
    });
    expect(getImageDataSpy).toHaveBeenCalledTimes(1);
    // B&W scanner embeds 1-channel DeviceGray directly via FlateDecode (skipping putImageData + PNG encode)
    expect(putImageDataSpy).not.toHaveBeenCalled();
    expect(encodedMimes).toEqual([]);

    const scanPdfBytes = new Uint8Array(
      await readBlobAsArrayBuffer(scanRes.artifacts[0].blob),
    );
    const scanPdfAscii = new TextDecoder('latin1').decode(scanPdfBytes);
    expect(scanPdfAscii).toContain('/DeviceGray');
    expect(scanPdfAscii).toContain('/FlateDecode');

    const scanPdf = await PDFDocument.load(scanPdfBytes);
    const a4Landscape = scanPdf.getPage(0).getSize();
    expect(a4Landscape.width).toBeCloseTo(841.89, 1);
    expect(a4Landscape.height).toBeCloseTo(595.28, 1);
  });

  it('directly embeds valid upright JPEGs without canvas decode/re-encode and falls back when EXIF rotated', async () => {
    const validJpgFile = new File([TINY_JPEG_BYTES], 'photo.jpg', {
      type: 'image/jpeg',
    });

    const directRes = await jpgToPdfModule.convert(validJpgFile, {
      colorMode: 'normal',
      pageSize: 'auto',
    });
    expect(directRes.pageCount).toBe(1);
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();
    expect(encodedMimes).toEqual([]);

    const directPdf = await PDFDocument.load(
      await readBlobAsArrayBuffer(directRes.artifacts[0].blob),
    );
    expect(directPdf.getPageCount()).toBe(1);

    // Inject an EXIF APP1 segment with Orientation = 6 (90° CW) after SOI (0xFF 0xD8)
    const exifSegment = Uint8Array.from([
      0xff, 0xe1, 0x00, 0x22, // APP1 marker + length (34 bytes)
      0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
      0x49, 0x49, 0x2a, 0x00, // Little-endian TIFF + magic 42
      0x08, 0x00, 0x00, 0x00, // IFD0 offset = 8
      0x01, 0x00, // 1 entry
      0x12, 0x01, // Tag 0x0112 (Orientation)
      0x03, 0x00, // Type SHORT
      0x01, 0x00, 0x00, 0x00, // Count 1
      0x06, 0x00, 0x00, 0x00, // Value = 6 (rotated)
      0x00, 0x00, 0x00, 0x00, // Next IFD = 0
    ]);
    const rotatedBytes = new Uint8Array(
      TINY_JPEG_BYTES.length + exifSegment.length,
    );
    rotatedBytes.set(TINY_JPEG_BYTES.subarray(0, 2), 0);
    rotatedBytes.set(exifSegment, 2);
    rotatedBytes.set(TINY_JPEG_BYTES.subarray(2), 2 + exifSegment.length);

    const rotatedFile = new File([rotatedBytes], 'rotated.jpg', {
      type: 'image/jpeg',
    });
    await jpgToPdfModule.convert(rotatedFile, {
      colorMode: 'normal',
      pageSize: 'auto',
    });
    expect(globalThis.createImageBitmap).toHaveBeenCalledTimes(1);
    expect(encodedMimes).toEqual(['image/jpeg']);
  });

  it('converts PNG to PDF and respects portrait A4 / Letter and input validation', async () => {
    mockDimensions = { width: 400, height: 800 };
    const pngFile = new File(['png-data'], 'scan-note.png', {
      type: 'image/png',
    });

    const res = await pngToPdfModule.convert(pngFile, {
      colorMode: 'normal',
      pageSize: 'letter',
    });
    expect(res.artifacts[0].fileName).toBe('scan-note.pdf');
    // PNG normal embeds opaque DeviceRGB directly via FlateDecode without canvas.toBlob PNG round-trip
    expect(encodedMimes).toEqual([]);
    expect(getImageDataSpy).toHaveBeenCalledTimes(1);

    const pdfBytes = new Uint8Array(
      await readBlobAsArrayBuffer(res.artifacts[0].blob),
    );
    const pdfAscii = new TextDecoder('latin1').decode(pdfBytes);
    expect(pdfAscii).toContain('/DeviceRGB');
    expect(pdfAscii).toContain('/FlateDecode');

    const pdf = await PDFDocument.load(pdfBytes);
    const pageSize = pdf.getPage(0).getSize();
    expect(pageSize.width).toBeCloseTo(612, 1);
    expect(pageSize.height).toBeCloseTo(792, 1);

    const wrongFile = new File(['text'], 'notes.txt', { type: 'text/plain' });
    await expect(pngToPdfModule.convert(wrongFile)).rejects.toBeInstanceOf(
      ConverterError,
    );
    await expect(
      jpgToPdfModule.convert(
        new File([], 'empty.jpg', { type: 'image/jpeg' }),
      ),
    ).rejects.toMatchObject({ code: 'EMPTY_FILE' });
  });

  it('renders Document style (Normal vs B&W Scanner) options and converts via UI', async () => {
    const JpgToPdfView = jpgToPdfModule.View;
    render(
      <I18nProvider initialLocale="id">
        <JpgToPdfView />
      </I18nProvider>,
    );

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    const jpgFile = new File(['jpg-data'], 'ktp.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [jpgFile] } });

    const normalBtn = screen.getByRole('button', { name: 'Normal' });
    const scannerBtn = screen.getByRole('button', {
      name: 'Scanner Hitam Putih',
    });

    expect(normalBtn.getAttribute('aria-pressed')).toBe('true');
    expect(scannerBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(scannerBtn);
    expect(scannerBtn.getAttribute('aria-pressed')).toBe('true');
    expect(normalBtn.getAttribute('aria-pressed')).toBe('false');
    expect(
      screen.getByText(/Tampilan scan hitam putih kontras tinggi/i),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'A4' }));
    fireEvent.click(screen.getByTestId('convert-action-button'));

    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });

    expect(screen.getByText('ktp.pdf')).toBeTruthy();
    expect(getImageDataSpy).toHaveBeenCalledTimes(1);
    expect(putImageDataSpy).not.toHaveBeenCalled();
  });

  it('merges multiple JPG/PNG images into a single multi-page PDF with per-page scanner filter', async () => {
    const dimsSequence = [
      { width: 800, height: 400 },
      { width: 400, height: 800 },
      { width: 600, height: 600 },
    ];
    let callIdx = 0;
    globalThis.createImageBitmap = vi.fn(async () => {
      const dims = dimsSequence[callIdx++] ?? { width: 600, height: 600 };
      return {
        width: dims.width,
        height: dims.height,
        close: vi.fn(),
      };
    }) as unknown as typeof createImageBitmap;

    const files = [
      new File(['p1'], 'hal1.png', { type: 'image/png' }),
      new File(['p2'], 'hal2.png', { type: 'image/png' }),
      new File(['p3'], 'hal3.png', { type: 'image/png' }),
    ];

    const res = await convertImagesToPdf(files, 'png', {
      colorMode: 'bw-scanner',
      pageSize: 'a4',
    });

    expect(res.pageCount).toBe(3);
    expect(res.artifacts).toHaveLength(1);
    expect(res.artifacts[0].fileName).toBe('hal1.pdf');
    expect(getImageDataSpy).toHaveBeenCalledTimes(3);
    expect(putImageDataSpy).not.toHaveBeenCalled();

    const pdf = await PDFDocument.load(
      await readBlobAsArrayBuffer(res.artifacts[0].blob),
    );
    expect(pdf.getPageCount()).toBe(3);
    // Page 1 landscape A4, Page 2 portrait A4
    expect(pdf.getPage(0).getSize().width).toBeCloseTo(841.89, 1);
    expect(pdf.getPage(1).getSize().width).toBeCloseTo(595.28, 1);

    const separateRes = await convertImagesToPdf(files, 'png', {
      colorMode: 'normal',
      pageSize: 'auto',
      merge: false,
    });
    expect(separateRes.artifacts).toHaveLength(3);
    expect(separateRes.artifacts.map((a) => a.fileName)).toEqual([
      'hal1.pdf',
      'hal2.pdf',
      'hal3.pdf',
    ]);
    expect(separateRes.zipFileName).toBe('hal1_batch_pdf.zip');
  });

  it('supports adding, reordering, and removing multiple images in PNG to PDF UI', async () => {
    const PngToPdfView = pngToPdfModule.View;
    render(
      <I18nProvider initialLocale="id">
        <PngToPdfView />
      </I18nProvider>,
    );

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    expect(input.multiple).toBe(true);

    const fileA = new File(['a'], 'a.png', { type: 'image/png' });
    const fileB = new File(['b'], 'b.png', { type: 'image/png' });
    const fileC = new File(['c'], 'c.png', { type: 'image/png' });

    fireEvent.change(input, { target: { files: [fileA, fileB] } });
    expect(screen.getByTestId('selected-files-list')).toBeTruthy();
    expect(screen.getAllByTestId('selected-file-item')).toHaveLength(2);

    // Append a 3rd file via Add Files button
    fireEvent.click(screen.getByTestId('add-files-button'));
    fireEvent.change(input, { target: { files: [fileC] } });
    expect(screen.getAllByTestId('selected-file-item')).toHaveLength(3);

    // Move page 2 (b.png) up so order becomes [b.png, a.png, c.png]
    fireEvent.click(screen.getByLabelText('Geser halaman 2 ke atas'));
    const itemsAfterMove = screen.getAllByTestId('selected-file-item');
    expect(itemsAfterMove[0].textContent).toContain('b.png');
    expect(itemsAfterMove[1].textContent).toContain('a.png');

    // Remove a.png -> 2 files remain: [b.png, c.png]
    fireEvent.click(screen.getByLabelText('Hapus a.png'));
    expect(screen.getAllByTestId('selected-file-item')).toHaveLength(2);

    fireEvent.click(screen.getByTestId('convert-action-button'));
    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });

    // Output filename comes from first remaining file (b.pdf) with 2 pages
    expect(screen.getByText('b.pdf')).toBeTruthy();
    expect(screen.getByText(/2 halaman/)).toBeTruthy();
  });

  it('converts single and multiple AVIF images into PDF with normal and bw-scanner modes and UI', async () => {
    const avifFile = new File(['avif-data'], 'photo.avif', {
      type: 'image/avif',
    });

    const singleRes = await avifToPdfModule.convert(avifFile, {
      colorMode: 'normal',
      pageSize: 'a4',
    });
    expect(singleRes.pageCount).toBe(1);
    expect(singleRes.artifacts[0].fileName).toBe('photo.pdf');
    expect(singleRes.artifacts[0].mimeType).toBe('application/pdf');
    // Opaque AVIF normal mode encodes as high-quality JPEG for fast /DCTDecode embedding
    expect(encodedMimes).toEqual(['image/jpeg']);

    const wrongFile = new File(['jpg-data'], 'photo.jpg', { type: 'image/jpeg' });
    await expect(avifToPdfModule.convert(wrongFile)).rejects.toBeInstanceOf(
      ConverterError,
    );

    const multiRes = await convertImagesToPdf(
      [
        new File(['a1'], 'slide1.avif', { type: 'image/avif' }),
        new File(['a2'], 'slide2.avif', { type: 'image/avif' }),
      ],
      'avif',
      { colorMode: 'bw-scanner', pageSize: 'letter' },
    );
    expect(multiRes.pageCount).toBe(2);
    expect(multiRes.artifacts[0].fileName).toBe('slide1.pdf');
    expect(getImageDataSpy).toHaveBeenCalledTimes(2);
    expect(putImageDataSpy).not.toHaveBeenCalled();

    const AvifToPdfView = avifToPdfModule.View;
    render(
      <I18nProvider initialLocale="id">
        <AvifToPdfView />
      </I18nProvider>,
    );

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    expect(input.accept).toBe('.avif,image/avif');
    expect(input.multiple).toBe(true);

    fireEvent.change(input, { target: { files: [avifFile] } });
    fireEvent.click(screen.getByTestId('convert-action-button'));

    await waitFor(() => {
      expect(screen.getByTestId('converter-result')).toBeTruthy();
    });
    expect(screen.getByText('photo.pdf')).toBeTruthy();
  });

  it('supports Scanner preset accepting mixed JPG and PNG files with B&W Scanner + A4 defaults', async () => {
    const jpgFile = new File([TINY_JPEG_BYTES], 'page1.jpg', { type: 'image/jpeg' });
    const pngFile = new File([TINY_PNG_BYTES], 'page2.png', { type: 'image/png' });

    const mixedRes = await convertImagesToPdf(
      [jpgFile, pngFile],
      'jpg',
      {
        colorMode: 'bw-scanner',
        pageSize: 'a4',
        acceptFormats: ['jpg', 'png'],
      },
    );
    expect(mixedRes.pageCount).toBe(2);
    expect(mixedRes.artifacts[0].fileName).toBe('page1.pdf');

    const parsedDoc = await PDFDocument.load(
      await readBlobAsArrayBuffer(mixedRes.artifacts[0].blob),
    );
    expect(parsedDoc.getPageCount()).toBe(2);

    const ScannerView = jpgToPdfModule.View;
    render(
      <I18nProvider>
        <ScannerView
          preset={{
            colorMode: 'bw-scanner',
            pageSize: 'a4',
            acceptFormats: ['jpg', 'png'],
            presetKey: 'scanner',
          }}
        />
      </I18nProvider>,
    );

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    expect(input.accept).toContain('.jpg,.jpeg');
    expect(input.accept).toContain('.png');

    fireEvent.change(input, { target: { files: [pngFile] } });

    const bwBtn = screen.getByRole('button', { name: 'B&W Scanner' });
    const a4Btn = screen.getByRole('button', { name: 'A4' });
    expect(bwBtn.getAttribute('aria-pressed')).toBe('true');
    expect(a4Btn.getAttribute('aria-pressed')).toBe('true');
  });
});
