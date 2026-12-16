import { act, renderHook } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'virtual:pwa-register';
import { resetInstallPromptStoreForTest } from './installPromptStore';
import { INSTALL_DISMISSED_SESSION_KEY, usePwaStatus } from './usePwaStatus';

function createBeforeInstallPromptEvent(
  outcome: 'accepted' | 'dismissed' = 'accepted',
) {
  const promptMock = vi.fn(async () => {});
  const event = new Event('beforeinstallprompt', { cancelable: true });
  Object.assign(event, {
    platforms: ['web'],
    prompt: promptMock,
    userChoice: Promise.resolve({ outcome, platform: 'web' }),
  });
  return { event, promptMock };
}

describe('usePwaStatus', () => {
  beforeEach(() => {
    resetInstallPromptStoreForTest();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetInstallPromptStoreForTest();
    window.sessionStorage.clear();
  });

  it('tracks offline and online browser events and resets dismissal when online', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    const { result } = renderHook(() =>
      usePwaStatus({
        registerSwFn: () => async () => {},
        forceEnableSw: true,
      }),
    );

    expect(result.current.isOffline).toBe(false);
    expect(result.current.showOfflineToast).toBe(false);

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(result.current.isOffline).toBe(true);
    expect(result.current.showOfflineToast).toBe(true);

    act(() => {
      result.current.dismissOffline();
    });

    expect(result.current.showOfflineToast).toBe(false);

    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    expect(result.current.isOffline).toBe(false);

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(result.current.showOfflineToast).toBe(true);
  });

  it('sets needRefresh when onNeedRefresh fires and calls updateSW(true) on updateNow', async () => {
    let capturedOptions: RegisterSWOptions | undefined;
    const updateSwMock = vi.fn(async () => {});

    const registerSwMock = vi.fn((options?: RegisterSWOptions) => {
      capturedOptions = options;
      return updateSwMock;
    });

    const { result } = renderHook(() =>
      usePwaStatus({
        registerSwFn: registerSwMock,
        forceEnableSw: true,
      }),
    );

    expect(registerSwMock).toHaveBeenCalledTimes(1);
    expect(result.current.needRefresh).toBe(false);

    act(() => {
      capturedOptions?.onNeedRefresh?.();
    });

    expect(result.current.needRefresh).toBe(true);

    await act(async () => {
      await result.current.updateNow();
    });

    expect(updateSwMock).toHaveBeenCalledWith(true);
  });

  it('captures beforeinstallprompt immediately and triggers native prompt on installApp', async () => {
    const { result } = renderHook(() =>
      usePwaStatus({
        registerSwFn: () => async () => {},
        forceEnableSw: true,
      }),
    );

    expect(result.current.showInstallPrompt).toBe(false);

    const { event, promptMock } = createBeforeInstallPromptEvent('accepted');
    act(() => {
      window.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    expect(result.current.canInstall).toBe(true);
    expect(result.current.canTriggerNativeInstall).toBe(true);
    expect(result.current.showInstallPrompt).toBe(true);

    await act(async () => {
      await result.current.installApp();
    });

    expect(promptMock).toHaveBeenCalledTimes(1);
    expect(result.current.canInstall).toBe(false);
    expect(result.current.showInstallPrompt).toBe(false);
  });

  it('keeps navbar install available after banner dismissal and hides banner on session dismiss', () => {
    const { result } = renderHook(() =>
      usePwaStatus({
        registerSwFn: () => async () => {},
        forceEnableSw: true,
      }),
    );

    const { event } = createBeforeInstallPromptEvent('dismissed');
    act(() => {
      window.dispatchEvent(event);
    });

    expect(result.current.showInstallPrompt).toBe(true);

    act(() => {
      result.current.dismissInstall();
    });

    expect(result.current.showInstallPrompt).toBe(false);
    expect(result.current.canTriggerNativeInstall).toBe(true);
    expect(window.sessionStorage.getItem(INSTALL_DISMISSED_SESSION_KEY)).toBe(
      '1',
    );
  });

  it('tracks resource caching lifecycle and fires offlineReady toast when precache finishes', () => {
    let capturedOptions: RegisterSWOptions | undefined;

    const registerSwMock = vi.fn((options?: RegisterSWOptions) => {
      capturedOptions = options;
      return async () => {};
    });

    const { result } = renderHook(() =>
      usePwaStatus({
        registerSwFn: registerSwMock,
        forceEnableSw: true,
      }),
    );

    const listeners = new Set<() => void>();
    const fakeInstallingWorker = {
      state: 'installing',
      addEventListener: (_type: string, cb: () => void) => {
        listeners.add(cb);
      },
      removeEventListener: (_type: string, cb: () => void) => {
        listeners.delete(cb);
      },
    } as unknown as ServiceWorker;

    act(() => {
      capturedOptions?.onRegisteredSW?.('/sw.js', {
        installing: fakeInstallingWorker,
      } as unknown as ServiceWorkerRegistration);
    });

    expect(result.current.isCachingOffline).toBe(true);
    expect(result.current.offlineReady).toBe(false);

    act(() => {
      (fakeInstallingWorker as { state: string }).state = 'activated';
      for (const cb of listeners) cb();
      capturedOptions?.onOfflineReady?.();
    });

    expect(result.current.isCachingOffline).toBe(false);
    expect(result.current.offlineReady).toBe(true);
    expect(result.current.showOfflineReadyToast).toBe(true);

    act(() => {
      result.current.dismissOfflineReady();
    });

    expect(result.current.showOfflineReadyToast).toBe(false);
  });

  it('does NOT prefetch all offline assets during normal non-installed browser visits', () => {
    const prefetchMock = vi.fn(async () => ({
      total: 10,
      cached: 10,
      failed: 0,
    }));

    const { result } = renderHook(() =>
      usePwaStatus({
        registerSwFn: () => async () => {},
        forceEnableSw: true,
        prefetchOfflineAssetsFn: prefetchMock,
      }),
    );

    expect(result.current.canInstall).toBe(false);
    expect(prefetchMock).not.toHaveBeenCalled();
  });

  it('prefetches all offline assets automatically when installed via installApp or standalone mode', async () => {
    let resolvePrefetch!: (val: { total: number; cached: number; failed: number }) => void;
    const prefetchMock = vi.fn(
      () =>
        new Promise<{ total: number; cached: number; failed: number }>((resolve) => {
          resolvePrefetch = resolve;
        }),
    );

    const { result } = renderHook(() =>
      usePwaStatus({
        registerSwFn: () => async () => {},
        forceEnableSw: true,
        prefetchOfflineAssetsFn: prefetchMock,
      }),
    );

    const { event } = createBeforeInstallPromptEvent('accepted');
    act(() => {
      window.dispatchEvent(event);
    });

    expect(prefetchMock).not.toHaveBeenCalled();

    let installPromise!: Promise<void>;
    await act(async () => {
      installPromise = result.current.installApp();
      await installPromise;
    });

    expect(prefetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.isCachingOffline).toBe(true);

    await act(async () => {
      resolvePrefetch({ total: 12, cached: 12, failed: 0 });
      await Promise.resolve();
    });

    expect(result.current.isCachingOffline).toBe(false);
    expect(result.current.offlineReady).toBe(true);
    expect(result.current.showOfflineReadyToast).toBe(true);
  });
});
