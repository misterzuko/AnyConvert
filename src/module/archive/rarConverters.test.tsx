import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { I18nProvider } from '../../i18n/useI18n';
import { rarToTarModule, rarToZipModule } from './index';
import {
  convertRarToTar,
  convertRarToZip,
  isLikelyRarFile,
} from './shared/archiveConverter';

describe('RAR archive converters (RAR -> ZIP, RAR -> TAR)', () => {
  it('validates RAR files and exposes module metadata', () => {
    expect(rarToZipModule.id).toBe('rar-to-zip');
    expect(rarToZipModule.sourceFormat).toBe('rar');
    expect(rarToZipModule.targetFormat).toBe('zip');

    expect(rarToTarModule.id).toBe('rar-to-tar');
    expect(rarToTarModule.sourceFormat).toBe('rar');
    expect(rarToTarModule.targetFormat).toBe('tar');

    expect(
      isLikelyRarFile(new File(['x'], 'bundle.rar', { type: '' })),
    ).toBe(true);
    expect(
      isLikelyRarFile(new File(['x'], 'bundle.zip', { type: 'application/zip' })),
    ).toBe(false);
  });

  it('rejects empty or invalid RAR inputs cleanly', async () => {
    const emptyRar = new File([], 'empty.rar', {
      type: 'application/vnd.rar',
    });
    await expect(convertRarToZip(emptyRar)).rejects.toThrow();

    const wrongType = new File(['abc'], 'wrong.txt', { type: 'text/plain' });
    await expect(convertRarToTar(wrongType)).rejects.toThrow();
  });

  it('renders RAR to ZIP and RAR to TAR views with optional password field', () => {
    const RarToZipView = rarToZipModule.View;
    const { unmount } = render(
      <I18nProvider initialLocale="en">
        <RarToZipView />
      </I18nProvider>,
    );

    const rarFile = new File([new Uint8Array(12)], 'photos.rar', {
      type: 'application/vnd.rar',
    });
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [rarFile] },
    });

    expect(screen.getByLabelText('Archive password (optional)')).toBeTruthy();
    expect(screen.getByTestId('convert-action-button').textContent).toContain(
      'Convert to ZIP',
    );
    unmount();

    const RarToTarView = rarToTarModule.View;
    render(
      <I18nProvider initialLocale="id">
        <RarToTarView />
      </I18nProvider>,
    );
    fireEvent.change(screen.getByTestId('converter-file-input'), {
      target: { files: [rarFile] },
    });
    expect(screen.getByLabelText('Kata sandi arsip (opsional)')).toBeTruthy();
    expect(screen.getByTestId('convert-action-button').textContent).toContain(
      'Konversi ke TAR',
    );
  });
});
