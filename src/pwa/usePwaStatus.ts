import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { registerSW, type RegisterSWOptions } from 'virtual:pwa-register';
import {
  clearInstallPromptEvent,
  getInstallPromptEvent,
  isAppInstalled,
  isIosSafariNotStandalone,
  markAppInstalled,
  subscribeInstallPrompt,
} from './installPromptStore';
import {
  prefetchAllOfflineAssets,
  type OfflinePrefetchSummary,
} from './offlineCache';

export type RegisterSwFn = (
  options?: RegisterSWOptions,
) => (reloadPage?: boolean) => Promise<void>;

export type PrefetchOfflineAssetsFn = () => Promise<OfflinePrefetchSummary>;

export const INSTALL_DISMISSED_SESSION_KEY = 'anyconvert.pwaInstallDismissed';

export interface PwaStatus {
  isOffline: boolean;
  showOfflineToast: boolean;
  dismissOffline: () => void;
  needRefresh: boolean;
  isUpdating: boolean;
  updateNow: () => Promise<void>;
  dismissUpdate: () => void;
  canInstall: boolean;
  canTriggerNativeInstall: boolean;
  isIosInstallHint: boolean;
  showInstallPrompt: boolean;
  isInstalling: boolean;
  installApp: () => Promise<void>;
  dismissInstall: () => void;
  isCachingOffline: boolean;
  offlineReady: boolean;
  showOfflineReadyToast: boolean;
  dismissOfflineReady: () => void;
}

export interface UsePwaStatusOptions {
  registerSwFn?: RegisterSwFn;
  forceEnableSw?: boolean;
  prefetchOfflineAssetsFn?: PrefetchOfflineAssetsFn;
}

function getInitialOfflineState(): boolean {
  if (typeof navigator === 'undefined') return false;
  return !navigator.onLine;
}

function readInstallDismissed(): boolean {
  try {
    return window.sessionStorage.getItem(INSTALL_DISMISSED_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function writeInstallDismissed(): void {
  try {
    window.sessionStorage.setItem(INSTALL_DISMISSED_SESSION_KEY, '1');
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

/**
 * Tracks browser online/offline status, PWA installability, adaptive offline
 * precaching (App Shell only in browser; full asset bundle once installed),
 * and Service Worker update availability.
 */
export function usePwaStatus(options: UsePwaStatusOptions = {}): PwaStatus {
  const {
    registerSwFn = registerSW,
    forceEnableSw = false,
    prefetchOfflineAssetsFn = prefetchAllOfflineAssets,
  } = options;

  const [isOffline, setIsOffline] = useState<boolean>(getInitialOfflineState);
  const [offlineDismissed, setOfflineDismissed] = useState(false);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  const [hasNativePrompt, setHasNativePrompt] = useState<boolean>(
    () => getInstallPromptEvent() !== null,
  );
  const [installed, setInstalled] = useState<boolean>(isAppInstalled);
  const [isIosInstallHint, setIsIosInstallHint] = useState<boolean>(
    isIosSafariNotStandalone,
  );
  const [installDismissed, setInstallDismissed] =
    useState<boolean>(readInstallDismissed);
  const [isInstalling, setIsInstalling] = useState(false);

  const [isSwInstalling, setIsSwInstalling] = useState(false);
  const [isWarmingFullOffline, setIsWarmingFullOffline] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [showOfflineReadyToast, setShowOfflineReadyToast] = useState(false);

  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(
    null,
  );
  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(
    undefined,
  );
  const mountedRef = useRef(true);
  const isWarmingRef = useRef(false);
  const warmedFullOfflineRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const triggerFullOfflineWarmup = useCallback(async () => {
    if (
      isWarmingRef.current ||
      warmedFullOfflineRef.current ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      return;
    }

    isWarmingRef.current = true;
    setIsWarmingFullOffline(true);

    try {
      const summary = await prefetchOfflineAssetsFn();
      if (!mountedRef.current) return;

      if (summary.total > 0 && summary.failed === 0) {
        warmedFullOfflineRef.current = true;
        setOfflineReady(true);
        setShowOfflineReadyToast(true);
      }
    } finally {
      isWarmingRef.current = false;
      if (mountedRef.current) {
        setIsWarmingFullOffline(false);
      }
    }
  }, [prefetchOfflineAssetsFn]);

  useEffect(() => {
    const syncInstallState = () => {
      setHasNativePrompt(getInstallPromptEvent() !== null);
      setInstalled(isAppInstalled());
      setIsIosInstallHint(isIosSafariNotStandalone());
    };

    syncInstallState();
    return subscribeInstallPrompt(syncInstallState);
  }, []);

  // Only download all converter modules/workers/fonts/images once the app is installed.
  // Non-installed browser visitors stay on lightweight App-Shell precache + on-demand caching.
  useEffect(() => {
    if (installed && !isOffline) {
      void triggerFullOfflineWarmup();
    }
  }, [installed, isOffline, triggerFullOfflineWarmup]);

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

    let installingWorker: ServiceWorker | null = null;
    let handleStateChange: (() => void) | null = null;

    const updateSw = registerSwFn({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
      },
      onOfflineReady() {
        setIsSwInstalling(false);
        setOfflineReady(true);
        setShowOfflineReadyToast(true);
      },
      onRegisteredSW(_swUrl, registration) {
        registrationRef.current = registration;
        if (registration?.installing) {
          setIsSwInstalling(true);
          installingWorker = registration.installing;
          handleStateChange = () => {
            if (!installingWorker) return;
            if (installingWorker.state === 'activated') {
              setIsSwInstalling(false);
              setOfflineReady(true);
            } else if (installingWorker.state === 'redundant') {
              setIsSwInstalling(false);
            }
          };
          installingWorker.addEventListener('statechange', handleStateChange);
        } else if (registration?.active) {
          setOfflineReady(true);
        }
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
      if (installingWorker && handleStateChange) {
        installingWorker.removeEventListener(
          'statechange',
          handleStateChange,
        );
      }
    };
  }, [forceEnableSw, registerSwFn]);

  useEffect(() => {
    if (!showOfflineReadyToast) return;
    const timer = window.setTimeout(() => {
      setShowOfflineReadyToast(false);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [showOfflineReadyToast]);

  const dismissOffline = useCallback(() => {
    setOfflineDismissed(true);
  }, []);

  const dismissUpdate = useCallback(() => {
    setNeedRefresh(false);
  }, []);

  const dismissOfflineReady = useCallback(() => {
    setShowOfflineReadyToast(false);
  }, []);

  const dismissInstall = useCallback(() => {
    setInstallDismissed(true);
    writeInstallDismissed();
  }, []);

  const installApp = useCallback(async () => {
    const promptEvent = getInstallPromptEvent();
    if (!promptEvent || isInstalling) return;
    setIsInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        markAppInstalled();
        void triggerFullOfflineWarmup();
      } else {
        clearInstallPromptEvent();
        setInstallDismissed(true);
        writeInstallDismissed();
      }
    } catch {
      clearInstallPromptEvent();
    } finally {
      setIsInstalling(false);
    }
  }, [isInstalling, triggerFullOfflineWarmup]);

  const updateNow = useCallback(async () => {
    if (!updateSwRef.current || isUpdating) return;
    setIsUpdating(true);
    try {
      await updateSwRef.current(true);
    } catch {
      setIsUpdating(false);
    }
  }, [isUpdating]);

  const canTriggerNativeInstall = !installed && hasNativePrompt;
  const canInstall = !installed && (hasNativePrompt || isIosInstallHint);
  const showInstallPrompt = canInstall && !installDismissed;

  return {
    isOffline,
    showOfflineToast: isOffline && !offlineDismissed,
    dismissOffline,
    needRefresh,
    isUpdating,
    updateNow,
    dismissUpdate,
    canInstall,
    canTriggerNativeInstall,
    isIosInstallHint,
    showInstallPrompt,
    isInstalling,
    installApp,
    dismissInstall,
    isCachingOffline: isSwInstalling || isWarmingFullOffline,
    offlineReady,
    showOfflineReadyToast,
    dismissOfflineReady,
  };
}
