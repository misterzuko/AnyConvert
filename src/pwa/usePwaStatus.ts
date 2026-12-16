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
  type OfflinePrefetchProgress,
  type OfflinePrefetchSummary,
  type PrefetchOfflineAssetsOptions,
} from './offlineCache';

export type RegisterSwFn = (
  options?: RegisterSWOptions,
) => (reloadPage?: boolean) => Promise<void>;

export type PrefetchOfflineAssetsFn = (
  options?: PrefetchOfflineAssetsOptions,
) => Promise<OfflinePrefetchSummary>;

export const INSTALL_DISMISSED_SESSION_KEY = 'anyconvert.pwaInstallDismissed';
export const FULL_OFFLINE_READY_STORAGE_KEY = 'anyconvert.fullOfflineReady';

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
  cachingProgress: OfflinePrefetchProgress | null;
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

function readFullOfflineReadyMarker(): string | null {
  try {
    return window.localStorage.getItem(FULL_OFFLINE_READY_STORAGE_KEY);
  } catch {
    return null;
  }
}

function readFullOfflineReady(): boolean {
  const marker = readFullOfflineReadyMarker();
  return typeof marker === 'string' && marker.length > 0;
}

function writeFullOfflineReady(version?: string): void {
  try {
    window.localStorage.setItem(
      FULL_OFFLINE_READY_STORAGE_KEY,
      version && version.length > 0 ? version : '1',
    );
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
  const [cachingProgress, setCachingProgress] =
    useState<OfflinePrefetchProgress | null>(null);
  const [offlineReady, setOfflineReady] = useState<boolean>(
    () => isAppInstalled() && readFullOfflineReady(),
  );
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
  const attemptedOnlineCycleRef = useRef(false);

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

    attemptedOnlineCycleRef.current = true;
    isWarmingRef.current = true;
    const hadPreviousReady = readFullOfflineReady();
    if (!hadPreviousReady) {
      setIsWarmingFullOffline(true);
    }
    setCachingProgress(null);

    try {
      const summary = await prefetchOfflineAssetsFn({
        onProgress(progress) {
          if (!mountedRef.current) return;
          setIsWarmingFullOffline(true);
          setCachingProgress(progress);
        },
      });
      if (!mountedRef.current) return;

      if (summary.total > 0 && summary.failed === 0) {
        warmedFullOfflineRef.current = true;
        const previousMarker = readFullOfflineReadyMarker();
        const nextMarker =
          summary.version && summary.version.length > 0 ? summary.version : '1';
        writeFullOfflineReady(summary.version);
        setOfflineReady(true);
        if (
          !previousMarker ||
          summary.downloaded > 0 ||
          previousMarker !== nextMarker
        ) {
          setShowOfflineReadyToast(true);
        }
      }
    } finally {
      isWarmingRef.current = false;
      if (mountedRef.current) {
        setIsWarmingFullOffline(false);
        setCachingProgress(null);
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
    if (installed && !isOffline && !attemptedOnlineCycleRef.current) {
      void triggerFullOfflineWarmup();
    }
  }, [installed, isOffline, triggerFullOfflineWarmup]);

  useEffect(() => {
    const handleOffline = () => {
      setIsOffline(true);
      setOfflineDismissed(false);
    };

    const handleOnline = () => {
      attemptedOnlineCycleRef.current = false;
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
        if (isAppInstalled() && warmedFullOfflineRef.current) {
          setOfflineReady(true);
        }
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
            } else if (installingWorker.state === 'redundant') {
              setIsSwInstalling(false);
            }
          };
          installingWorker.addEventListener('statechange', handleStateChange);
        } else if (registration?.active && isAppInstalled() && readFullOfflineReady()) {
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
  const isFullOfflineInstalled = installed && offlineReady;

  return {
    isOffline,
    showOfflineToast: isOffline && !offlineDismissed && !isFullOfflineInstalled,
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
    cachingProgress,
    offlineReady,
    showOfflineReadyToast,
    dismissOfflineReady,
  };
}
