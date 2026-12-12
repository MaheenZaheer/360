'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useBusiness } from '@/lib/hooks/use-business';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NICHE_LABELS, normalizeNiche } from '@/lib/niche-templates';
import type { BusinessNiche, DashboardModulesConfig } from '@/lib/types';
import { Save, CheckCircle2, AlertTriangle, Info, Building, LayoutGrid, Mail } from 'lucide-react';

interface BusinessProfileFormProps {
  isOnboarding?: boolean;
}

export function BusinessProfileForm({ isOnboarding = false }: BusinessProfileFormProps) {
  const { business, user } = useBusiness();
  const router = useRouter();

  const [name, setName] = useState(business?.name || '');
  const [niche, setNiche] = useState<BusinessNiche>(normalizeNiche(business?.niche || business?.industry));
  const [description, setDescription] = useState(business?.description || '');
  const [contactEmail, setContactEmail] = useState(business?.contact_email || user?.email || '');
  const [replyToEmail, setReplyToEmail] = useState(business?.reply_to_email || business?.contact_email || user?.email || '');
  const [notificationEmail, setNotificationEmail] = useState(business?.notification_email || user?.email || '');
  const [phone, setPhone] = useState(business?.phone || '');
  const [website, setWebsite] = useState(business?.website || '');
  const [address, setAddress] = useState(business?.address || '');
  const [logoUrl, setLogoUrl] = useState(business?.logo_url || '');
  const [timezone, setTimezone] = useState(business?.timezone || 'UTC');
  const [privacyNotice, setPrivacyNotice] = useState(
    business?.privacy_notice ||
      'Your email address is kept strictly private and used only to respond to your feedback and resolve issues.'
  );
  const [duplicateWindowHours, setDuplicateWindowHours] = useState<number>(business?.duplicate_window_hours || 0);
  const [reportFrequency, setReportFrequency] = useState<'daily' | 'weekly' | 'monthly'>(
    business?.reporting_preferences?.frequency || 'weekly'
  );
  const [modules, setModules] = useState<DashboardModulesConfig>(
    business?.dashboard_modules || {
      kpis: true,
      negative_alerts: true,
      niche_metrics: true,
      trends: true,
      sentiment: true,
      rating_breakdown: true,
      ai_insights: true,
      recent_reviews: true,
    }
  );

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);

    try {
      const res = await fetch('/api/business/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          name,
          niche,
          industry: NICHE_LABELS[niche],
          description,
          contact_email: contactEmail,
          reply_to_email: replyToEmail,
          notification_email: notificationEmail,
          phone,
          website,
          address,
          logo_url: logoUrl,
          timezone,
          privacy_notice: privacyNotice,
          duplicate_window_hours: duplicateWindowHours,
          reporting_preferences: {
            frequency: reportFrequency,
            include_pdf: true,
            include_negative_alerts: true,
          },
          dashboard_modules: modules,
          onboarding_completed: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to save business profile.');
      }

      setNotice({
        type: json.partial ? 'warning' : 'success',
        text: json.message || 'Business profile saved.',
      });

      router.refresh();
      if (isOnboarding) {
        setTimeout(() => router.push('/dashboard'), 900);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save business profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : notice.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Business Identity */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building className="h-5 w-5 text-indigo-600" />
            Business Identity &amp; Niche
          </CardTitle>
          <CardDescription>
            Your business niche automatically tailors review templates and dashboard metrics without deleting historical reviews.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Business Name *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="e.g. Trust Restaurant"
            />
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Business Type / Niche *</label>
              <select
                value={niche}
                onChange={(e) => setNiche(e.target.value as BusinessNiche)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
              >
                {(Object.keys(NICHE_LABELS) as BusinessNiche[]).map((n) => (
                  <option key={n} value={n}>
                    {NICHE_LABELS[n]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Business Description / Greeting</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Thank you for visiting! Share your honest experience with us."
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Phone Number (Optional)" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 0100" />
            <Input label="Website (Optional)" type="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://example.com" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Address (Optional)" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="123 Main St, City" />
            <Input label="Logo URL (Optional)" type="url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://example.com/logo.png" />
          </div>
        </CardContent>
      </Card>

      {/* Communication & Email Setup */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Mail className="h-5 w-5 text-indigo-600" />
            Communication, Time Zone &amp; Privacy
          </CardTitle>
          <CardDescription>
            Choose where replies and notifications go. Note: entering an email here does not automatically verify it as a Resend sender domain.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg bg-indigo-50/70 border border-indigo-100 p-3 text-xs text-indigo-900 flex items-start gap-2">
            <Info className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
            <span>
              Sending directly from your own domain requires DNS verification in Resend under <strong>Email Settings</strong>. Until verified, emails use the verified platform sender with your <strong>Reply-To Email</strong>.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Business Contact Email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="contact@business.com"
            />
            <Input
              label="Preferred Reply-To Email"
              type="email"
              value={replyToEmail}
              onChange={(e) => setReplyToEmail(e.target.value)}
              placeholder="owner@business.com"
            />
            <Input
              label="Notification Email"
              type="email"
              value={notificationEmail}
              onChange={(e) => setNotificationEmail(e.target.value)}
              placeholder="alerts@business.com"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Time Zone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
              >
                <option value="UTC">UTC</option>
                <option value="Asia/Karachi">Asia/Karachi (PKT)</option>
                <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                <option value="Europe/London">Europe/London (GMT/BST)</option>
                <option value="America/New_York">America/New_York (EST/EDT)</option>
                <option value="America/Los_Angeles">America/Los_Angeles (PST/PDT)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Report Frequency</label>
              <select
                value={reportFrequency}
                onChange={(e) => setReportFrequency(e.target.value as 'daily' | 'weekly' | 'monthly')}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
            <Input
              label="Duplicate Window (Hours, 0 = Off)"
              type="number"
              min={0}
              max={720}
              value={duplicateWindowHours}
              onChange={(e) => setDuplicateWindowHours(Number(e.target.value) || 0)}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Customer Privacy Notice</label>
            <textarea
              rows={2}
              value={privacyNotice}
              onChange={(e) => setPrivacyNotice(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </CardContent>
      </Card>

      {/* Customizable Dashboard Modules */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <LayoutGrid className="h-5 w-5 text-indigo-600" />
            Dashboard Modules
          </CardTitle>
          <CardDescription>Toggle which analytics sections appear on your business overview.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            {[
              { key: 'kpis', label: 'KPI Summary Cards' },
              { key: 'negative_alerts', label: 'Negative Review Alerts' },
              { key: 'niche_metrics', label: 'Niche Category Scores' },
              { key: 'trends', label: 'Review Trends Chart' },
              { key: 'sentiment', label: 'Sentiment Distribution' },
              { key: 'rating_breakdown', label: 'Rating Breakdown' },
              { key: 'ai_insights', label: 'AI Insights Panel' },
              { key: 'recent_reviews', label: 'Recent Reviews Feed' },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-200 cursor-pointer hover:bg-gray-50">
                <input
                  type="checkbox"
                  checked={modules[item.key as keyof DashboardModulesConfig]}
                  onChange={(e) =>
                    setModules((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                />
                <span className="text-xs font-medium text-gray-800">{item.label}</span>
              </label>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" loading={saving} className="gap-2 px-6">
          <Save className="h-4 w-4" />
          {isOnboarding ? 'Complete Setup & Go to Dashboard' : 'Save Business Profile'}
        </Button>
      </div>
    </form>
  );
}
