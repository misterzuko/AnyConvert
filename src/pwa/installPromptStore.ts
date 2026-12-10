export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

type InstallPromptListener = () => void;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedInSession = false;
const listeners = new Set<InstallPromptListener>();
let initialized = false;

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const matchMediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navigatorStandalone =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return matchMediaStandalone || navigatorStandalone;
}

export function isIosSafariNotStandalone(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return false;
  }
  if (isStandaloneMode() || installedInSession) return false;
  const ua = navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isSafari;
}

function handleBeforeInstallPrompt(event: Event): void {
  const promptEvent = event as BeforeInstallPromptEvent;
  if (typeof promptEvent.prompt !== 'function') return;
  promptEvent.preventDefault();
  deferredPrompt = promptEvent;
  notifyListeners();
}

function handleAppInstalled(): void {
  deferredPrompt = null;
  installedInSession = true;
  notifyListeners();
}

export function initInstallPromptStore(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);
}

export function subscribeInstallPrompt(
  listener: InstallPromptListener,
): () => void {
  initInstallPromptStore();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getInstallPromptEvent(): BeforeInstallPromptEvent | null {
  return deferredPrompt;
}

export function isAppInstalled(): boolean {
  return installedInSession || isStandaloneMode();
}

export function clearInstallPromptEvent(): void {
  deferredPrompt = null;
  notifyListeners();
}

export function markAppInstalled(): void {
  deferredPrompt = null;
  installedInSession = true;
  notifyListeners();
}

export function resetInstallPromptStoreForTest(): void {
  deferredPrompt = null;
  installedInSession = false;
  notifyListeners();
}

initInstallPromptStore();
