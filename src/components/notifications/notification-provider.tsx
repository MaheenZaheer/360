'use client';

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { useBusiness } from '@/lib/hooks/use-business';
import { createClient } from '@/lib/supabase/client';
import type { AppNotification } from '@/lib/types';
import { timeAgo } from '@/lib/utils';
import { AlertTriangle, MessageSquare, Sparkles, Upload, X } from 'lucide-react';

interface NotificationContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  migrationRequired: boolean;
  refreshNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

const MAX_VISIBLE_POPUPS = 3;
const POPUP_DURATION_MS = 7500;
const SEEN_POPUP_STORAGE_KEY = 'feedback360_seen_popups_v1';

function getStoredSeenIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.sessionStorage.getItem(SEEN_POPUP_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function persistSeenIds(ids: Set<string>) {
  if (typeof window === 'undefined') return;
  try {
    const arr = Array.from(ids).slice(-100);
    window.sessionStorage.setItem(SEEN_POPUP_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // ignore storage errors
  }
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { business } = useBusiness();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [popups, setPopups] = useState<AppNotification[]>([]);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef<boolean>(false);
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const dismissPopup = useCallback((id: string) => {
    setPopups((prev) => prev.filter((p) => p.id !== id));
    if (timersRef.current[id]) {
      clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
    }
  }, []);

  const enqueuePopup = useCallback(
    (notif: AppNotification) => {
      if (notif.is_read) return;
      if (seenIdsRef.current.has(notif.id)) return;

      seenIdsRef.current.add(notif.id);
      persistSeenIds(seenIdsRef.current);

      setPopups((prev) => {
        if (prev.some((p) => p.id === notif.id)) return prev;
        return [notif, ...prev].slice(0, MAX_VISIBLE_POPUPS);
      });

      timersRef.current[notif.id] = setTimeout(() => {
        dismissPopup(notif.id);
      }, POPUP_DURATION_MS);
    },
    [dismissPopup]
  );

  const refreshNotifications = useCallback(async () => {
    if (!business?.id || business.id === 'default') return;
    try {
      const res = await fetch(`/api/notifications?business_id=${encodeURIComponent(business.id)}`);
      if (!res.ok) return;
      const json = await res.json();
      if (!json.success) return;

      const list: AppNotification[] = json.notifications || [];
      setNotifications(list);
      setUnreadCount(json.unreadCount || 0);
      setMigrationRequired(Boolean(json.migrationRequired));

      if (!initializedRef.current) {
        // On initial load, mark existing unread items as seen for popups so we don't spam old alerts,
        // unless they arrived in the last 15 seconds.
        const stored = getStoredSeenIds();
        const now = Date.now();
        list.forEach((n) => {
          const ageMs = now - new Date(n.created_at).getTime();
          if (ageMs < 15000 && !n.is_read && !stored.has(n.id)) {
            enqueuePopup(n);
          } else {
            seenIdsRef.current.add(n.id);
          }
        });
        stored.forEach((id) => seenIdsRef.current.add(id));
        persistSeenIds(seenIdsRef.current);
        initializedRef.current = true;
      } else {
        // Subsequent updates: show popup for any newly arrived unread notifications
        list
          .filter((n) => !n.is_read && !seenIdsRef.current.has(n.id))
          .slice(0, MAX_VISIBLE_POPUPS)
          .forEach((n) => enqueuePopup(n));
      }
    } catch {
      // ignore background poll errors
    }
  }, [business?.id, enqueuePopup]);

  useEffect(() => {
    initializedRef.current = false;
    seenIdsRef.current = getStoredSeenIds();
    refreshNotifications();

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshNotifications();
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [refreshNotifications]);

  // Supabase Realtime subscription for immediate popup delivery
  useEffect(() => {
    if (!business?.id || business.id === 'default') return;
    const supabase = createClient();
    const channel = supabase
      .channel(`notifications:${business.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `business_id=eq.${business.id}`,
        },
        (payload) => {
          const inserted = payload.new as AppNotification | undefined;
          if (!inserted?.id) return;
          setNotifications((prev) => {
            if (prev.some((n) => n.id === inserted.id)) return prev;
            return [inserted, ...prev].slice(0, 30);
          });
          if (!inserted.is_read) {
            setUnreadCount((c) => c + 1);
            enqueuePopup(inserted);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [business?.id, enqueuePopup]);

  const markAsRead = useCallback(
    async (id: string) => {
      if (!business?.id) return;
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      dismissPopup(id);
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: business.id, id }),
      }).catch(() => undefined);
    },
    [business?.id, dismissPopup]
  );

  const markAllRead = useCallback(async () => {
    if (!business?.id) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    setPopups([]);
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: business.id, markAll: true }),
    }).catch(() => undefined);
  }, [business?.id]);

  const renderPopupIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'negative_review':
        return (
          <div className="h-9 w-9 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="h-4.5 w-4.5" />
          </div>
        );
      case 'ai_complaint':
        return (
          <div className="h-9 w-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Sparkles className="h-4.5 w-4.5" />
          </div>
        );
      case 'csv_import':
        return (
          <div className="h-9 w-9 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
            <Upload className="h-4.5 w-4.5" />
          </div>
        );
      default:
        return (
          <div className="h-9 w-9 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
            <MessageSquare className="h-4.5 w-4.5" />
          </div>
        );
    }
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        migrationRequired,
        refreshNotifications,
        markAsRead,
        markAllRead,
      }}
    >
      {children}

      {/* Global Floating Notification Popups */}
      {popups.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
        >
          {popups.map((popup) => (
            <div
              key={popup.id}
              className="pointer-events-auto bg-white rounded-2xl border border-slate-200 shadow-2xl shadow-slate-900/15 p-3.5 flex items-start gap-3 transition-all"
            >
              <Link
                href={popup.link || '/reviews'}
                onClick={() => markAsRead(popup.id)}
                className="flex items-start gap-3 flex-1 min-w-0 group"
              >
                {renderPopupIcon(popup.type)}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-900 group-hover:text-indigo-600 transition-colors truncate">
                    {popup.title}
                  </p>
                  <p className="text-xs text-slate-600 line-clamp-2 mt-0.5 leading-relaxed">
                    {popup.message}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1">
                    {timeAgo(popup.created_at)} • Click to view
                  </p>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => dismissPopup(popup.id)}
                aria-label="Dismiss notification"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return ctx;
}
