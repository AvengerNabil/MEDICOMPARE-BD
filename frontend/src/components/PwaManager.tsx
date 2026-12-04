'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Download, RefreshCw, WifiOff, Wifi, X, Share, PlusSquare, Smartphone } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

const DISMISS_STORAGE_KEY = 'medicompare_pwa_install_dismissed_at';
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const PwaManager: React.FC = () => {
  const { locale } = useLanguage();

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [justReconnected, setJustReconnected] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  const wasRecentlyDismissed = useCallback(() => {
    try {
      const ts = Number(localStorage.getItem(DISMISS_STORAGE_KEY) || 0);
      return ts > 0 && Date.now() - ts < DISMISS_TTL_MS;
    } catch {
      return false;
    }
  }, []);

  const dismissInstall = () => {
    setShowInstallBanner(false);
    setShowIosGuide(false);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage restrictions in private browsing
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // 1. Detect standalone display mode (already installed)
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    // 2. Detect iOS Safari (manual "Add to Home Screen" flow)
    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
    const iosSafari = isIos && isSafari && !standalone;
    setIsIosSafari(iosSafari);

    if (iosSafari && !wasRecentlyDismissed()) {
      const timer = setTimeout(() => setShowInstallBanner(true), 4500);
      return () => clearTimeout(timer);
    }
  }, [wasRecentlyDismissed]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // 3. Online / Offline status tracking
    setIsOnline(navigator.onLine);

    const handleOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      setTimeout(() => setJustReconnected(false), 3500);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setJustReconnected(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // 4. Capture Chromium / Edge / Android beforeinstallprompt event
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      setDeferredPrompt(promptEvent);
      if (!wasRecentlyDismissed()) {
        setShowInstallBanner(true);
      }
      window.dispatchEvent(new CustomEvent('medicompare:pwa-installable', { detail: true }));
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowInstallBanner(false);
      setShowIosGuide(false);
      setIsStandalone(true);
      window.dispatchEvent(new CustomEvent('medicompare:pwa-installable', { detail: false }));
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    // 5. Register Service Worker safely with controlled update detection
    let refreshing = false;
    const handleControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

      const registerSw = async () => {
        try {
          const registration = await navigator.serviceWorker.register('/sw.js', {
            scope: '/',
            updateViaCache: 'none',
          });

          if (registration.waiting) {
            setWaitingWorker(registration.waiting);
          }

          registration.addEventListener('updatefound', () => {
            const newWorker = registration.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                setWaitingWorker(newWorker);
              }
            });
          });
        } catch (err) {
          console.warn('[PWA] Service Worker registration skipped:', err);
        }
      };

      if (document.readyState === 'complete') {
        registerSw();
      } else {
        window.addEventListener('load', registerSw, { once: true });
      }
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      }
    };
  }, [wasRecentlyDismissed]);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setShowInstallBanner(false);
      }
      setDeferredPrompt(null);
    } else if (isIosSafari) {
      setShowIosGuide(true);
    }
  };

  // Allow Navbar or any component to trigger install prompt on demand
  useEffect(() => {
    const triggerInstall = () => {
      if (deferredPrompt) {
        handleInstallClick();
      } else if (isIosSafari) {
        setShowIosGuide(true);
      }
    };
    window.addEventListener('medicompare:trigger-install', triggerInstall);
    return () => window.removeEventListener('medicompare:trigger-install', triggerInstall);
  });

  const handleApplyUpdate = () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    }
  };

  return (
    <>
      {/* 1. Offline / Reconnected Status Pill (ensures cached data is never mistaken for live data) */}
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 z-[60] -translate-x-1/2 flex items-center space-x-2 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 shadow-elevated"
        >
          <WifiOff className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          <span>
            {locale === 'bn'
              ? 'অফলাইন মোড — লাইভ মূল্য জানতে ইন্টারনেট সংযোগ প্রয়োজন'
              : 'Offline mode — live medicine prices require an internet connection'}
          </span>
        </div>
      )}

      {isOnline && justReconnected && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 z-[60] -translate-x-1/2 flex items-center space-x-2 rounded-full border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 shadow-elevated"
        >
          <Wifi className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          <span>{locale === 'bn' ? 'ইন্টারনেট সংযোগ ফিরে এসেছে' : 'Back online — live prices active'}</span>
        </div>
      )}

      {/* 2. Safe Service Worker Update Toast */}
      {waitingWorker && (
        <div
          role="alert"
          className="fixed bottom-4 right-4 z-[65] flex max-w-sm items-center space-x-3 rounded-2xl border border-brand-teal/30 bg-brand-navy p-4 text-white shadow-elevated animate-fadeIn"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-teal/20">
            <RefreshCw className="h-4 w-4 text-brand-mint" />
          </div>
          <div className="flex-1 text-xs">
            <p className="font-bold text-white">
              {locale === 'bn' ? 'নতুন ভার্সন প্রস্তুত' : 'App Update Available'}
            </p>
            <p className="mt-0.5 text-slate-300">
              {locale === 'bn'
                ? 'সর্বশেষ ফিচার ও ডেটা পেতে আপডেট করুন।'
                : 'Refresh safely to load the latest MediCompare BD update.'}
            </p>
          </div>
          <button
            onClick={handleApplyUpdate}
            className="shrink-0 rounded-lg bg-brand-teal px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-brand-tealHover"
          >
            {locale === 'bn' ? 'আপডেট' : 'Update'}
          </button>
        </div>
      )}

      {/* 3. Smart "Install App" Banner (Hidden in standalone mode) */}
      {!isStandalone && showInstallBanner && (deferredPrompt || isIosSafari) && !waitingWorker && (
        <div className="fixed bottom-4 left-4 right-4 z-[55] mx-auto max-w-md rounded-2xl border border-brand-border bg-white/95 p-4 shadow-elevated backdrop-blur-md sm:left-6 sm:right-auto sm:mx-0 animate-fadeIn">
          <div className="flex items-start space-x-3">
            <img
              src="/icons/icon-96x96.png"
              alt="MediCompare BD"
              width={44}
              height={44}
              className="h-11 w-11 shrink-0 rounded-xl shadow-subtle"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <p className="text-sm font-extrabold text-brand-navy truncate">
                  {locale === 'bn' ? 'MediCompare BD অ্যাপ ইনস্টল করুন' : 'Install MediCompare BD App'}
                </p>
                <button
                  onClick={dismissInstall}
                  aria-label="Dismiss install prompt"
                  className="ml-2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-0.5 text-xs text-brand-muted">
                {locale === 'bn'
                  ? 'হোম স্ক্রিন থেকে দ্রুত ২১,৬৪৬+ ওষুধের দাম তুলনা করুন।'
                  : 'Fast standalone access to 21,646+ medicines right from your home screen.'}
              </p>
              <div className="mt-3 flex items-center space-x-2">
                <button
                  onClick={handleInstallClick}
                  className="inline-flex items-center space-x-1.5 rounded-xl bg-brand-teal px-3.5 py-1.5 text-xs font-semibold text-white shadow-subtle transition-all hover:bg-brand-tealHover active:scale-95"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{locale === 'bn' ? 'ইনস্টল করুন' : 'Install App'}</span>
                </button>
                <button
                  onClick={dismissInstall}
                  className="rounded-xl px-3 py-1.5 text-xs font-medium text-brand-muted hover:bg-slate-100"
                >
                  {locale === 'bn' ? 'পরে' : 'Not now'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. iOS Safari Step-by-Step Installation Modal */}
      {showIosGuide && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-end justify-center bg-brand-deepNavy/60 p-4 backdrop-blur-sm sm:items-center"
        >
          <div className="w-full max-w-sm rounded-2xl border border-brand-border bg-white p-6 shadow-elevated animate-fadeIn">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Smartphone className="h-5 w-5 text-brand-teal" />
                <h2 className="text-base font-extrabold text-brand-navy">
                  {locale === 'bn' ? 'iPhone / iPad-এ ইনস্টল করুন' : 'Install on iPhone & iPad'}
                </h2>
              </div>
              <button
                onClick={() => setShowIosGuide(false)}
                aria-label="Close iOS instructions"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-4 space-y-3 text-xs text-brand-text">
              <li className="flex items-start space-x-2.5 rounded-xl bg-slate-50 p-3">
                <Share className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
                <span>
                  {locale === 'bn'
                    ? '১. Safari ব্রাউজারের নিচে Share আইকনে ট্যাপ করুন।'
                    : '1. Tap the Share button in Safari’s bottom toolbar.'}
                </span>
              </li>
              <li className="flex items-start space-x-2.5 rounded-xl bg-slate-50 p-3">
                <PlusSquare className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
                <span>
                  {locale === 'bn'
                    ? '২. নিচে স্ক্রল করে "Add to Home Screen" সিলেক্ট করুন।'
                    : '2. Scroll down and tap "Add to Home Screen".'}
                </span>
              </li>
              <li className="flex items-start space-x-2.5 rounded-xl bg-slate-50 p-3">
                <Download className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
                <span>
                  {locale === 'bn'
                    ? '৩. ওপরে ডানদিকে "Add" বাটনে ট্যাপ করলেই অ্যাপটি যুক্ত হয়ে যাবে।'
                    : '3. Tap "Add" in the top-right corner to launch MediCompare BD in standalone mode.'}
                </span>
              </li>
            </ol>

            <button
              onClick={dismissInstall}
              className="mt-5 w-full rounded-xl bg-brand-navy py-2.5 text-xs font-semibold text-white hover:bg-brand-deepNavy"
            >
              {locale === 'bn' ? 'বুঝেছি' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
