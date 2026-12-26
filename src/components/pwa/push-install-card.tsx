'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useBusiness } from '@/lib/hooks/use-business';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Bell,
  BellOff,
  Smartphone,
  Download,
  CheckCircle2,
  AlertTriangle,
  Send,
  Info,
} from 'lucide-react';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushInstallCard() {
  const { business } = useBusiness();

  const [supported, setSupported] = useState(true);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [vapidConfigured, setVapidConfigured] = useState<boolean | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const [canInstall, setCanInstall] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  const refreshStatus = useCallback(async () => {
    if (typeof window === 'undefined' || !business?.id) return;

    const pushOk = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    setSupported(pushOk);
    if (pushOk) {
      setPermission(Notification.permission);
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);
    setCanInstall(Boolean(window.__feedback360InstallPrompt));

    let currentEndpoint = '';
    if (pushOk) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) currentEndpoint = sub.endpoint;
      } catch {
        // ignore
      }
    }

    try {
      const res = await fetch(
        `/api/push/subscribe?business_id=${encodeURIComponent(business.id)}&endpoint=${encodeURIComponent(
          currentEndpoint
        )}`
      );
      const json = await res.json();
      if (json.success) {
        setVapidConfigured(Boolean(json.vapidConfigured));
        setPublicKey(json.publicKey || null);
        setSubscribed(Boolean(json.subscribed));
        setMigrationRequired(Boolean(json.migrationRequired));
      }
    } catch {
      // ignore
    }
  }, [business?.id]);

  useEffect(() => {
    refreshStatus();
    const onAvail = () => setCanInstall(true);
    const onInstalled = () => {
      setCanInstall(false);
      setIsStandalone(true);
    };
    window.addEventListener('feedback360-install-available', onAvail);
    window.addEventListener('feedback360-installed', onInstalled);
    return () => {
      window.removeEventListener('feedback360-install-available', onAvail);
      window.removeEventListener('feedback360-installed', onInstalled);
    };
  }, [refreshStatus]);

  const handleInstallApp = async () => {
    const promptEvent = window.__feedback360InstallPrompt;
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      setCanInstall(false);
      setNotice({ type: 'success', text: 'Feedback360 has been installed to your device!' });
    }
  };

  const handleSubscribe = async () => {
    if (!supported || !business?.id) return;
    if (!vapidConfigured || !publicKey) {
      setNotice({
        type: 'warning',
        text: 'Push notifications require VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY to be set in server environment variables.',
      });
      return;
    }

    setBusy(true);
    setNotice(null);

    try {
      // Permission requested ONLY after explicit user click
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== 'granted') {
        setNotice({
          type: 'warning',
          text: 'Notification permission was denied in browser settings. In-app notifications will still appear in your bell menu.',
        });
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const keyBytes = urlBase64ToUint8Array(publicKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes.buffer as ArrayBuffer,
        });
      }

      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          subscription: sub.toJSON(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not save push subscription.');
      }

      setSubscribed(true);
      setNotice({ type: 'success', text: 'Push notifications enabled for this device.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to enable push notifications.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUnsubscribe = async () => {
    if (!business?.id) return;
    setBusy(true);
    setNotice(null);
    try {
      let endpoint = '';
      if (supported) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe();
        }
      }

      await fetch('/api/push/subscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: business.id, endpoint }),
      });

      setSubscribed(false);
      setNotice({ type: 'success', text: 'Push notifications disabled on this device.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not disable push notifications.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    if (!business?.id) return;
    setTesting(true);
    setNotice(null);
    try {
      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: business.id }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to send test push.');
      }
      setNotice({ type: 'success', text: json.message });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send test push notification.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div id="install-app" className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-4xl">
      {/* PWA Install Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Smartphone className="h-5 w-5 text-indigo-600" />
              Install Feedback360 App (PWA)
            </CardTitle>
            {isStandalone ? (
              <Badge variant="success">Installed</Badge>
            ) : (
              <Badge variant="info">Installable Web App</Badge>
            )}
          </div>
          <CardDescription>
            Add Feedback360 to your phone home screen or desktop for a standalone app experience.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs text-slate-600">
          {canInstall && !isStandalone && (
            <Button type="button" onClick={handleInstallApp} className="w-full gap-2">
              <Download className="h-4 w-4" />
              Install Feedback360 Now
            </Button>
          )}

          <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200 leading-relaxed">
            <p className="font-semibold text-slate-800">Installation Instructions</p>
            <p>
              <strong>Android (Chrome / Edge):</strong> Tap the browser menu (⋮) and choose{' '}
              <em>Install app</em> or <em>Add to Home screen</em>.
            </p>
            <p>
              <strong>iPhone / iPad (Safari):</strong> Tap the Share button and choose{' '}
              <em>Add to Home Screen</em>. (iOS 16.4+ supports Web Push once added to Home Screen.)
            </p>
            <p>
              <strong>Desktop (Chrome / Edge):</strong> Click the install icon in the address bar.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Web Push Notifications Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-5 w-5 text-indigo-600" />
              Phone &amp; Desktop Push Alerts
            </CardTitle>
            <Badge variant={subscribed ? 'success' : 'default'}>
              {subscribed ? 'Subscribed' : 'Off'}
            </Badge>
          </div>
          <CardDescription>
            Receive Web Push alerts on your phone or browser when low-rated reviews or urgent AI complaints arrive.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {migrationRequired && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
              Run <code className="font-mono">supabase/migrations/002_upgrade_notifications_pwa_csv_demo.sql</code> in Supabase to store push subscriptions.
            </div>
          )}

          {notice && (
            <div
              className={`p-3 rounded-xl border flex items-start gap-2 ${
                notice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : notice.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {notice.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          {!supported ? (
            <div className="p-3 rounded-xl bg-slate-100 text-slate-600 flex items-start gap-2">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                This browser does not support Web Push notifications. In-app bell notifications remain fully active.
              </span>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-slate-600">
                <span>
                  Permission: <strong className="capitalize">{permission}</strong>
                </span>
                <span>•</span>
                <span>
                  VAPID Server:{' '}
                  <strong>
                    {vapidConfigured === null
                      ? 'Checking…'
                      : vapidConfigured
                      ? 'Configured'
                      : 'Not Configured'}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {!subscribed ? (
                  <Button type="button" size="sm" onClick={handleSubscribe} loading={busy} className="gap-1.5">
                    <Bell className="h-4 w-4" />
                    Enable Push Notifications
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleSendTestPush}
                      loading={testing}
                      className="gap-1.5"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send Test Push
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={handleUnsubscribe}
                      loading={busy}
                      className="gap-1.5 text-red-600 hover:bg-red-50"
                    >
                      <BellOff className="h-3.5 w-3.5" />
                      Unsubscribe
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
