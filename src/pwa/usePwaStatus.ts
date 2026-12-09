import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { registerSW, type RegisterSWOptions } from 'virtual:pwa-register';

export type RegisterSwFn = (
  options?: RegisterSWOptions,
) => (reloadPage?: boolean) => Promise<void>;

export interface PwaStatus {
  isOffline: boolean;
  showOfflineToast: boolean;
  dismissOffline: () => void;
  needRefresh: boolean;
  isUpdating: boolean;
  updateNow: () => Promise<void>;
  dismissUpdate: () => void;
}

export interface UsePwaStatusOptions {
  registerSwFn?: RegisterSwFn;
  forceEnableSw?: boolean;
}

function getInitialOfflineState(): boolean {
  if (typeof navigator === 'undefined') return false;
  return !navigator.onLine;
}

/**
 * Tracks browser online/offline status and Service Worker update availability.
 */
export function usePwaStatus(options: UsePwaStatusOptions = {}): PwaStatus {
  const { registerSwFn = registerSW, forceEnableSw = false } = options;

  const [isOffline, setIsOffline] = useState<boolean>(getInitialOfflineState);
  const [offlineDismissed, setOfflineDismissed] = useState(false);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(
    null,
  );
  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(
    undefined,
  );

  useEffect(() => {
    const handleOffline = () => {
      setIsOffline(true);
      setOfflineDismissed(false);
    };

    const handleOnline = () => {
      setIsOffline(false);
      setOfflineDismissed(false);
      void registrationRef.current?.update().catch(() => {});
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => {
    const canRegisterSw =
      forceEnableSw ||
      (typeof navigator !== 'undefined' && 'serviceWorker' in navigator);
    if (!canRegisterSw) return;

    const updateSw = registerSwFn({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
      },
      onRegisteredSW(_swUrl, registration) {
        registrationRef.current = registration;
      },
    });

    updateSwRef.current = updateSw;

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine &&
        registrationRef.current
      ) {
        void registrationRef.current.update().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [forceEnableSw, registerSwFn]);

  const dismissOffline = useCallback(() => {
    setOfflineDismissed(true);
  }, []);

  const dismissUpdate = useCallback(() => {
    setNeedRefresh(false);
  }, []);

  const updateNow = useCallback(async () => {
    if (!updateSwRef.current || isUpdating) return;
    setIsUpdating(true);
    try {
      await updateSwRef.current(true);
    } catch {
      setIsUpdating(false);
    }
  }, [isUpdating]);

  return {
    isOffline,
    showOfflineToast: isOffline && !offlineDismissed,
    dismissOffline,
    needRefresh,
    isUpdating,
    updateNow,
    dismissUpdate,
  };
}
