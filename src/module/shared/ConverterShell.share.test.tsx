import { fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/useI18n';
import type { ConversionResult } from '../types';
import { ConverterShell } from './ConverterShell';

function renderShellWithResult(result: ConversionResult) {
  return render(
    <I18nProvider initialLocale="en">
      <ConverterShell
        sourceFormat="jpg"
        targetFormat="png"
        accept=".jpg"
        extensionsHint=".jpg"
        validateFile={() => true}
        onConvert={async () => result}
      />
    </I18nProvider>,
  );
}

describe('ConverterShell mobile upload UX and native Web Share', () => {
  const originalShare = navigator.share;
  const originalCanShare = navigator.canShare;

  afterEach(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: originalShare,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: originalCanShare,
    });
    vi.restoreAllMocks();
  });

  it('renders a streamlined mobile full-width upload button with 48px minimum height', () => {
    renderShellWithResult({
      artifacts: [],
      pageCount: 0,
    });

    const uploadBtn = screen.getByTestId('upload-file-button');
    expect(uploadBtn.className).toContain('min-h-12');
    expect(uploadBtn.className).toContain('w-full');
    expect(uploadBtn.className).toContain('sm:w-auto');
  });

  it('hides Share button when browser does not support file sharing', async () => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: undefined,
    });

    renderShellWithResult({
      artifacts: [
        {
          fileName: 'photo.png',
          mimeType: 'image/png',
          blob: new Blob(['png-bytes'], { type: 'image/png' }),
        },
      ],
      pageCount: 1,
    });

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['jpg'], 'photo.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));

    expect(await screen.findByTestId('download-result-button')).toBeTruthy();
    expect(screen.queryByTestId('share-result-button')).toBeNull();
  });

  it('shows Share button when navigator.canShare supports files, invokes navigator.share, and ignores AbortError', async () => {
    const abortErr = new Error('Share canceled');
    abortErr.name = 'AbortError';

    const shareMock = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(abortErr);
    const canShareMock = vi.fn().mockReturnValue(true);

    Object.defineProperty(navigator, 'share', {
      configurable: true,
      writable: true,
      value: shareMock,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      writable: true,
      value: canShareMock,
    });

    renderShellWithResult({
      artifacts: [
        {
          fileName: 'doc.pdf',
          mimeType: 'application/pdf',
          blob: new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
        },
      ],
      pageCount: 1,
    });

    const input = screen.getByTestId('converter-file-input') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['jpg'], 'photo.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.click(screen.getByTestId('convert-action-button'));

    const shareBtn = await screen.findByTestId('share-result-button');
    expect(shareBtn.textContent).toContain('Share');

    fireEvent.click(shareBtn);
    expect(shareMock).toHaveBeenCalledTimes(1);
    const callArg = shareMock.mock.calls[0][0] as { files: File[]; title: string };
    expect(callArg.title).toBe('doc.pdf');
    expect(callArg.files).toHaveLength(1);
    expect(callArg.files[0].name).toBe('doc.pdf');

    // Second click triggers AbortError -> must be silently ignored without showing error banner
    fireEvent.click(shareBtn);
    await Promise.resolve();
    expect(screen.queryByTestId('converter-error')).toBeNull();
  });
});
