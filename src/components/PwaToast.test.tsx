import { fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/useI18n';
import { PwaToast, type PwaToastProps } from './PwaToast';

function renderToast(props: Partial<PwaToastProps> = {}, locale: 'en' | 'id' = 'id') {
  window.localStorage.setItem('anyconvert.locale', locale);
  const defaultProps: PwaToastProps = {
    showOfflineToast: false,
    onDismissOffline: vi.fn(),
    needRefresh: false,
    isUpdating: false,
    onUpdateNow: vi.fn(),
    onDismissUpdate: vi.fn(),
    ...props,
  };

  return {
    ...render(
      <I18nProvider>
        <PwaToast {...defaultProps} />
      </I18nProvider>,
    ),
    props: defaultProps,
  };
}

describe('PwaToast', () => {
  it('renders nothing when neither offline nor update toast is active', () => {
    renderToast();
    expect(screen.queryByTestId('pwa-offline-toast')).toBeNull();
    expect(screen.queryByTestId('pwa-update-toast')).toBeNull();
  });

  it('renders offline toast in Indonesian and English with status semantics', () => {
    renderToast({ showOfflineToast: true }, 'id');
    const idToast = screen.getByTestId('pwa-offline-toast');
    expect(idToast.getAttribute('role')).toBe('status');
    expect(idToast.getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText('Anda Mode Offline')).toBeTruthy();

    renderToast({ showOfflineToast: true }, 'en');
    expect(screen.getByText('You are in Offline Mode')).toBeTruthy();
  });

  it('dismisses offline toast when close button is clicked', () => {
    const onDismissOffline = vi.fn();
    renderToast({ showOfflineToast: true, onDismissOffline }, 'id');
    const closeBtn = screen.getByRole('button', { name: 'Tutup dialog' });
    fireEvent.click(closeBtn);
    expect(onDismissOffline).toHaveBeenCalledTimes(1);
  });

  it('renders update toast with Update Sekarang button and triggers onUpdateNow', () => {
    const onUpdateNow = vi.fn();
    renderToast({ needRefresh: true, onUpdateNow }, 'id');

    const updateToast = screen.getByTestId('pwa-update-toast');
    expect(updateToast.getAttribute('role')).toBe('status');
    expect(updateToast.getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText('Update Tersedia')).toBeTruthy();

    const updateBtn = screen.getByRole('button', { name: 'Update Sekarang' });
    fireEvent.click(updateBtn);
    expect(onUpdateNow).toHaveBeenCalledTimes(1);
  });

  it('disables update button and shows updating label when isUpdating is true', () => {
    renderToast({ needRefresh: true, isUpdating: true }, 'id');
    const updateBtn = screen.getByRole('button', {
      name: 'Memperbarui...',
    }) as HTMLButtonElement;
    expect(updateBtn.disabled).toBe(true);
  });
});
