// Server-side Resend email delivery helper with safe sender rules & logging
import type { SupabaseClient } from '@supabase/supabase-js';
import type { EmailLog } from '@/lib/types';

export interface EmailAttachment {
  filename: string;
  content: string; // base64 encoded
}

export interface SendEmailInput {
  supabase: SupabaseClient;
  businessId: string;
  reviewId?: string | null;
  campaignId?: string | null;
  reportHistoryId?: string | null;
  emailType: EmailLog['email_type'];
  to: string;
  recipientName?: string | null;
  replyTo?: string | null;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
  metadata?: Record<string, unknown>;
  existingLogId?: string;
  retryCount?: number;
}

export interface SendEmailResult {
  success: boolean;
  configured: boolean;
  status: 'sent' | 'failed' | 'skipped';
  messageId?: string;
  logId?: string;
  error?: string;
  senderUsed?: string;
}

export function getResendConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim() || '';
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || '';
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET?.trim() || '';

  return {
    apiKey,
    fromEmail,
    webhookSecret,
    configured: Boolean(apiKey && fromEmail),
    hasApiKey: Boolean(apiKey),
    hasFromEmail: Boolean(fromEmail),
  };
}

export function isValidEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const clean = email.trim();
  return clean.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

/**
 * Resolve the sender address. NEVER spoofs unverified user signup addresses.
 * Only uses a business's verified_sender_email if explicitly marked verified
 * in email_settings; otherwise uses the server-level verified RESEND_FROM_EMAIL.
 */
export async function resolveBusinessEmailIdentity(
  supabase: SupabaseClient,
  businessId: string,
  fallbackReplyTo?: string | null
): Promise<{
  senderEmail: string | null;
  replyToEmail: string | null;
  verificationStatus: 'not_configured' | 'pending_verification' | 'verified' | 'failed';
  serverConfigured: boolean;
}> {
  const config = getResendConfig();
  let replyToEmail: string | null = isValidEmail(fallbackReplyTo) ? fallbackReplyTo!.trim() : null;
  let senderEmail: string | null = config.fromEmail || null;
  let verificationStatus: 'not_configured' | 'pending_verification' | 'verified' | 'failed' =
    config.configured ? 'verified' : 'not_configured';

  try {
    const { data: settings } = await supabase
      .from('email_settings')
      .select('reply_to_email, contact_email, verified_sender_email, verification_status')
      .eq('business_id', businessId)
      .maybeSingle();

    if (settings) {
      if (isValidEmail(settings.reply_to_email)) {
        replyToEmail = settings.reply_to_email;
      } else if (isValidEmail(settings.contact_email)) {
        replyToEmail = settings.contact_email;
      }

      if (
        settings.verification_status === 'verified' &&
        isValidEmail(settings.verified_sender_email)
      ) {
        senderEmail = settings.verified_sender_email;
      }

      if (!config.configured) {
        verificationStatus = 'not_configured';
      } else if (settings.verification_status) {
        verificationStatus = settings.verification_status;
      }
    }
  } catch {
    // Table may not exist yet before migration is run — gracefully use env defaults
  }

  return {
    senderEmail,
    replyToEmail,
    verificationStatus,
    serverConfigured: config.configured,
  };
}

export async function sendEmailViaResend(input: SendEmailInput): Promise<SendEmailResult> {
  const config = getResendConfig();

  if (!isValidEmail(input.to)) {
    return {
      success: false,
      configured: config.configured,
      status: 'skipped',
      error: 'Recipient email address is missing or invalid.',
    };
  }

  const identity = await resolveBusinessEmailIdentity(
    input.supabase,
    input.businessId,
    input.replyTo
  );

  // Determine exact Resend "from" header (never spoof)
  const fromAddress = identity.senderEmail || config.fromEmail;
  const replyTo = isValidEmail(input.replyTo)
    ? input.replyTo!.trim()
    : identity.replyToEmail;

  // Helper to persist log (tolerates missing email_logs table gracefully)
  const saveLog = async (patch: {
    status: EmailLog['status'];
    provider_message_id?: string | null;
    error_message?: string | null;
    sent_at?: string | null;
    retry_count?: number;
  }): Promise<string | undefined> => {
    try {
      if (input.existingLogId) {
        const { data } = await input.supabase
          .from('email_logs')
          .update({
            status: patch.status,
            provider_message_id: patch.provider_message_id ?? null,
            error_message: patch.error_message ?? null,
            sent_at: patch.sent_at ?? null,
            retry_count: patch.retry_count ?? (input.retryCount ?? 0),
          })
          .eq('id', input.existingLogId)
          .select('id')
          .maybeSingle();
        return data?.id || input.existingLogId;
      }

      const { data } = await input.supabase
        .from('email_logs')
        .insert({
          business_id: input.businessId,
          review_id: input.reviewId || null,
          campaign_id: input.campaignId || null,
          report_history_id: input.reportHistoryId || null,
          email_type: input.emailType,
          recipient_email: input.to.trim().toLowerCase(),
          recipient_name: input.recipientName || null,
          reply_to_email: replyTo || null,
          sender_email: fromAddress || null,
          subject: input.subject,
          body_text: input.text || null,
          body_html: input.html,
          provider: 'resend',
          provider_message_id: patch.provider_message_id || null,
          status: patch.status,
          error_message: patch.error_message || null,
          retry_count: patch.retry_count ?? 0,
          metadata: input.metadata || {},
          sent_at: patch.sent_at || null,
        })
        .select('id')
        .maybeSingle();

      return data?.id;
    } catch {
      return undefined;
    }
  };

  if (!config.configured || !fromAddress) {
    const reason = !config.hasApiKey
      ? 'RESEND_API_KEY is not configured in server environment variables.'
      : 'RESEND_FROM_EMAIL (verified sender) is not configured in server environment variables.';
    const logId = await saveLog({
      status: 'failed',
      error_message: reason,
    });

    return {
      success: false,
      configured: false,
      status: 'failed',
      logId,
      error: reason,
    };
  }

  try {
    const payload: Record<string, unknown> = {
      from: fromAddress,
      to: [input.to.trim()],
      subject: input.subject,
      html: input.html,
    };
    if (input.text) payload.text = input.text;
    if (replyTo) payload.reply_to = replyTo;
    if (input.attachments && input.attachments.length > 0) {
      payload.attachments = input.attachments.map((a) => ({
        filename: a.filename,
        content: a.content,
      }));
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const errMsg =
        data?.message || data?.error?.message || `Resend API error (${res.status})`;
      const logId = await saveLog({
        status: 'failed',
        error_message: errMsg,
      });

      return {
        success: false,
        configured: true,
        status: 'failed',
        logId,
        error: errMsg,
        senderUsed: fromAddress,
      };
    }

    const sentAt = new Date().toISOString();
    const messageId = typeof data?.id === 'string' ? data.id : undefined;
    const logId = await saveLog({
      status: 'sent',
      provider_message_id: messageId || null,
      sent_at: sentAt,
      error_message: null,
    });

    return {
      success: true,
      configured: true,
      status: 'sent',
      messageId,
      logId,
      senderUsed: fromAddress,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Network error sending email via Resend.';
    const logId = await saveLog({
      status: 'failed',
      error_message: errMsg,
    });

    return {
      success: false,
      configured: true,
      status: 'failed',
      logId,
      error: errMsg,
      senderUsed: fromAddress,
    };
  }
}
