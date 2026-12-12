import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { sendEmailViaResend, isValidEmail } from '@/lib/email/resend';
import { buildOwnerReplyEmail } from '@/lib/email/templates';

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    const body = await request.json();
    const { log_id, review_id } = body;

    if (!log_id && !review_id) {
      return NextResponse.json(
        { error: 'Provide either log_id or review_id to retry delivery.' },
        { status: 400 }
      );
    }

    // Retry from an email_logs entry
    if (typeof log_id === 'string') {
      const { data: log, error: logError } = await supabase
        .from('email_logs')
        .select('*')
        .eq('id', log_id)
        .maybeSingle();

      if (logError || !log) {
        return NextResponse.json({ error: 'Email log not found or access denied.' }, { status: 404 });
      }

      // Verify ownership
      const { data: business } = await supabase
        .from('businesses')
        .select('id, owner_id')
        .eq('id', log.business_id)
        .eq('owner_id', user.id)
        .maybeSingle();

      if (!business) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
      }

      const sendResult = await sendEmailViaResend({
        supabase,
        businessId: log.business_id,
        reviewId: log.review_id,
        campaignId: log.campaign_id,
        reportHistoryId: log.report_history_id,
        emailType: log.email_type,
        to: log.recipient_email,
        recipientName: log.recipient_name,
        replyTo: log.reply_to_email,
        subject: log.subject,
        html: log.body_html || `<p>${log.body_text || ''}</p>`,
        text: log.body_text || undefined,
        existingLogId: log.id,
        retryCount: (log.retry_count || 0) + 1,
      });

      if (log.review_id) {
        await supabase
          .from('reviews')
          .update({
            email_delivery_status: sendResult.status,
            email_sent_at: sendResult.success ? new Date().toISOString() : null,
            email_error: sendResult.success ? null : sendResult.error || 'Retry failed',
          })
          .eq('id', log.review_id)
          .then(() => undefined, () => undefined);
      }

      return NextResponse.json({
        success: sendResult.success,
        configured: sendResult.configured,
        status: sendResult.status,
        message: sendResult.success
          ? 'Email retried and sent successfully.'
          : sendResult.error || 'Retry failed.',
      }, { status: sendResult.success ? 200 : 502 });
    }

    // Retry directly from a review_id (works even if email_logs table wasn't populated before)
    const { data: review, error: revErr } = await supabase
      .from('reviews')
      .select('id, business_id, customer_email, customer_name, comment, rating, owner_reply')
      .eq('id', review_id)
      .maybeSingle();

    if (revErr || !review) {
      return NextResponse.json({ error: 'Review not found or access denied.' }, { status: 404 });
    }

    if (!review.owner_reply) {
      return NextResponse.json({ error: 'This review has no saved owner reply yet.' }, { status: 400 });
    }

    if (!isValidEmail(review.customer_email)) {
      return NextResponse.json({ error: 'Customer email is missing or invalid.' }, { status: 400 });
    }

    const { data: business } = await supabase
      .from('businesses')
      .select('*')
      .eq('id', review.business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!business) {
      return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }

    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const emailContent = buildOwnerReplyEmail({
      businessName: business.name,
      customerName: review.customer_name,
      originalComment: review.comment || '',
      rating: review.rating || 5,
      ownerReply: review.owner_reply,
      reviewUrl: `${appUrl}/r/${encodeURIComponent(business.slug)}`,
      contactEmail: business.contact_email || business.reply_to_email || null,
      contactPhone: business.phone || null,
      website: business.website || null,
    });

    const sendResult = await sendEmailViaResend({
      supabase,
      businessId: business.id,
      reviewId: review.id,
      emailType: 'owner_reply',
      to: review.customer_email,
      recipientName: review.customer_name || null,
      replyTo: business.reply_to_email || business.contact_email || null,
      subject: emailContent.subject,
      html: emailContent.html,
      text: emailContent.text,
      retryCount: 1,
    });

    await supabase
      .from('reviews')
      .update({
        email_delivery_status: sendResult.status,
        email_sent_at: sendResult.success ? new Date().toISOString() : null,
        email_error: sendResult.success ? null : sendResult.error || 'Retry failed',
        last_email_log_id: sendResult.logId || null,
      })
      .eq('id', review.id)
      .then(() => undefined, () => undefined);

    return NextResponse.json({
      success: sendResult.success,
      configured: sendResult.configured,
      status: sendResult.status,
      message: sendResult.success
        ? 'Reply email resent successfully.'
        : sendResult.error || 'Email retry failed.',
    }, { status: sendResult.success ? 200 : 502 });
  } catch (err) {
    console.error('Email retry error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
