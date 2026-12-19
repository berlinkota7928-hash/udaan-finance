import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __udaanDeferredPrompt?: BeforeInstallPromptEvent | null;
    __udaanAppInstalled?: boolean;
  }
}

// Preserve prompt & install state globally so unmounting/remounting components never miss events
let globalDeferredPrompt: BeforeInstallPromptEvent | null =
  typeof window !== 'undefined' ? window.__udaanDeferredPrompt || null : null;
let globalJustInstalled =
  typeof window !== 'undefined' ? Boolean(window.__udaanAppInstalled) : false;
let globalPromptDismissed = false;
const pwaListeners = new Set<() => void>();

function notifyPwaListeners(): void {
  pwaListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore subscriber cleanup races
    }
  });
}

function syncFromWindowEarlyCapture(): void {
  if (typeof window === 'undefined') return;
  if (window.__udaanDeferredPrompt && !globalDeferredPrompt) {
    globalDeferredPrompt = window.__udaanDeferredPrompt;
    globalPromptDismissed = false;
  }
  if (window.__udaanAppInstalled && !globalJustInstalled) {
    globalDeferredPrompt = null;
    globalJustInstalled = true;
  }
}

if (typeof window !== 'undefined') {
  syncFromWindowEarlyCapture();

  window.addEventListener('udaan_beforeinstallprompt_captured', () => {
    syncFromWindowEarlyCapture();
    notifyPwaListeners();
  });

  window.addEventListener('udaan_appinstalled_captured', () => {
    syncFromWindowEarlyCapture();
    notifyPwaListeners();
  });

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    const bip = e as BeforeInstallPromptEvent;
    window.__udaanDeferredPrompt = bip;
    globalDeferredPrompt = bip;
    globalPromptDismissed = false;
    notifyPwaListeners();
  });

  window.addEventListener('appinstalled', () => {
    window.__udaanDeferredPrompt = null;
    window.__udaanAppInstalled = true;
    globalDeferredPrompt = null;
    globalJustInstalled = true;
    globalPromptDismissed = false;
    notifyPwaListeners();
  });
}

export function getShareableAppUrl(query?: Record<string, string>): string {
  if (typeof window === 'undefined') return '';
  const hostname = window.location.hostname;
  const isCloudRunner = hostname.includes('run.app') || hostname.includes('ais-dev') || hostname.includes('preview');
  const baseOrigin = isCloudRunner ? window.location.origin : window.location.origin;
  const base = baseOrigin + '/';
  if (!query) return `${base}?app=1`;
  const params = new URLSearchParams(query);
  return `${base}?${params.toString()}`;
}

export function getAndroidChromeIntentUrl(query: Record<string, string> = { install: '1' }): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(query).toString();
  const hostAndPath = `${window.location.host}/?${params}`;
  const fallback = encodeURIComponent(getShareableAppUrl(query));
  return `intent://${hostAndPath}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
}

export function clearJustInstalledFlag(): void {
  globalJustInstalled = false;
  if (typeof window !== 'undefined') {
    window.__udaanAppInstalled = false;
  }
  notifyPwaListeners();
}

export function openInstallGuideDialog(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('udaan_open_install_guide'));
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    syncFromWindowEarlyCapture();
    return globalDeferredPrompt;
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });
  const [justInstalled, setJustInstalled] = useState<boolean>(() => globalJustInstalled);
  const [wasDismissed, setWasDismissed] = useState<boolean>(() => globalPromptDismissed);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);
  const [swReady, setSwReady] = useState(false);

  useEffect(() => {
    const checkStandalone = () => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standalone);
    };

    checkStandalone();
    syncFromWindowEarlyCapture();
    if (globalDeferredPrompt) {
      setDeferredPrompt(globalDeferredPrompt);
    }

    const mqStandalone = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = () => checkStandalone();
    mqStandalone.addEventListener?.('change', onDisplayModeChange);

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice =
      /iphone|ipad|ipod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    const androidDevice = /android/.test(ua);
    const webView =
      /; wv\)/.test(ua) ||
      /fban|fbav|instagram|line|snapchat|gsa\/|whatsapp|micromessenger/.test(ua);

    setIsIOS(iosDevice);
    setIsAndroid(androidDevice);
    setIsInAppBrowser(webView);

    const syncGlobal = () => {
      syncFromWindowEarlyCapture();
      setDeferredPrompt(globalDeferredPrompt);
      setJustInstalled(globalJustInstalled);
      setWasDismissed(globalPromptDismissed);
      if (globalJustInstalled) {
        setIsInstalled(true);
      }
    };
    pwaListeners.add(syncGlobal);

    const checkSwState = () => {
      if (!('serviceWorker' in navigator)) return;
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          if (regs.some((r) => Boolean(r.active)) || Boolean(navigator.serviceWorker.controller)) {
            setSwReady(true);
          }
        })
        .catch(() => {});
      navigator.serviceWorker.ready
        .then(() => setSwReady(true))
        .catch(() => {});
    };

    checkSwState();
    const onControllerChange = () => setSwReady(true);
    navigator.serviceWorker?.addEventListener?.('controllerchange', onControllerChange);

    return () => {
      pwaListeners.delete(syncGlobal);
      mqStandalone.removeEventListener?.('change', onDisplayModeChange);
      navigator.serviceWorker?.removeEventListener?.('controllerchange', onControllerChange);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    syncFromWindowEarlyCapture();
    const promptEvent = deferredPrompt || globalDeferredPrompt || window.__udaanDeferredPrompt;
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      globalDeferredPrompt = null;
      window.__udaanDeferredPrompt = null;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        globalJustInstalled = true;
        globalPromptDismissed = false;
        window.__udaanAppInstalled = true;
        setJustInstalled(true);
        setIsInstalled(true);
        setWasDismissed(false);
        notifyPwaListeners();
        return 'accepted';
      }
      globalPromptDismissed = true;
      setWasDismissed(true);
      notifyPwaListeners();
      return 'dismissed';
    } catch {
      globalDeferredPrompt = null;
      window.__udaanDeferredPrompt = null;
      setDeferredPrompt(null);
      notifyPwaListeners();
      return 'unavailable';
    }
  };

  return {
    isInstallable: !!(deferredPrompt || globalDeferredPrompt),
    isInstalled,
    justInstalled,
    wasDismissed,
    isIOS,
    isAndroid,
    isInAppBrowser,
    isInIframe,
    swReady,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
