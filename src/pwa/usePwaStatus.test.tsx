import { act, renderHook } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'virtual:pwa-register';
import { usePwaStatus } from './usePwaStatus';

describe('usePwaStatus', () => {
  afterEach(() => {
    vi.restoreAllMocks();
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
});
