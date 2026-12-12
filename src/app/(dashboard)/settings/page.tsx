import React from 'react';
import { BusinessProfileForm } from '@/components/business/business-profile-form';

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-gray-900">
          Business Profile &amp; Dashboard Settings
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Update your business profile, niche, privacy notice, duplicate review window, and dashboard modules without losing any historical reviews.
        </p>
      </div>
      <BusinessProfileForm />
    </div>
  );
}
