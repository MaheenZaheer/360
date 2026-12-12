import { NextResponse, type NextRequest } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

function getWebhookSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

/**
 * Verify Svix/Resend webhook signature when RESEND_WEBHOOK_SECRET is configured.
 */
function verifyResendSignature(rawBody: string, headers: Headers, secret: string): boolean {
  try {
    const svixId = headers.get('svix-id');
    const svixTimestamp = headers.get('svix-timestamp');
    const svixSignature = headers.get('svix-signature');
    if (!svixId || !svixTimestamp || !svixSignature) return false;

    const cleanSecret = secret.startsWith('whsec_') ? secret.slice(6) : secret;
    const secretBytes = Buffer.from(cleanSecret, 'base64');
    const toSign = `${svixId}.${svixTimestamp}.${rawBody}`;
    const expected = crypto.createHmac('sha256', secretBytes).update(toSign).digest('base64');

    const signatures = svixSignature.split(' ').map((s) => s.replace(/^v1,/, ''));
    return signatures.some((sig) => {
      if (sig.length !== expected.length) return false;
      return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    });
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const webhookSecret = process.env.RESEND_WEBHOOK_SECRET?.trim();

    if (webhookSecret && !verifyResendSignature(rawBody, request.headers, webhookSecret)) {
      return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
    }

    const event = JSON.parse(rawBody);
    const eventType: string = event?.type || '';
    const emailId: string | undefined = event?.data?.email_id;

    if (!emailId) {
      return NextResponse.json({ received: true, ignored: true });
    }

    let mappedStatus: 'sent' | 'delivered' | 'bounced' | 'delayed' | 'complained' | 'failed' | null =
      null;
    if (eventType === 'email.sent') mappedStatus = 'sent';
    else if (eventType === 'email.delivered') mappedStatus = 'delivered';
    else if (eventType === 'email.bounced') mappedStatus = 'bounced';
    else if (eventType === 'email.delivery_delayed') mappedStatus = 'delayed';
    else if (eventType === 'email.complained') mappedStatus = 'complained';
    else if (eventType === 'email.failed') mappedStatus = 'failed';

    if (!mappedStatus) {
      return NextResponse.json({ received: true, ignored: true });
    }

    const supabase = getWebhookSupabase();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase not configured.' }, { status: 500 });
    }

    const errorDetail =
      event?.data?.bounce?.message ||
      event?.data?.reason ||
      (mappedStatus === 'bounced' ? 'Email bounced by recipient server.' : null);

    const { data: log } = await supabase
      .from('email_logs')
      .update({
        status: mappedStatus,
        delivered_at: mappedStatus === 'delivered' ? new Date().toISOString() : undefined,
        error_message: errorDetail || undefined,
      })
      .eq('provider_message_id', emailId)
      .select('id, review_id')
      .maybeSingle();

    if (log?.review_id) {
      const reviewEmailStatus =
        mappedStatus === 'delivered'
          ? 'delivered'
          : mappedStatus === 'bounced'
          ? 'bounced'
          : mappedStatus === 'failed'
          ? 'failed'
          : mappedStatus === 'sent'
          ? 'sent'
          : 'pending';

      await supabase
        .from('reviews')
        .update({
          email_delivery_status: reviewEmailStatus,
          email_error: errorDetail || null,
        })
        .eq('id', log.review_id);
    }

    return NextResponse.json({ received: true, status: mappedStatus });
  } catch (err) {
    console.error('Resend webhook error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Webhook error.' },
      { status: 400 }
    );
  }
}
