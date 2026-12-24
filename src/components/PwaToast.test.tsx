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
  it('renders nothing when neither offline, update, install, nor offline-ready toast is active', () => {
    renderToast();
    expect(screen.queryByTestId('pwa-offline-toast')).toBeNull();
    expect(screen.queryByTestId('pwa-update-toast')).toBeNull();
    expect(screen.queryByTestId('pwa-install-toast')).toBeNull();
    expect(screen.queryByTestId('pwa-offline-ready-toast')).toBeNull();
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

  it('renders update toast with version teaser and opens update modal instead of reloading immediately', () => {
    const onUpdateNow = vi.fn();
    const onOpenUpdateModal = vi.fn();
    renderToast(
      {
        needRefresh: true,
        updateVersion: '0.2.0',
        onUpdateNow,
        onOpenUpdateModal,
      },
      'id',
    );

    const updateToast = screen.getByTestId('pwa-update-toast');
    expect(updateToast.getAttribute('role')).toBe('status');
    expect(updateToast.getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText('Update Tersedia')).toBeTruthy();
    expect(
      screen.getByText('Versi v0.2.0 tersedia. Lihat apa yang baru.'),
    ).toBeTruthy();

    const updateBtn = screen.getByRole('button', { name: 'Update' });
    fireEvent.click(updateBtn);
    expect(onOpenUpdateModal).toHaveBeenCalledTimes(1);
    expect(onUpdateNow).not.toHaveBeenCalled();
  });

  it('hides update toast while UpdateModal is open', () => {
    renderToast({ needRefresh: true, isUpdateModalOpen: true }, 'id');
    expect(screen.queryByTestId('pwa-update-toast')).toBeNull();
  });

  it('disables update button and shows updating label when isUpdating is true', () => {
    renderToast({ needRefresh: true, isUpdating: true }, 'id');
    const updateBtn = screen.getByRole('button', {
      name: 'Memperbarui...',
    }) as HTMLButtonElement;
    expect(updateBtn.disabled).toBe(true);
  });

  it('renders PWA install prompt with caching/ready status and triggers onInstallApp', () => {
    const onInstallApp = vi.fn();
    const onDismissInstall = vi.fn();
    renderToast(
      {
        showInstallPrompt: true,
        isCachingOffline: true,
        onInstallApp,
        onDismissInstall,
      },
      'id',
    );

    const installToast = screen.getByTestId('pwa-install-toast');
    expect(installToast).toBeTruthy();
    expect(installToast.className).toContain('bg-[#f8fbff]/95');
    expect(installToast.className).toContain('sm:bg-[#f8fbff]/65');
    expect(installToast.className).toContain('sm:backdrop-blur-md');
    expect(installToast.className.split(/\s+/)).not.toContain('backdrop-blur-md');
    expect(screen.getByText('Install Aplikasi AnyConvert')).toBeTruthy();
    expect(
      screen.getByText('Mengunduh semua resource agar siap full offline...'),
    ).toBeTruthy();

    const installButton = screen.getByTestId('pwa-install-button');
    expect(installButton.className).toContain('bg-white');
    expect(installButton.className).toContain('sm:bg-white/65');
    expect(installButton.className).not.toContain('bg-blue-600');
    fireEvent.click(installButton);
    expect(onInstallApp).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Tutup dialog' }));
    expect(onDismissInstall).toHaveBeenCalledTimes(1);
  });

  it('renders iOS install instructions without native install button when isIosInstallHint is true', () => {
    renderToast(
      {
        showInstallPrompt: true,
        isIosInstallHint: true,
        onDismissInstall: vi.fn(),
      },
      'en',
    );

    expect(screen.getByTestId('pwa-install-toast')).toBeTruthy();
    expect(screen.queryByTestId('pwa-install-button')).toBeNull();
    expect(
      screen.getByText(
        'Tap Share then "Add to Home Screen" for full offline app access.',
      ),
    ).toBeTruthy();
  });

  it('renders offline-ready toast when precaching completes and install prompt is not shown', () => {
    const onDismissOfflineReady = vi.fn();
    renderToast(
      {
        showOfflineReadyToast: true,
        onDismissOfflineReady,
      },
      'id',
    );

    expect(screen.getByTestId('pwa-offline-ready-toast')).toBeTruthy();
    expect(screen.getByText('Siap Digunakan Full Offline')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tutup dialog' }));
    expect(onDismissOfflineReady).toHaveBeenCalledTimes(1);
  });

  it('renders caching progress toast after install while full offline resources are downloading', () => {
    renderToast(
      {
        showInstallPrompt: false,
        isCachingOffline: true,
      },
      'id',
    );

    expect(screen.getByTestId('pwa-caching-toast')).toBeTruthy();
    expect(screen.getByText('Mengunduh Resource')).toBeTruthy();
    expect(screen.queryByText('Install Aplikasi AnyConvert')).toBeNull();
    expect(
      screen.getByText('Mengunduh semua resource agar siap full offline...'),
    ).toBeTruthy();
  });

  it('displays live percentage and asset counts in caching progress toast when cachingProgress is provided', () => {
    renderToast(
      {
        showInstallPrompt: false,
        isCachingOffline: true,
        cachingProgress: { completed: 51, total: 102 },
      },
      'id',
    );

    expect(screen.getByTestId('pwa-caching-toast')).toBeTruthy();
    expect(screen.getByText('Mengunduh Resource')).toBeTruthy();
    expect(screen.getByTestId('pwa-caching-percent').textContent).toBe('50%');
    expect(
      screen.getByText(
        'Mengunduh semua resource agar siap full offline... (51/102)',
      ),
    ).toBeTruthy();
  });
});
