import React, { useEffect, useState } from 'react';
import { Download, WifiOff } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'full' }> = ({
  variant = 'full',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return variant === 'full' ? (
      <span className="text-xs text-[var(--folio-stone)]">Installed on this device</span>
    ) : null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-3.5 py-2 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-bronze)] whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 text-[var(--folio-bronze-deep)]" />
        Install Folio App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-3.5 py-2 text-xs font-medium text-[var(--folio-ink)] transition hover:border-[var(--folio-bronze)] whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-[var(--folio-bronze-deep)]" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Folio on iPhone or iPad"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          >
            <div className="w-full max-w-sm rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6 shadow-xl">
              <h3 className="text-lg font-semibold text-[var(--folio-ink)]">
                Install Folio on iPhone or iPad
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[var(--folio-stone)]">
                1. Tap the <strong className="text-[var(--folio-ink)]">Share</strong> button in
                Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap{' '}
                <strong className="text-[var(--folio-ink)]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[var(--folio-ink)] px-4 py-2 text-sm font-medium text-[var(--folio-bg)] transition hover:opacity-90"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return variant === 'full' ? (
    <span className="text-xs text-[var(--folio-stone)]">
      Use your browser&apos;s address-bar install icon to install Folio offline.
    </span>
  ) : null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-surface)] px-3 py-2 text-xs font-medium text-[var(--folio-ink)] shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 text-[var(--folio-bronze-deep)]" />
      <span>Offline mode — local library available</span>
    </div>
  );
};
