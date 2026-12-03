import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { I18nProvider } from '../../../i18n/useI18n';
import * as pdfLoader from '../shared/pdfLoader';
import * as pdfRenderer from '../shared/pdfRenderer';
import { convertPdfToJpg, pdfToJpgModule, PdfToJpgView } from './index';

describe('module/pdf/to_jpg', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes accurate module metadata', () => {
    expect(pdfToJpgModule.id).toBe('pdf-to-jpg');
    expect(pdfToJpgModule.modulePath).toBe('module/pdf/to_jpg');
    expect(pdfToJpgModule.sourceFormat).toBe('pdf');
    expect(pdfToJpgModule.targetFormat).toBe('jpg');
    expect(pdfToJpgModule.accept).toContain('.pdf');
  });

  it('converts a PDF into JPG artifacts with quality/scale options and cleans up', async () => {
    const destroyMock = vi.fn().mockResolvedValue(undefined);
    const fakeDoc = { numPages: 2 } as unknown as pdfLoader.LoadedPdfHandle['pdfDoc'];

    vi.spyOn(pdfLoader, 'loadPdfDocument').mockResolvedValue({
      pdfDoc: fakeDoc,
      destroy: destroyMock,
    });

    const renderSpy = vi
      .spyOn(pdfRenderer, 'renderPdfPagesToImages')
      .mockResolvedValue([
        {
          fileName: 'brochure_page-01.jpg',
          mimeType: 'image/jpeg',
          blob: new Blob(['jpg-1'], { type: 'image/jpeg' }),
          pageNumber: 1,
          width: 1200,
          height: 1600,
        },
        {
          fileName: 'brochure_page-02.jpg',
          mimeType: 'image/jpeg',
          blob: new Blob(['jpg-2'], { type: 'image/jpeg' }),
          pageNumber: 2,
          width: 1200,
          height: 1600,
        },
      ]);

    const file = new File(['%PDF-1.4\n'], 'brochure.pdf', {
      type: 'application/pdf',
    });

    const result = await convertPdfToJpg(file, { scale: 2, quality: 0.86 });

    expect(renderSpy).toHaveBeenCalledWith(
      fakeDoc,
      'brochure.pdf',
      expect.objectContaining({
        mimeType: 'image/jpeg',
        extension: 'jpg',
        scale: 2,
        quality: 0.86,
      }),
      undefined,
    );
    expect(result.pageCount).toBe(2);
    expect(result.artifacts).toHaveLength(2);
    expect(result.zipFileName).toBe('brochure_jpg.zip');
    expect(destroyMock).toHaveBeenCalledTimes(1);
  });

  it('renders Upload File button and completes conversion flow in PdfToJpgView', async () => {
    const destroyMock = vi.fn().mockResolvedValue(undefined);
    const fakeDoc = { numPages: 1 } as unknown as pdfLoader.LoadedPdfHandle['pdfDoc'];

    vi.spyOn(pdfLoader, 'loadPdfDocument').mockResolvedValue({
      pdfDoc: fakeDoc,
      destroy: destroyMock,
    });
    vi.spyOn(pdfRenderer, 'renderPdfPagesToImages').mockResolvedValue([
      {
        fileName: 'invoice.jpg',
        mimeType: 'image/jpeg',
        blob: new Blob(['jpg-data'], { type: 'image/jpeg' }),
        pageNumber: 1,
        width: 800,
        height: 1000,
      },
    ]);

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock-jpg');
    URL.revokeObjectURL = vi.fn();

    try {
      render(
        <I18nProvider initialLocale="id">
          <PdfToJpgView />
        </I18nProvider>,
      );

      expect(screen.getByTestId('upload-file-button').textContent).toContain(
        'Upload File',
      );

      const fileInput = screen.getByTestId(
        'converter-file-input',
      ) as HTMLInputElement;
      const pdfFile = new File(['%PDF-1.4\n'], 'invoice.pdf', {
        type: 'application/pdf',
      });
      fireEvent.change(fileInput, { target: { files: [pdfFile] } });

      expect(screen.getByTestId('selected-file-card').textContent).toContain(
        'invoice.pdf',
      );

      fireEvent.click(screen.getByTestId('convert-action-button'));

      await waitFor(() => {
        expect(screen.getByTestId('converter-result')).toBeTruthy();
      });
      expect(screen.getByText('Konversi selesai')).toBeTruthy();
      expect(screen.getByText('Halaman 1')).toBeTruthy();
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });
});
