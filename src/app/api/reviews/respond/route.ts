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
      return NextResponse.json({ error: 'Please log in first.' }, { status: 401 });
    }

    const body = await request.json();
    const { review_id, reply, resolve } = body;

    if (
      typeof review_id !== 'string' ||
      typeof reply !== 'string' ||
      reply.trim().length < 3 ||
      reply.trim().length > 5000
    ) {
      return NextResponse.json(
        { error: 'Reply must contain 3 to 5000 characters.' },
        { status: 400 }
      );
    }

    // Fetch review with RLS
    const { data: review, error: reviewError } = await supabase
      .from('reviews')
      .select('id, business_id, customer_email, customer_name, comment, rating')
      .eq('id', review_id)
      .maybeSingle();

    if (reviewError || !review) {
      return NextResponse.json(
        { error: 'Review not found or access denied.' },
        { status: 404 }
      );
    }

    // Verify ownership
    const { data: business, error: businessError } = await supabase
      .from('businesses')
      .select('*')
      .eq('id', review.business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (businessError || !business) {
      return NextResponse.json(
        { error: 'You are not authorized to reply to this review.' },
        { status: 403 }
      );
    }

    const cleanReply = reply.trim();
    const repliedAt = new Date().toISOString();
    const newStatus = resolve === true ? 'resolved' : 'replied';

    // Save the actual owner's reply (never replaced by AI)
    const { data: updatedReview, error: updateError } = await supabase
      .from('reviews')
      .update({
        owner_reply: cleanReply,
        replied_at: repliedAt,
        status: newStatus,
      })
      .eq('id', review_id)
      .select('id')
      .maybeSingle();

    if (updateError || !updatedReview) {
      return NextResponse.json(
        { error: updateError?.message || 'Reply could not be saved.' },
        { status: 500 }
      );
    }

    // Validate customer email existence
    if (!isValidEmail(review.customer_email)) {
      await supabase
        .from('reviews')
        .update({
          email_delivery_status: 'skipped',
          email_error: 'Customer email is missing or invalid.',
        })
        .eq('id', review_id)
        .then(() => undefined, () => undefined);

      return NextResponse.json({
        success: true,
        emailSent: false,
        emailStatus: 'skipped',
        message: 'Reply saved. Customer email address is not available for this review.',
        repliedAt,
        status: newStatus,
      });
    }

    // Build professional owner-reply email using ACTUAL owner response
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const reviewUrl = `${appUrl}/r/${encodeURIComponent(business.slug)}`;

    const emailContent = buildOwnerReplyEmail({
      businessName: business.name,
      customerName: review.customer_name,
      originalComment: review.comment || '',
      rating: review.rating || 5,
      ownerReply: cleanReply,
      reviewUrl,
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
      metadata: {
        review_rating: review.rating,
        resolved: resolve === true,
      },
    });

    // Update email delivery tracking columns on reviews table (gracefully ignore if migration pending)
    try {
      await supabase
        .from('reviews')
        .update({
          email_delivery_status: sendResult.status,
          email_sent_at: sendResult.success ? new Date().toISOString() : null,
          email_error: sendResult.success ? null : sendResult.error || 'Delivery failed',
          last_email_log_id: sendResult.logId || null,
        })
        .eq('id', review_id);
    } catch {
      // Optional migration columns may not be applied yet
    }

    if (!sendResult.configured) {
      return NextResponse.json({
        success: true,
        emailSent: false,
        emailConfigured: false,
        emailStatus: 'failed',
        emailError: sendResult.error,
        logId: sendResult.logId,
        message: `Reply saved, but email delivery is not configured (${sendResult.error}). Configure RESEND_API_KEY and RESEND_FROM_EMAIL, then retry from Email Settings or this review.`,
        repliedAt,
        status: newStatus,
      });
    }

    if (!sendResult.success) {
      return NextResponse.json({
        success: true,
        emailSent: false,
        emailConfigured: true,
        emailStatus: 'failed',
        emailError: sendResult.error,
        logId: sendResult.logId,
        message: `Reply saved, but email delivery failed: ${sendResult.error}. You can retry sending it.`,
        repliedAt,
        status: newStatus,
      });
    }

    return NextResponse.json({
      success: true,
      emailSent: true,
      emailConfigured: true,
      emailStatus: 'sent',
      messageId: sendResult.messageId,
      logId: sendResult.logId,
      message: 'Reply saved and emailed to the customer successfully.',
      repliedAt,
      status: newStatus,
    });
  } catch (error) {
    console.error('Review response API error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
