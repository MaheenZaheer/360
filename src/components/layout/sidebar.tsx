'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  MessageSquare,
  Link2,
  LayoutTemplate,
  Brain,
  BarChart3,
  Upload,
  Settings,
  LogOut,
  MessageSquareHeart,
  PlayCircle,
  Plus,
  Building2,
  X,
  Check,
  Smartphone,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { createClient } from '@/lib/supabase/client';
import { useBusiness } from '@/lib/hooks/use-business';
import { NICHE_LABELS } from '@/lib/niche-templates';
import type { BusinessNiche } from '@/lib/types';

interface SidebarProps {
  user: { email: string };
  open?: boolean;
  onClose?: () => void;
}

const navLinks = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/reviews', label: 'Reviews', icon: MessageSquare },
  { href: '/import', label: 'Import CSV', icon: Upload },
  { href: '/collect', label: 'Collect & QR', icon: Link2 },
  { href: '/templates', label: 'Templates', icon: LayoutTemplate },
  { href: '/analysis', label: 'AI Analysis', icon: Brain },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
  { href: '/settings', label: 'Settings', icon: Settings },
];

function Sidebar({ user, open, onClose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { business, businesses, switchBusiness, addBusinessToContext } = useBusiness();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newBizName, setNewBizName] = useState('');
  const [newBizNiche, setNewBizNiche] = useState<BusinessNiche>('restaurant');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  const handleCreateBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBizName.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch('/api/business/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newBizName.trim(), niche: newBizNiche }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.business) {
        throw new Error(json.error || 'Could not create business.');
      }
      addBusinessToContext(json.business);
      setNewBizName('');
      setShowCreateModal(false);
      if (onClose) onClose();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create business.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
        aria-label="Primary navigation"
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 shrink-0">
          <Link href="/dashboard" className="flex items-center gap-2.5" onClick={onClose}>
            <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <MessageSquareHeart className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold text-slate-900 tracking-tight">Feedback360</span>
          </Link>
          {onClose && (
            <button
              onClick={onClose}
              className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Business Switcher */}
        <div className="px-3 pt-3 pb-2 border-b border-slate-100">
          <div className="flex items-center justify-between px-1 mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Active Business
            </span>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              New
            </button>
          </div>
          <div className="relative">
            <Building2 className="h-4 w-4 text-indigo-600 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              aria-label="Select active business"
              value={business.id}
              onChange={(e) => {
                switchBusiness(e.target.value);
                if (onClose) onClose();
              }}
              className="w-full pl-8 pr-2.5 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer truncate"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {navLinks.map(({ href, label, icon: Icon }) => {
            const isActive = pathname === href || pathname.startsWith(href + '/');
            return (
              <Link
                key={href}
                href={href}
                onClick={onClose}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors',
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                )}
              >
                <Icon className={cn('h-4.5 w-4.5 shrink-0', isActive ? 'text-indigo-600' : 'text-slate-400')} />
                {label}
              </Link>
            );
          })}

          <div className="pt-3 mt-3 border-t border-slate-100 space-y-1">
            <Link
              href="/demo"
              onClick={onClose}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-amber-700 bg-amber-50/70 hover:bg-amber-100/80 border border-amber-200/70 transition-colors"
            >
              <PlayCircle className="h-4.5 w-4.5 shrink-0 text-amber-600" />
              <span>Explore Demo</span>
            </Link>
            <Link
              href="/settings#install-app"
              onClick={onClose}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800 transition-colors"
            >
              <Smartphone className="h-4 w-4 shrink-0 text-slate-400" />
              <span>Install App &amp; Push</span>
            </Link>
          </div>
        </nav>

        <div className="border-t border-slate-200 p-4 shrink-0 bg-slate-50/50">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-8 w-8 rounded-full bg-indigo-100 flex items-center justify-center text-sm font-semibold text-indigo-700 shrink-0">
              {user.email.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">{user.email}</p>
              <p className="text-[11px] text-slate-500 truncate">Owner Account</p>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="flex items-center gap-2 w-full px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Create New Business Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Create New Business</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Each business has its own isolated reviews, templates, QR links, imports, and notifications.
            </p>
            {createError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {createError}
              </div>
            )}
            <form onSubmit={handleCreateBusiness} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Business Name *
                </label>
                <input
                  type="text"
                  required
                  value={newBizName}
                  onChange={(e) => setNewBizName(e.target.value)}
                  placeholder="e.g. Crescent Bistro"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Business Niche
                </label>
                <select
                  value={newBizNiche}
                  onChange={(e) => setNewBizNiche(e.target.value as BusinessNiche)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  {(Object.keys(NICHE_LABELS) as BusinessNiche[]).map((n) => (
                    <option key={n} value={n}>
                      {NICHE_LABELS[n]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-xl hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !newBizName.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 rounded-xl cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  {creating ? 'Creating…' : 'Create Business'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export { Sidebar };
