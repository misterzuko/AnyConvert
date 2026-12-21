import { fireEvent, render, screen, within } from '@testing-library/preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/useI18n';
import { InstallAppModal, type InstallAppModalProps } from './InstallAppModal';

function renderInstallModal(
  props: Partial<InstallAppModalProps> = {},
  locale: 'en' | 'id' = 'id',
) {
  window.localStorage.setItem('anyconvert.locale', locale);
  const defaultProps: InstallAppModalProps = {
    isOpen: true,
    canTriggerNativeInstall: true,
    isIosInstallHint: false,
    isInstalling: false,
    triggerEl: null,
    onInstallBrowser: vi.fn(),
    onClose: vi.fn(),
    ...props,
  };

  return {
    ...render(
      <I18nProvider>
        <InstallAppModal {...defaultProps} />
      </I18nProvider>,
    ),
    props: defaultProps,
  };
}

describe('InstallAppModal', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders nothing when closed', () => {
    renderInstallModal({ isOpen: false });
    expect(screen.queryByTestId('install-app-modal')).toBeNull();
  });

  it('renders Browser, Play Store (Coming soon), and Windows .exe (Coming soon) options in Indonesian', () => {
    const onInstallBrowser = vi.fn();
    renderInstallModal({ onInstallBrowser }, 'id');

    const dialog = screen.getByTestId('install-app-modal');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    const browserBtn = screen.getByTestId('install-option-browser');
    expect(within(browserBtn).getByText('Download via Browser')).toBeTruthy();
    fireEvent.click(browserBtn);
    expect(onInstallBrowser).toHaveBeenCalledTimes(1);

    const playStore = screen.getByTestId('install-option-playstore');
    expect(playStore.getAttribute('aria-disabled')).toBe('true');
    expect(within(playStore).getByText('Google Play Store')).toBeTruthy();
    expect(within(playStore).getByText('Segera Hadir')).toBeTruthy();
    expect(
      within(playStore).getByText(
        'Aplikasi Android di Play Store segera hadir (Coming soon).',
      ),
    ).toBeTruthy();

    const windows = screen.getByTestId('install-option-windows');
    expect(windows.getAttribute('aria-disabled')).toBe('true');
    expect(within(windows).getByText('Windows (.exe)')).toBeTruthy();
    expect(within(windows).getByText('Segera Hadir')).toBeTruthy();
    expect(
      within(windows).getByText(
        'Installer desktop untuk Windows segera hadir (Coming soon).',
      ),
    ).toBeTruthy();
  });

  it('renders English copy and closes on Escape or close button', () => {
    const onClose = vi.fn();
    renderInstallModal({ onClose }, 'en');

    expect(screen.getByText('Choose how you want to install the app.')).toBeTruthy();
    expect(
      screen.getByText('Android app on Play Store. Coming soon.'),
    ).toBeTruthy();
    expect(
      screen.getByText('Desktop installer for Windows. Coming soon.'),
    ).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows iOS Add to Home Screen instructions when isIosInstallHint is true', () => {
    renderInstallModal(
      { canTriggerNativeInstall: false, isIosInstallHint: true },
      'en',
    );

    const browserOption = screen.getByTestId('install-option-browser');
    expect(
      within(browserOption).getByText(
        'Tap Share then "Add to Home Screen" for full offline app access.',
      ),
    ).toBeTruthy();
  });
});
