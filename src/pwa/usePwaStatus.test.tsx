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

  it('fetches release notes on onNeedRefresh, opens modal, runs staged update, and reloads once', async () => {
    let capturedOptions: RegisterSWOptions | undefined;
    const updateSwMock = vi.fn(async () => {});
    const reloadMock = vi.fn();
    const fetchNotesMock = vi.fn(async () => ({
      version: '0.2.0',
      releaseDate: '2026-12-20',
      highlights: {
        en: ['New update modal'],
        id: ['Layer update baru'],
      },
    }));

    const registerSwMock = vi.fn((options?: RegisterSWOptions) => {
      capturedOptions = options;
      return updateSwMock;
    });

    const { result } = renderHook(() =>
      usePwaStatus({
        registerSwFn: registerSwMock,
        forceEnableSw: true,
        fetchReleaseNotesFn: fetchNotesMock,
        reloadFn: reloadMock,
        controllerChangeTimeoutMs: 0,
        reloadDelayMs: 0,
      }),
    );

    expect(registerSwMock).toHaveBeenCalledTimes(1);
    expect(result.current.needRefresh).toBe(false);

    await act(async () => {
      capturedOptions?.onNeedRefresh?.();
      await Promise.resolve();
    });

    expect(result.current.needRefresh).toBe(true);
    expect(fetchNotesMock).toHaveBeenCalledTimes(1);
    expect(result.current.releaseNotes?.version).toBe('0.2.0');
    expect(result.current.isUpdateModalOpen).toBe(false);
    expect(result.current.updateStage).toBe('idle');
    expect(reloadMock).not.toHaveBeenCalled();

    act(() => {
      result.current.openUpdateModal();
    });

    expect(result.current.isUpdateModalOpen).toBe(true);
    expect(reloadMock).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.startUpdate();
    });

    expect(updateSwMock).toHaveBeenCalledWith(false);
    expect(result.current.updateStage).toBe('reloading');
    expect(result.current.updateProgress?.percent).toBe(100);
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('sets offline error stage instead of reloading when startUpdate runs while offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    let capturedOptions: RegisterSWOptions | undefined;
    const updateSwMock = vi.fn(async () => {});
    const reloadMock = vi.fn();

    const { result } = renderHook(() =>
      usePwaStatus({
        registerSwFn: (options) => {
          capturedOptions = options;
          return updateSwMock;
        },
        forceEnableSw: true,
        fetchReleaseNotesFn: async () => null,
        reloadFn: reloadMock,
      }),
    );

    act(() => {
      capturedOptions?.onNeedRefresh?.();
      result.current.openUpdateModal();
    });

    await act(async () => {
      await result.current.startUpdate();
    });

    expect(result.current.updateStage).toBe('error');
    expect(result.current.updateErrorKind).toBe('offline');
    expect(updateSwMock).not.toHaveBeenCalled();
    expect(reloadMock).not.toHaveBeenCalled();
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

  it('tracks App Shell SW precache in non-installed browser without prematurely showing full-offline ready toast', () => {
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
    expect(result.current.offlineReady).toBe(false);
    expect(result.current.showOfflineReadyToast).toBe(false);
  });

  it('does NOT prefetch all offline assets during normal non-installed browser visits', () => {
    const prefetchMock = vi.fn(async () => ({
      total: 10,
      cached: 10,
      downloaded: 10,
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

  it('prefetches all offline assets automatically when installed via installApp and suppresses repeat toast when already saved', async () => {
    window.localStorage.clear();

    let resolvePrefetch!: (val: {
      total: number;
      cached: number;
      downloaded: number;
      failed: number;
    }) => void;
    const prefetchMock = vi.fn(
      () =>
        new Promise<{
          total: number;
          cached: number;
          downloaded: number;
          failed: number;
        }>((resolve) => {
          resolvePrefetch = resolve;
        }),
    );

    const { result, unmount } = renderHook(() =>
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

    await act(async () => {
      await result.current.installApp();
    });

    expect(prefetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.isCachingOffline).toBe(true);

    await act(async () => {
      resolvePrefetch({ total: 101, cached: 101, downloaded: 90, failed: 0 });
      await Promise.resolve();
    });

    expect(result.current.isCachingOffline).toBe(false);
    expect(result.current.offlineReady).toBe(true);
    expect(result.current.showOfflineReadyToast).toBe(true);

    unmount();

    // Subsequent launch of installed app verifies cache silently without flashing caching toast or re-popping ready toast
    let resolveRepeat!: (val: {
      total: number;
      cached: number;
      downloaded: number;
      failed: number;
    }) => void;
    const repeatPrefetchMock = vi.fn(
      () =>
        new Promise<{
          total: number;
          cached: number;
          downloaded: number;
          failed: number;
        }>((resolve) => {
          resolveRepeat = resolve;
        }),
    );
    const { result: repeatResult } = renderHook(() =>
      usePwaStatus({
        registerSwFn: () => async () => {},
        forceEnableSw: true,
        prefetchOfflineAssetsFn: repeatPrefetchMock,
      }),
    );

    expect(repeatPrefetchMock).toHaveBeenCalledTimes(1);
    // Must stay completely silent (no "Mengunduh..." toast) while auditing already-cached build
    expect(repeatResult.current.isCachingOffline).toBe(false);

    await act(async () => {
      resolveRepeat({ total: 101, cached: 101, downloaded: 0, failed: 0 });
      await Promise.resolve();
    });

    expect(repeatResult.current.isCachingOffline).toBe(false);
    expect(repeatResult.current.offlineReady).toBe(true);
    expect(repeatResult.current.showOfflineReadyToast).toBe(false);

    // Going offline when full offline resources are installed should NOT show the "Offline Mode" banner
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(repeatResult.current.isOffline).toBe(true);
    expect(repeatResult.current.showOfflineToast).toBe(false);
  });

  it('tracks live cachingProgress and auto-resumes when reconnecting after partial download failure', async () => {
    window.localStorage.clear();
    let online = true;
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);

    let attempt = 0;
    const prefetchMock = vi.fn(async (opts?: { onProgress?: (p: { completed: number; total: number }) => void }) => {
      attempt += 1;
      opts?.onProgress?.({ completed: 50, total: 100 });
      if (attempt === 1) {
        return { total: 100, cached: 50, downloaded: 50, failed: 50, version: 'v2' };
      }
      opts?.onProgress?.({ completed: 100, total: 100 });
      return { total: 100, cached: 100, downloaded: 50, failed: 0, version: 'v2' };
    });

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

    await act(async () => {
      await result.current.installApp();
      await Promise.resolve();
    });

    // First attempt partially failed -> not marked ready yet
    expect(prefetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.offlineReady).toBe(false);
    expect(result.current.showOfflineReadyToast).toBe(false);

    // Go offline then come back online -> automatically resumes remaining assets
    act(() => {
      online = false;
      window.dispatchEvent(new Event('offline'));
    });

    act(() => {
      online = true;
      window.dispatchEvent(new Event('online'));
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(prefetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.offlineReady).toBe(true);
    expect(result.current.showOfflineReadyToast).toBe(true);
    expect(result.current.cachingProgress).toBeNull();
  });
});
