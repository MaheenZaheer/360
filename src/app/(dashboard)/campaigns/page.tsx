'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useBusiness } from '@/lib/hooks/use-business';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/utils';
import type { ScheduledReport } from '@/lib/types';
import {
  Send,
  FileDown,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Plus,
  Mail,
} from 'lucide-react';

export default function CampaignsPage() {
  const { business, user } = useBusiness();
  const [tab, setTab] = useState<'custom' | 'report' | 'schedules'>('custom');

  // Custom message form
  const [customRecipients, setCustomRecipients] = useState('');
  const [customSubject, setCustomSubject] = useState('');
  const [customBody, setCustomBody] = useState('');
  const [sendingCustom, setSendingCustom] = useState(false);

  // Report delivery form
  const [reportRecipients, setReportRecipients] = useState(user?.email || '');
  const [reportStart, setReportStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [reportEnd, setReportEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [reportLabel, setReportLabel] = useState('Last 30 Days');
  const [reportMessage, setReportMessage] = useState('');
  const [sendingReport, setSendingReport] = useState(false);

  // Scheduled reports
  const [schedules, setSchedules] = useState<ScheduledReport[]>([]);
  const [schedMigrationRequired, setSchedMigrationRequired] = useState(false);
  const [schedName, setSchedName] = useState('Weekly Leadership Report');
  const [schedFreq, setSchedFreq] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [schedPeriodDays, setSchedPeriodDays] = useState(7);
  const [schedRecipients, setSchedRecipients] = useState(user?.email || '');
  const [schedTimezone, setSchedTimezone] = useState(business?.timezone || 'UTC');
  const [schedTime, setSchedTime] = useState('09:00');
  const [schedMessage, setSchedMessage] = useState('');
  const [creatingSched, setCreatingSched] = useState(false);

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const parseEmails = (raw: string) =>
    raw
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const loadSchedules = useCallback(async () => {
    if (!business?.id) return;
    try {
      const res = await fetch(`/api/reports/schedules?business_id=${encodeURIComponent(business.id)}`);
      const json = await res.json();
      if (json.success) {
        setSchedules(json.schedules || []);
        setSchedMigrationRequired(Boolean(json.migrationRequired));
      }
    } catch {
      // ignore
    }
  }, [business?.id]);

  useEffect(() => {
    loadSchedules();
  }, [loadSchedules]);

  const handleSendCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingCustom(true);
    setNotice(null);
    try {
      const res = await fetch('/api/email/campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          campaign_type: 'custom_message',
          recipients: parseEmails(customRecipients),
          subject: customSubject,
          message: customBody,
        }),
      });
      const json = await res.json();
      setNotice({ type: json.success ? 'success' : 'error', text: json.message || json.error || 'Done.' });
      if (json.success) {
        setCustomSubject('');
        setCustomBody('');
      }
    } finally {
      setSendingCustom(false);
    }
  };

  const handleSendReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingReport(true);
    setNotice(null);
    try {
      const res = await fetch('/api/email/campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          campaign_type: 'report_delivery',
          recipients: parseEmails(reportRecipients),
          start_date: reportStart,
          end_date: reportEnd,
          period_label: reportLabel,
          message: reportMessage,
        }),
      });
      const json = await res.json();
      setNotice({ type: json.success ? 'success' : 'error', text: json.message || json.error || 'Done.' });
    } finally {
      setSendingReport(false);
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingSched(true);
    setNotice(null);
    try {
      const res = await fetch('/api/reports/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          name: schedName,
          frequency: schedFreq,
          period_days: schedPeriodDays,
          recipients: parseEmails(schedRecipients),
          timezone: schedTimezone,
          send_time: schedTime,
          custom_message: schedMessage,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setNotice({ type: 'error', text: json.error || 'Could not create schedule.' });
      } else {
        setNotice({ type: 'success', text: 'Scheduled report created.' });
        loadSchedules();
      }
    } finally {
      setCreatingSched(false);
    }
  };

  const toggleSchedule = async (sched: ScheduledReport) => {
    await fetch('/api/reports/schedules', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: sched.id, business_id: business.id, enabled: !sched.enabled }),
    });
    loadSchedules();
  };

  const deleteSchedule = async (sched: ScheduledReport) => {
    await fetch(
      `/api/reports/schedules?id=${encodeURIComponent(sched.id)}&business_id=${encodeURIComponent(business.id)}`,
      { method: 'DELETE' }
    );
    loadSchedules();
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-gray-900 flex items-center gap-2">
          <Mail className="h-6 w-6 text-indigo-600" />
          Email Campaigns &amp; Scheduled Reports
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Send private individual messages, deliver PDF evaluation reports, and automate daily/weekly/monthly schedules via Resend &amp; Vercel Cron.
        </p>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="flex border-b border-gray-200 gap-4">
        {[
          { key: 'custom', label: 'Custom Message', icon: Send },
          { key: 'report', label: 'Send PDF Report', icon: FileDown },
          { key: 'schedules', label: 'Scheduled Reports', icon: CalendarClock },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key as typeof tab)}
            className={`pb-3 px-1 text-sm font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
              tab === key ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'custom' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Send Custom Email Message</CardTitle>
            <CardDescription>
              Each recipient receives an individual email so recipient addresses are never exposed to each other.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSendCustom} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Recipient Email Addresses (comma or line separated)
                </label>
                <textarea
                  rows={2}
                  required
                  value={customRecipients}
                  onChange={(e) => setCustomRecipients(e.target.value)}
                  placeholder="manager@example.com, team@example.com"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                />
              </div>
              <Input
                label="Subject"
                required
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="Thank you for your visit / Important update"
              />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Message Body</label>
                <textarea
                  rows={6}
                  required
                  value={customBody}
                  onChange={(e) => setCustomBody(e.target.value)}
                  placeholder="Write your message..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={sendingCustom} className="gap-2">
                  <Send className="h-4 w-4" />
                  Send Message Now
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {tab === 'report' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Deliver PDF Evaluation Report via Email</CardTitle>
            <CardDescription>
              Generates a real PDF evaluation report from your Supabase database records and attaches it to each email.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSendReport} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input label="Start Date" type="date" value={reportStart} onChange={(e) => setReportStart(e.target.value)} required />
                <Input label="End Date" type="date" value={reportEnd} onChange={(e) => setReportEnd(e.target.value)} required />
                <Input label="Period Label" value={reportLabel} onChange={(e) => setReportLabel(e.target.value)} required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Recipients (comma or line separated)</label>
                <textarea
                  rows={2}
                  required
                  value={reportRecipients}
                  onChange={(e) => setReportRecipients(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Optional Note</label>
                <textarea
                  rows={3}
                  value={reportMessage}
                  onChange={(e) => setReportMessage(e.target.value)}
                  placeholder="Optional summary note accompanying the PDF report..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={sendingReport} className="gap-2">
                  <FileDown className="h-4 w-4" />
                  Generate &amp; Email PDF Report
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {tab === 'schedules' && (
        <div className="space-y-6">
          {schedMigrationRequired && (
            <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs">
              Run <code className="font-mono">supabase/migrations/001_product_upgrade.sql</code> in Supabase SQL Editor to enable scheduled reports.
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Create Automated Report Schedule</CardTitle>
              <CardDescription>
                Runs securely server-side via <code className="font-mono">/api/cron/reports</code> protected by <code className="font-mono">CRON_SECRET</code> (configured in <code className="font-mono">vercel.json</code>).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateSchedule} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Input label="Schedule Name" required value={schedName} onChange={(e) => setSchedName(e.target.value)} />
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Frequency</label>
                    <select
                      value={schedFreq}
                      onChange={(e) => setSchedFreq(e.target.value as 'daily' | 'weekly' | 'monthly')}
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                  </div>
                  <Input
                    label="Report Period (Days)"
                    type="number"
                    min={1}
                    max={365}
                    value={schedPeriodDays}
                    onChange={(e) => setSchedPeriodDays(Number(e.target.value) || 7)}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input label="Send Time (24h)" type="time" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} />
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Time Zone</label>
                    <select
                      value={schedTimezone}
                      onChange={(e) => setSchedTimezone(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                    >
                      <option value="UTC">UTC</option>
                      <option value="Asia/Karachi">Asia/Karachi</option>
                      <option value="Asia/Dubai">Asia/Dubai</option>
                      <option value="Europe/London">Europe/London</option>
                      <option value="America/New_York">America/New_York</option>
                      <option value="America/Los_Angeles">America/Los_Angeles</option>
                    </select>
                  </div>
                </div>
                <Input
                  label="Recipients (comma separated)"
                  required
                  value={schedRecipients}
                  onChange={(e) => setSchedRecipients(e.target.value)}
                />
                <Input
                  label="Custom Note (Optional)"
                  value={schedMessage}
                  onChange={(e) => setSchedMessage(e.target.value)}
                  placeholder="Optional intro message..."
                />
                <div className="flex justify-end">
                  <Button type="submit" loading={creatingSched} className="gap-1.5">
                    <Plus className="h-4 w-4" />
                    Create Schedule
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {schedules.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Active Schedules ({schedules.length})</CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-gray-100">
                {schedules.map((s) => (
                  <div key={s.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-sm text-gray-900">{s.name}</p>
                        <Badge variant={s.enabled ? 'success' : 'default'}>
                          {s.enabled ? 'Enabled' : 'Paused'}
                        </Badge>
                        {s.last_status && (
                          <Badge variant={s.last_status === 'success' ? 'info' : 'danger'}>
                            Last: {s.last_status}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {s.frequency} • {s.period_days} day window • {s.send_time} ({s.timezone}) • {s.recipients.join(', ')}
                      </p>
                      {s.next_run_at && (
                        <p className="text-[11px] text-gray-400">Next run: {formatDateTime(s.next_run_at)}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => toggleSchedule(s)}>
                        {s.enabled ? 'Pause' : 'Enable'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => deleteSchedule(s)} className="text-red-600 hover:bg-red-50">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
