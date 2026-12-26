'use client';

import React, { useEffect, useState } from 'react';
import { Menu, Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NotificationBell } from '@/components/notifications/notification-bell';

interface TopbarProps {
  onMenuToggle: () => void;
  title: string;
  userEmail?: string;
}

function Topbar({ onMenuToggle, title, userEmail }: TopbarProps) {
  const initials = userEmail ? userEmail.charAt(0).toUpperCase() : '?';
  const [canInstall, setCanInstall] = useState(false);

  useEffect(() => {
    setCanInstall(Boolean(window.__feedback360InstallPrompt));
    const onAvail = () => setCanInstall(true);
    const onInstalled = () => setCanInstall(false);
    window.addEventListener('feedback360-install-available', onAvail);
    window.addEventListener('feedback360-installed', onInstalled);
    return () => {
      window.removeEventListener('feedback360-install-available', onAvail);
      window.removeEventListener('feedback360-installed', onInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    const promptEvent = window.__feedback360InstallPrompt;
    if (!promptEvent) return;
    await promptEvent.prompt();
    const res = await promptEvent.userChoice;
    if (res.outcome === 'accepted') setCanInstall(false);
  };

  return (
    <header className="fixed top-0 right-0 left-0 lg:left-64 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 flex items-center justify-between px-4 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuToggle}
          className="lg:hidden p-2 -ml-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
          aria-label="Toggle sidebar"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">{title}</h1>
      </div>

      <div className="flex items-center gap-2.5">
        {canInstall && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Install App
          </button>
        )}

        <NotificationBell />

        <div
          className={cn(
            'h-8 w-8 rounded-full bg-indigo-600 flex items-center justify-center text-sm font-semibold text-white shrink-0'
          )}
          title={userEmail}
        >
          {initials}
        </div>
      </div>
    </header>
  );
}

export { Topbar };
