import React from 'react';
import { BusinessProfileForm } from '@/components/business/business-profile-form';
import { PushInstallCard } from '@/components/pwa/push-install-card';

export default function SettingsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">
          Business Profile, App &amp; Notifications
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Update your business profile, niche, privacy notice, dashboard modules, PWA installation, and push notifications without losing historical reviews.
        </p>
      </div>

      <PushInstallCard />

      <BusinessProfileForm />
    </div>
  );
}
