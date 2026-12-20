import { fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/useI18n';
import { UpdateModal, type UpdateModalProps } from './UpdateModal';

function renderUpdateModal(
  props: Partial<UpdateModalProps> = {},
  locale: 'en' | 'id' = 'id',
) {
  window.localStorage.setItem('anyconvert.locale', locale);
  const defaultProps: UpdateModalProps = {
    isOpen: true,
    currentVersion: '0.1.0',
    releaseNotes: {
      version: '0.2.0',
      releaseDate: '2026-12-20',
      highlights: {
        en: ['Added What’s New modal', 'Added update progress bar'],
        id: ['Menambahkan layer Apa yang Baru', 'Menambahkan progress bar update'],
      },
    },
    updateStage: 'idle',
    updateProgress: null,
    updateErrorKind: null,
    onStartUpdate: vi.fn(),
    onClose: vi.fn(),
    ...props,
  };

  return {
    ...render(
      <I18nProvider>
        <UpdateModal {...defaultProps} />
      </I18nProvider>,
    ),
    props: defaultProps,
  };
}

describe('UpdateModal', () => {
  it('renders nothing when closed', () => {
    renderUpdateModal({ isOpen: false });
    expect(screen.queryByTestId('update-modal')).toBeNull();
  });

  it('shows version transition and localized What’s New highlights without progress bar before clicking update', () => {
    const onStartUpdate = vi.fn();
    renderUpdateModal({ onStartUpdate }, 'id');

    expect(screen.getByTestId('update-modal-version').textContent).toBe(
      'v0.1.0 → v0.2.0',
    );
    expect(screen.getByText('Apa yang Baru?')).toBeTruthy();
    expect(screen.getByText('Menambahkan layer Apa yang Baru')).toBeTruthy();
    expect(screen.getByText('Menambahkan progress bar update')).toBeTruthy();
    expect(screen.queryByTestId('update-modal-progress')).toBeNull();

    fireEvent.click(screen.getByTestId('update-modal-start-button'));
    expect(onStartUpdate).toHaveBeenCalledTimes(1);
  });

  it('displays English highlights and fallback message when releaseNotes is null', () => {
    renderUpdateModal({ releaseNotes: null }, 'en');
    expect(screen.getByText("What's New")).toBeTruthy();
    expect(screen.getByTestId('update-modal-version').textContent).toBe(
      'Version v0.1.0',
    );
    expect(screen.getByTestId('update-modal-fallback-note')).toBeTruthy();
  });

  it('shows live progress bar, percentage, and hides close controls while updating', () => {
    const onClose = vi.fn();
    renderUpdateModal(
      {
        updateStage: 'downloading',
        updateProgress: { percent: 62, completed: 31, total: 50 },
        onClose,
      },
      'id',
    );

    expect(screen.getByTestId('update-modal-progress')).toBeTruthy();
    expect(screen.getByTestId('update-modal-percent').textContent).toBe('62%');
    expect(
      screen.getByText('Mengunduh resource offline... (31/50)'),
    ).toBeTruthy();
    expect(screen.queryByTestId('update-modal-start-button')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tutup dialog' })).toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows offline error alert and retry button when update fails offline', () => {
    const onStartUpdate = vi.fn();
    renderUpdateModal(
      {
        updateStage: 'error',
        updateErrorKind: 'offline',
        onStartUpdate,
      },
      'id',
    );

    expect(screen.getByTestId('update-modal-error')).toBeTruthy();
    expect(
      screen.getByText(
        'Anda sedang offline. Hubungkan ke internet lalu coba lagi.',
      ),
    ).toBeTruthy();

    const retryBtn = screen.getByTestId('update-modal-start-button');
    expect(retryBtn.textContent).toContain('Coba Lagi');
    fireEvent.click(retryBtn);
    expect(onStartUpdate).toHaveBeenCalledTimes(1);
  });
});
