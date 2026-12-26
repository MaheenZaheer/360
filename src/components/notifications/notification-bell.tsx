'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useBusiness } from '@/lib/hooks/use-business';
import type { AppNotification } from '@/lib/types';
import { timeAgo } from '@/lib/utils';
import { Bell, CheckCheck, AlertTriangle, MessageSquare, Sparkles, Upload } from 'lucide-react';

export function NotificationBell() {
  const { business } = useBusiness();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(async () => {
    if (!business?.id || business.id === 'default') return;
    try {
      const res = await fetch(`/api/notifications?business_id=${encodeURIComponent(business.id)}`);
      if (!res.ok) return;
      const json = await res.json();
      if (json.success) {
        setNotifications(json.notifications || []);
        setUnreadCount(json.unreadCount || 0);
        setMigrationRequired(Boolean(json.migrationRequired));
      }
    } catch {
      // ignore background poll errors
    }
  }, [business?.id]);

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadNotifications();
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const markAsRead = async (id: string) => {
    if (!business?.id) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: business.id, id }),
    }).catch(() => undefined);
  };

  const markAllRead = async () => {
    if (!business?.id) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: business.id, markAll: true }),
    }).catch(() => undefined);
  };

  const renderIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'negative_review':
        return <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />;
      case 'ai_complaint':
        return <Sparkles className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />;
      case 'csv_import':
        return <Upload className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />;
      default:
        return <MessageSquare className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />;
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          if (!open) loadNotifications();
        }}
        aria-label="Open notifications"
        className="relative p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
      >
        <Bell className="h-4.5 w-4.5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 h-4.5 min-w-4.5 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900">Notifications</h3>
              <p className="text-[11px] text-slate-500">
                {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {migrationRequired ? (
              <div className="p-4 text-xs text-amber-800 bg-amber-50">
                Run <code className="font-mono">supabase/migrations/002_upgrade_notifications_pwa_csv_demo.sql</code> in Supabase to store notifications.
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No notifications yet. New reviews, negative rating alerts, CSV imports, and AI alerts appear here.
              </div>
            ) : (
              notifications.map((n) => (
                <Link
                  key={n.id}
                  href={n.link || '/reviews'}
                  onClick={() => {
                    if (!n.is_read) markAsRead(n.id);
                    setOpen(false);
                  }}
                  className={`flex items-start gap-3 px-4 py-3 hover:bg-slate-50 transition-colors ${
                    !n.is_read ? 'bg-indigo-50/40' : ''
                  }`}
                >
                  {renderIcon(n.type)}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 truncate">{n.title}</p>
                      {!n.is_read && (
                        <span className="h-2 w-2 rounded-full bg-indigo-600 shrink-0 mt-1" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{n.message}</p>
                    <p className="text-[10px] text-slate-400 mt-1">{timeAgo(n.created_at)}</p>
                  </div>
                </Link>
              ))
            )}
          </div>

          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <Link
              href="/settings#install-app"
              onClick={() => setOpen(false)}
              className="font-semibold text-indigo-600 hover:text-indigo-800"
            >
              Phone Push &amp; PWA Settings →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
