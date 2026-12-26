'use client';

import { useEffect } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __feedback360InstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function PwaRegister() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('Service worker registration failed:', err);
      });
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__feedback360InstallPrompt = e as BeforeInstallPromptEvent;
      window.dispatchEvent(new CustomEvent('feedback360-install-available'));
    };

    const onAppInstalled = () => {
      window.__feedback360InstallPrompt = null;
      window.dispatchEvent(new CustomEvent('feedback360-installed'));
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  return null;
}
