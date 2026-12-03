import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { I18nProvider } from '../../../i18n/useI18n';
import * as pdfLoader from '../shared/pdfLoader';
import * as pdfRenderer from '../shared/pdfRenderer';
import { convertPdfToPng, pdfToPngModule, PdfToPngView } from './index';

describe('module/pdf/to_png', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes accurate module metadata', () => {
    expect(pdfToPngModule.id).toBe('pdf-to-png');
    expect(pdfToPngModule.modulePath).toBe('module/pdf/to_png');
    expect(pdfToPngModule.sourceFormat).toBe('pdf');
    expect(pdfToPngModule.targetFormat).toBe('png');
  });

  it('converts a PDF into PNG artifacts with transparentBackground support', async () => {
    const destroyMock = vi.fn().mockResolvedValue(undefined);
    const fakeDoc = { numPages: 1 } as unknown as pdfLoader.LoadedPdfHandle['pdfDoc'];

    vi.spyOn(pdfLoader, 'loadPdfDocument').mockResolvedValue({
      pdfDoc: fakeDoc,
      destroy: destroyMock,
    });

    const renderSpy = vi
      .spyOn(pdfRenderer, 'renderPdfPagesToImages')
      .mockResolvedValue([
        {
          fileName: 'diagram.png',
          mimeType: 'image/png',
          blob: new Blob(['png-bytes'], { type: 'image/png' }),
          pageNumber: 1,
          width: 1000,
          height: 800,
        },
      ]);

    const file = new File(['%PDF-1.4\n'], 'diagram.pdf', {
      type: 'application/pdf',
    });

    const result = await convertPdfToPng(file, {
      scale: 3,
      transparentBackground: true,
    });

    expect(renderSpy).toHaveBeenCalledWith(
      fakeDoc,
      'diagram.pdf',
      expect.objectContaining({
        mimeType: 'image/png',
        extension: 'png',
        scale: 3,
        transparentBackground: true,
      }),
      undefined,
    );
    expect(result.artifacts[0].fileName).toBe('diagram.png');
    expect(result.zipFileName).toBe('diagram_png.zip');
    expect(destroyMock).toHaveBeenCalledTimes(1);
  });

  it('shows localized validation error when a non-PDF file is uploaded in PdfToPngView', async () => {
    render(
      <I18nProvider initialLocale="en">
        <PdfToPngView />
      </I18nProvider>,
    );

    const fileInput = screen.getByTestId(
      'converter-file-input',
    ) as HTMLInputElement;
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    fireEvent.change(fileInput, { target: { files: [badFile] } });

    await waitFor(() => {
      expect(screen.getByTestId('converter-error').textContent).toContain(
        'valid PDF file',
      );
    });
  });
});
