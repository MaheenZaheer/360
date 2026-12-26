import React from 'react';
import { BusinessProfileForm } from '@/components/business/business-profile-form';

export default function OnboardingPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-gray-900">
          Welcome to Feedback360 — Set Up Your Business
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Tell us about your business niche, contact details, and dashboard preferences so we can personalize your review templates and analytics.
        </p>
      </div>
      <BusinessProfileForm isOnboarding />
    </div>
  );
}
