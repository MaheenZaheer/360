'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useBusiness } from '@/lib/hooks/use-business';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { CardSkeleton } from '@/components/ui/loading';
import { formatDateTime } from '@/lib/utils';
import type { EmailLog, EmailSettings } from '@/lib/types';
import {
  Mail,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  Send,
  RefreshCw,
  Save,
  RotateCcw,
  ShieldCheck,
  Info,
} from 'lucide-react';

interface ProviderStatus {
  name: string;
  configured: boolean;
  hasApiKey: boolean;
  hasFromEmail: boolean;
  verifiedFromEmail: string | null;
  webhookConfigured: boolean;
}

export default function EmailSettingsPage() {
  const { business, user } = useBusiness();
  const [loading, setLoading] = useState(true);
  const [provider, setProvider] = useState<ProviderStatus | null>(null);
  const [migrationRequired, setMigrationRequired] = useState(false);

  // Settings form state
  const [contactEmail, setContactEmail] = useState('');
  const [replyToEmail, setReplyToEmail] = useState('');
  const [desiredSenderEmail, setDesiredSenderEmail] = useState('');
  const [verificationStatus, setVerificationStatus] =
    useState<EmailSettings['verification_status']>('not_configured');
  const [prefs, setPrefs] = useState({
    negative_review_alert: true,
    new_review_alert: false,
    failed_email_alert: true,
    report_delivery_alert: true,
  });

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);

  // Test email state
  const [testRecipient, setTestRecipient] = useState(user?.email || '');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  // Delivery logs state
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [logsFilter, setLogsFilter] = useState<string>('all');
  const [logsLoading, setLogsLoading] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!business?.id) return;
    try {
      const [settingsRes, logsRes] = await Promise.all([
        fetch(`/api/email/settings?business_id=${encodeURIComponent(business.id)}`),
        fetch(`/api/email/logs?business_id=${encodeURIComponent(business.id)}`),
      ]);

      const sJson = await settingsRes.json();
      if (sJson.success) {
        setProvider(sJson.provider);
        setMigrationRequired(Boolean(sJson.migrationRequired));
        const st = sJson.settings as EmailSettings;
        setContactEmail(st.contact_email || '');
        setReplyToEmail(st.reply_to_email || '');
        setDesiredSenderEmail(st.desired_sender_email || '');
        setVerificationStatus(st.verification_status || 'not_configured');
        if (st.notification_preferences) {
          setPrefs(st.notification_preferences);
        }
      }

      const lJson = await logsRes.json();
      if (lJson.success) {
        setLogs(lJson.logs || []);
      }
    } catch (err) {
      console.error('Failed to load email settings:', err);
    } finally {
      setLoading(false);
    }
  }, [business?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const reloadLogs = async (status = logsFilter) => {
    if (!business?.id) return;
    setLogsLoading(true);
    try {
      const res = await fetch(
        `/api/email/logs?business_id=${encodeURIComponent(business.id)}&status=${encodeURIComponent(status)}`
      );
      const json = await res.json();
      if (json.success) setLogs(json.logs || []);
    } finally {
      setLogsLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business?.id) return;
    setSaving(true);
    setNotice(null);

    try {
      const res = await fetch('/api/email/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          contact_email: contactEmail.trim() || null,
          reply_to_email: replyToEmail.trim() || null,
          desired_sender_email: desiredSenderEmail.trim() || null,
          notification_preferences: prefs,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not save email settings.');
      }
      setVerificationStatus(json.settings?.verification_status || verificationStatus);
      setNotice({
        type: json.settings?.verification_status === 'pending_verification' ? 'warning' : 'success',
        text: json.message || 'Email settings saved.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save email settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business?.id) return;
    setTesting(true);
    setTestResult(null);

    try {
      const res = await fetch('/api/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          recipient_email: testRecipient.trim(),
        }),
      });
      const json = await res.json();
      setTestResult({
        ok: Boolean(res.ok && json.success),
        text: json.message || json.error || (res.ok ? 'Test email sent!' : 'Test failed.'),
      });
      reloadLogs();
    } catch (err) {
      setTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Network error sending test email.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRetryLog = async (logId: string) => {
    setRetryingId(logId);
    setNotice(null);
    try {
      const res = await fetch('/api/email/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ log_id: logId }),
      });
      const json = await res.json();
      setNotice({
        type: json.success ? 'success' : 'error',
        text: json.message || (json.success ? 'Email resent.' : 'Retry failed.'),
      });
      reloadLogs();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not retry email.',
      });
    } finally {
      setRetryingId(null);
    }
  };

  const renderVerificationBadge = () => {
    switch (verificationStatus) {
      case 'verified':
        return (
          <Badge variant="success" className="gap-1 px-2.5 py-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Verified
          </Badge>
        );
      case 'pending_verification':
        return (
          <Badge variant="warning" className="gap-1 px-2.5 py-1">
            <Clock className="h-3.5 w-3.5" />
            Pending Verification
          </Badge>
        );
      case 'failed':
        return (
          <Badge variant="danger" className="gap-1 px-2.5 py-1">
            <XCircle className="h-3.5 w-3.5" />
            Failed
          </Badge>
        );
      default:
        return (
          <Badge variant="danger" className="gap-1 px-2.5 py-1">
            <AlertTriangle className="h-3.5 w-3.5" />
            Not Configured
          </Badge>
        );
    }
  };

  const renderLogStatusBadge = (status: EmailLog['status']) => {
    if (status === 'delivered') return <Badge variant="success">Delivered</Badge>;
    if (status === 'sent') return <Badge variant="info">Sent</Badge>;
    if (status === 'pending' || status === 'delayed') return <Badge variant="warning">{status}</Badge>;
    return <Badge variant="danger">{status}</Badge>;
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-5xl">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-gray-900 flex items-center gap-2">
            <Mail className="h-6 w-6 text-indigo-600" />
            Email Settings &amp; Delivery Logs
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Configure Resend sender identity, reply-to address, notification preferences, and retry failed deliveries.
          </p>
        </div>
        {renderVerificationBadge()}
      </div>

      {migrationRequired && (
        <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-sm flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Database migration required</p>
            <p className="text-xs mt-1 text-amber-800">
              Run <code className="px-1.5 py-0.5 bg-amber-100 rounded font-mono">supabase/migrations/001_product_upgrade.sql</code> in your Supabase SQL Editor to enable persistent email settings and delivery logs.
            </p>
          </div>
        </div>
      )}

      {!provider?.configured && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardContent className="p-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-2 text-sm text-gray-800 flex-1">
                <p className="font-semibold">Resend server credentials are missing</p>
                <p className="text-xs text-gray-700 leading-relaxed">
                  To deliver owner replies, custom messages, and scheduled reports, add these server-side variables to <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">.env.local</code> (and Vercel Project Settings in production):
                </p>
                <div className="bg-white border border-amber-200 rounded-lg p-3 text-xs font-mono space-y-1">
                  <p><span className="text-indigo-600 font-semibold">RESEND_API_KEY</span>=re_your_api_key</p>
                  <p><span className="text-indigo-600 font-semibold">RESEND_FROM_EMAIL</span>=&quot;Feedback360 &lt;noreply@your-verified-domain.com&gt;&quot;</p>
                  <p><span className="text-indigo-600 font-semibold">RESEND_WEBHOOK_SECRET</span>=whsec_optional_for_delivery_events</p>
                </div>
                <p className="text-xs text-gray-600">
                  Never store API keys in frontend code. Never spoof unverified signup emails as the <code className="font-mono">From</code> address.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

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

      {/* Identity & Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-5 w-5 text-indigo-600" />
              Sender Identity &amp; Reply-To
            </CardTitle>
            <CardDescription>
              Customer replies are sent from the verified Resend sender with your business email set as Reply-To.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 flex items-start gap-2">
                <Info className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">
                    Active Verified Sender:{' '}
                    <span className="font-mono text-indigo-700">
                      {provider?.verifiedFromEmail || 'Not configured'}
                    </span>
                  </p>
                  <p className="text-slate-500 mt-0.5">
                    Webhook events: {provider?.webhookConfigured ? 'Signature verified' : 'Optional secret not set'}.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Business Contact Email"
                  id="contactEmail"
                  type="email"
                  placeholder="support@yourbusiness.com"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
                <Input
                  label="Reply-To Email"
                  id="replyToEmail"
                  type="email"
                  placeholder="owner@yourbusiness.com"
                  value={replyToEmail}
                  onChange={(e) => setReplyToEmail(e.target.value)}
                />
              </div>

              <div>
                <Input
                  label="Custom Domain Sender Email (Optional)"
                  id="desiredSenderEmail"
                  type="email"
                  placeholder="reviews@your-verified-domain.com"
                  value={desiredSenderEmail}
                  onChange={(e) => setDesiredSenderEmail(e.target.value)}
                />
                <p className="text-xs text-gray-500 mt-1">
                  Sending directly from your own domain requires DNS verification (SPF/DKIM) in Resend. Entering an email here marks it <strong>Pending Verification</strong> until verified.
                </p>
              </div>

              <div className="pt-2 border-t border-gray-100 space-y-2.5">
                <p className="text-sm font-semibold text-gray-800">Notification Preferences</p>
                {[
                  { key: 'negative_review_alert', label: 'Alert me when a negative review arrives' },
                  { key: 'new_review_alert', label: 'Alert me on every new customer review' },
                  { key: 'failed_email_alert', label: 'Alert me when an email delivery fails' },
                  { key: 'report_delivery_alert', label: 'Notify me about scheduled report status' },
                ].map((item) => (
                  <label key={item.key} className="flex items-center gap-2.5 text-sm text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prefs[item.key as keyof typeof prefs]}
                      onChange={(e) =>
                        setPrefs((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    {item.label}
                  </label>
                ))}
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" loading={saving} className="gap-2">
                  <Save className="h-4 w-4" />
                  Save Email Settings
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Test Email Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Send className="h-5 w-5 text-indigo-600" />
              Send Test Email
            </CardTitle>
            <CardDescription>
              Verify end-to-end delivery through Resend before emailing customers.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSendTest} className="space-y-4">
              <Input
                label="Recipient Email"
                id="testRecipient"
                type="email"
                required
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="you@example.com"
              />
              <Button type="submit" loading={testing} className="w-full gap-2">
                <Send className="h-4 w-4" />
                Send Test Email
              </Button>
              {testResult && (
                <div
                  className={`p-3 rounded-lg text-xs border ${
                    testResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {testResult.text}
                </div>
              )}
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Email Delivery History */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Email Delivery History</CardTitle>
            <CardDescription>
              Track sent, delivered, bounced, and failed emails. Retry any failed delivery in one click.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={logsFilter}
              onChange={(e) => {
                setLogsFilter(e.target.value);
                reloadLogs(e.target.value);
              }}
              className="text-xs px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="delivered">Delivered</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
              <option value="bounced">Bounced</option>
            </select>
            <Button variant="outline" size="sm" onClick={() => reloadLogs()} loading={logsLoading}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {logs.length === 0 ? (
            <div className="p-10 text-center text-sm text-gray-400">
              No email delivery records yet. Replies, test emails, and reports will appear here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600 uppercase border-y border-gray-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Recipient</th>
                    <th className="px-4 py-3 font-semibold">Subject</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-gray-50/70">
                      <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                        {formatDateTime(log.created_at)}
                      </td>
                      <td className="px-4 py-3 capitalize text-gray-700 whitespace-nowrap">
                        {log.email_type.replace(/_/g, ' ')}
                      </td>
                      <td className="px-4 py-3 text-gray-800">{log.recipient_email}</td>
                      <td className="px-4 py-3 text-gray-700 max-w-xs truncate">
                        <div>{log.subject}</div>
                        {log.error_message && (
                          <div className="text-[11px] text-red-600 truncate mt-0.5" title={log.error_message}>
                            {log.error_message}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {renderLogStatusBadge(log.status)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {(log.status === 'failed' || log.status === 'bounced') && (
                          <Button
                            variant="outline"
                            size="sm"
                            loading={retryingId === log.id}
                            onClick={() => handleRetryLog(log.id)}
                            className="gap-1 text-xs"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retry
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
