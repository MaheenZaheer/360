import { setVapidDetails, sendNotification } from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface VapidConfig {
  configured: boolean;
  publicKey: string | null;
  privateKey: string | null;
  subject: string;
}

export function getVapidConfig(): VapidConfig {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || null;
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || null;
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@feedback360.local';

  return {
    configured: Boolean(publicKey && privateKey),
    publicKey,
    privateKey,
    subject,
  };
}

export async function sendWebPushToBusiness(params: {
  supabase: SupabaseClient;
  businessId: string;
  title: string;
  body: string;
  url: string;
  tag?: string;
}): Promise<{ sent: number; failed: number; configured: boolean }> {
  const vapid = getVapidConfig();
  if (!vapid.configured || !vapid.publicKey || !vapid.privateKey) {
    return { sent: 0, failed: 0, configured: false };
  }

  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  const { data: subs, error } = await params.supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('business_id', params.businessId);

  if (error || !subs || subs.length === 0) {
    return { sent: 0, failed: 0, configured: true };
  }

  const payload = JSON.stringify({
    title: params.title,
    body: params.body,
    url: params.url,
    tag: params.tag || 'feedback360-alert',
  });

  let sent = 0;
  let failed = 0;

  for (const sub of subs) {
    try {
      await sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        payload
      );
      sent++;
    } catch (err: unknown) {
      failed++;
      const statusCode =
        typeof err === 'object' && err !== null && 'statusCode' in err
          ? Number((err as { statusCode?: number }).statusCode)
          : 0;
      // Clean up expired or revoked subscriptions
      if (statusCode === 404 || statusCode === 410) {
        await params.supabase
          .from('push_subscriptions')
          .delete()
          .eq('id', sub.id)
          .then(() => undefined, () => undefined);
      }
    }
  }

  return { sent, failed, configured: true };
}
