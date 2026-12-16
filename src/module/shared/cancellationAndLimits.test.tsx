import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { ConverterModal } from '../../components/ConverterModal';
import { CONVERTERS } from '../../data/converters';
import { I18nProvider } from '../../i18n/useI18n';
import type { ConversionResult, ConverterModule } from '../types';
import { ConverterShell } from './ConverterShell';
import { assertFileSizeLimit, assertMediaDurationLimit } from './limits';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Conversion cancellation, modal backdrop guard, and safety limits', () => {
  it('enforces file size and media duration limits with structured ConverterError codes', () => {
    const fakeBigFile = { size: 300 * 1024 * 1024 } as File;
    expect(() => assertFileSizeLimit(fakeBigFile, 200 * 1024 * 1024)).toThrow(
      expect.objectContaining({ code: 'FILE_TOO_LARGE' }),
    );

    expect(() => assertMediaDurationLimit(2400, 1800)).toThrow(
      expect.objectContaining({ code: 'DURATION_TOO_LONG' }),
    );
  });

  it('ignores backdrop clicks during conversion, confirms Cancel, and ignores late results', async () => {
    const deferred = createDeferred<ConversionResult>();
    const onClose = vi.fn();
    let capturedSignal: AbortSignal | undefined;

    const fakeModule: ConverterModule = {
      id: 'zip-to-tar',
      modulePath: 'module/archive/zip_to_tar',
      sourceFormat: 'zip',
      targetFormat: 'tar',
      accept: '.zip',
      convert: vi.fn(),
      View: () => (
        <ConverterShell
          sourceFormat="zip"
          targetFormat="tar"
          accept=".zip"
          extensionsHint=".zip"
          validateFile={() => true}
          onConvert={(_file, _onProgress, signal) => {
            capturedSignal = signal;
            return deferred.promise;
          }}
        />
      ),
    };

    const item = CONVERTERS.find((c) => c.id === 'zip-to-tar')!;

    render(
      <I18nProvider>
        <ConverterModal
          item={item}
          module={fakeModule}
          triggerEl={null}
          onClose={onClose}
        />
      </I18nProvider>,
    );

    const fileInput = screen.getByTestId(
      'converter-file-input',
    ) as HTMLInputElement;
    const zipFile = new File([new Uint8Array([80, 75, 3, 4])], 'big.zip', {
      type: 'application/zip',
    });
    fireEvent.change(fileInput, { target: { files: [zipFile] } });
    fireEvent.click(screen.getByTestId('convert-action-button'));

    await waitFor(() => {
      expect(screen.getByTestId('converter-progress')).toBeTruthy();
      expect(capturedSignal).toBeDefined();
    });

    // Backdrop click is ignored while converting
    fireEvent.click(screen.getByTestId('converter-modal-backdrop'));
    expect(onClose).not.toHaveBeenCalled();

    // Clicking Cancel opens confirmation, focuses safe Keep action, hides duplicate Cancel trigger, & shows progress %
    fireEvent.click(screen.getByTestId('cancel-convert-button'));
    const dialog = screen.getByTestId('cancel-confirm-dialog');
    const keepBtn = screen.getByTestId('cancel-confirm-keep');
    const abortBtn = screen.getByTestId('cancel-confirm-abort');
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('%');
    expect(document.activeElement).toBe(keepBtn);
    expect(screen.queryByTestId('cancel-convert-button')).toBeNull();
    expect(abortBtn.className).toContain('clay-pill-danger');
    expect(abortBtn.textContent?.trim()).toBe('Stop Conversion');

    fireEvent.click(keepBtn);
    expect(screen.queryByTestId('cancel-confirm-dialog')).toBeNull();
    expect(screen.getByTestId('cancel-convert-button')).toBeTruthy();
    expect(capturedSignal?.aborted).toBe(false);

    // Confirming Cancel aborts signal and shows cancelled message
    fireEvent.click(screen.getByTestId('cancel-convert-button'));
    fireEvent.click(screen.getByTestId('cancel-confirm-abort'));
    expect(capturedSignal?.aborted).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('converter-error').textContent).toContain(
      'cancelled',
    );

    // Late resolution after cancel must be ignored
    deferred.resolve({
      artifacts: [
        {
          fileName: 'late.tar',
          mimeType: 'application/x-tar',
          blob: new Blob(['late']),
        },
      ],
      pageCount: 1,
    });
    await Promise.resolve();
    expect(screen.queryByTestId('converter-result')).toBeNull();
  });

  it('shows confirmation on Escape/X during conversion and closes modal once confirmed', async () => {
    const deferred = createDeferred<ConversionResult>();
    const onClose = vi.fn();
    let capturedSignal: AbortSignal | undefined;

    const fakeModule: ConverterModule = {
      id: 'zip-to-tar',
      modulePath: 'module/archive/zip_to_tar',
      sourceFormat: 'zip',
      targetFormat: 'tar',
      accept: '.zip',
      convert: vi.fn(),
      View: () => (
        <ConverterShell
          sourceFormat="zip"
          targetFormat="tar"
          accept=".zip"
          extensionsHint=".zip"
          validateFile={() => true}
          onConvert={(_file, _onProgress, signal) => {
            capturedSignal = signal;
            return deferred.promise;
          }}
        />
      ),
    };

    const item = CONVERTERS.find((c) => c.id === 'zip-to-tar')!;

    render(
      <I18nProvider>
        <ConverterModal
          item={item}
          module={fakeModule}
          triggerEl={null}
          onClose={onClose}
        />
      </I18nProvider>,
    );

    const fileInput = screen.getByTestId(
      'converter-file-input',
    ) as HTMLInputElement;
    const zipFile = new File([new Uint8Array([80, 75, 3, 4])], 'big.zip', {
      type: 'application/zip',
    });
    fireEvent.change(fileInput, { target: { files: [zipFile] } });
    fireEvent.click(screen.getByTestId('convert-action-button'));

    await waitFor(() => {
      expect(screen.getByTestId('converter-progress')).toBeTruthy();
      expect(capturedSignal).toBeDefined();
    });

    // Pressing Escape shows confirmation without immediately closing
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('cancel-confirm-dialog')).toBeTruthy();

    // Confirming aborts conversion and closes modal
    fireEvent.click(screen.getByTestId('cancel-confirm-abort'));
    expect(capturedSignal?.aborted).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('scales file-size limits down on constrained mobile devices while preserving desktop budgets', async () => {
    const {
      getEffectiveFileSizeLimit,
      isConstrainedMobileDevice,
      MAX_DOCUMENT_FILE_BYTES,
      MAX_IMAGE_FILE_BYTES,
      MOBILE_MAX_DOCUMENT_FILE_BYTES,
      MOBILE_MAX_IMAGE_FILE_BYTES,
    } = await import('./limits');

    const originalDeviceMemory = Object.getOwnPropertyDescriptor(
      navigator,
      'deviceMemory',
    );
    try {
      Object.defineProperty(navigator, 'deviceMemory', {
        configurable: true,
        value: 8,
      });
      expect(isConstrainedMobileDevice()).toBe(false);
      expect(getEffectiveFileSizeLimit('image')).toBe(MAX_IMAGE_FILE_BYTES);
      expect(getEffectiveFileSizeLimit('document')).toBe(MAX_DOCUMENT_FILE_BYTES);

      Object.defineProperty(navigator, 'deviceMemory', {
        configurable: true,
        value: 4,
      });
      expect(isConstrainedMobileDevice()).toBe(true);
      expect(getEffectiveFileSizeLimit('image')).toBe(MOBILE_MAX_IMAGE_FILE_BYTES);
      expect(getEffectiveFileSizeLimit('document')).toBe(
        MOBILE_MAX_DOCUMENT_FILE_BYTES,
      );

      // 30 MB image passes desktop 50 MB, but fails constrained mobile 25 MB limit
      const img30Mb = { size: 30 * 1024 * 1024 } as File;
      expect(() => assertFileSizeLimit(img30Mb, MAX_IMAGE_FILE_BYTES)).toThrow(
        expect.objectContaining({ code: 'FILE_TOO_LARGE' }),
      );
    } finally {
      if (originalDeviceMemory) {
        Object.defineProperty(navigator, 'deviceMemory', originalDeviceMemory);
      } else {
        delete (navigator as unknown as Record<string, unknown>).deviceMemory;
      }
    }
  });

  it('caps simultaneous batch image object-URL previews on mobile to protect memory', () => {
    const originalDeviceMemory = Object.getOwnPropertyDescriptor(
      navigator,
      'deviceMemory',
    );
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const createSpy = vi.fn(() => 'blob:mock-preview');
    const revokeSpy = vi.fn();

    try {
      Object.defineProperty(navigator, 'deviceMemory', {
        configurable: true,
        value: 3,
      });
      URL.createObjectURL = createSpy;
      URL.revokeObjectURL = revokeSpy;

      render(
        <I18nProvider>
          <ConverterShell
            sourceFormat="jpg"
            targetFormat="png"
            accept=".jpg"
            extensionsHint=".jpg"
            multiple
            validateFile={() => true}
            onConvertMultiple={vi.fn()}
          />
        </I18nProvider>,
      );

      const files = Array.from({ length: 18 }, (_, i) =>
        new File(['img'], `photo-${i + 1}.jpg`, { type: 'image/jpeg' }),
      );

      const fileInput = screen.getByTestId(
        'converter-file-input',
      ) as HTMLInputElement;
      fireEvent.change(fileInput, { target: { files } });

      // Capped at 12 thumbnails on constrained mobile even though 18 files are selected
      expect(createSpy).toHaveBeenCalledTimes(12);
      expect(screen.getByText('photo-18.jpg')).toBeTruthy();
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      if (originalDeviceMemory) {
        Object.defineProperty(navigator, 'deviceMemory', originalDeviceMemory);
      } else {
        delete (navigator as unknown as Record<string, unknown>).deviceMemory;
      }
    }
  });
});
