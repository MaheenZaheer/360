'use client';

import React, { useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Sidebar } from '@/components/layout/sidebar';
import { Topbar } from '@/components/layout/topbar';
import { BusinessProvider } from '@/lib/hooks/use-business';
import { NotificationProvider } from '@/components/notifications/notification-provider';
import type { Business } from '@/lib/types';

interface DashboardShellProps {
  user: { id: string; email: string };
  business: Business;
  businesses?: Business[];
  children: ReactNode;
}

const pageTitles: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/reviews': 'Reviews',
  '/import': 'Import Reviews',
  '/collect': 'Collect & QR',
  '/templates': 'Review Templates',
  '/analysis': 'AI Analysis',
  '/reports': 'Reports',
  '/settings': 'Business Settings',
  '/onboarding': 'Business Setup',
  '/admin': 'Admin Control Center',
};

function getPageTitle(pathname: string): string {
  if (pageTitles[pathname]) return pageTitles[pathname];
  for (const [path, title] of Object.entries(pageTitles)) {
    if (pathname.startsWith(path + '/')) return title;
  }
  return 'Feedback360';
}

function DashboardShell({ user, business, businesses = [business], children }: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const title = getPageTitle(pathname);

  return (
    <BusinessProvider
      user={user}
      initialBusiness={business}
      initialBusinesses={businesses}
    >
      <NotificationProvider>
        <div className="min-h-screen bg-slate-50">
          <Sidebar
            user={{ email: user.email }}
            open={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
          />
          <Topbar
            onMenuToggle={() => setSidebarOpen((prev) => !prev)}
            title={title}
            userEmail={user.email}
          />
          <main className="lg:ml-64 pt-16 min-h-screen">
            <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">{children}</div>
          </main>
        </div>
      </NotificationProvider>
    </BusinessProvider>
  );
}

export { DashboardShell };
