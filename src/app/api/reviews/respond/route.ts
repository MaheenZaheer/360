
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };

    return entities[char];
  });
}

export async function POST(request: NextRequest) {
  try {
    // Authenticate owner
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Please log in first.' },
        { status: 401 }
      );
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

    // Fetch review
    const { data: review, error: reviewError } = await supabase
      .from('reviews')
      .select(
        'id, business_id, customer_email, customer_name, comment'
      )
      .eq('id', review_id)
      .maybeSingle();

    if (reviewError || !review) {
      console.error('Review lookup error:', reviewError);

      return NextResponse.json(
        { error: 'Review not found or access denied.' },
        { status: 404 }
      );
    }

    // Verify business belongs to logged-in owner
    const { data: business, error: businessError } = await supabase
      .from('businesses')
      .select('id, name, slug')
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

    // Save reply first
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
      console.error('Reply save error:', updateError);

      return NextResponse.json(
        {
          error: updateError?.message || 'Reply could not be saved.',
        },
        { status: 500 }
      );
    }

    // If email is unavailable, reply remains saved
    if (!review.customer_email) {
      return NextResponse.json({
        success: true,
        emailSent: false,
        message: 'Reply saved. Customer email is not available.',
        repliedAt,
        status: newStatus,
      });
    }

    // Resend configuration
    const resendKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL;

    if (!resendKey || !fromEmail) {
      console.error('Resend configuration is missing.');

      return NextResponse.json({
        success: true,
        emailSent: false,
        message: 'Reply saved, but email configuration is missing.',
        repliedAt,
        status: newStatus,
      });
    }

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

    const reviewUrl =
      `${appUrl.replace(/\/$/, '')}/r/${encodeURIComponent(business.slug)}`;

    const customerName = escapeHtml(
      review.customer_name || 'Customer'
    );

    const businessName = escapeHtml(business.name);
    const safeReply = escapeHtml(cleanReply);
    const safeComment = escapeHtml(review.comment || '');

    // Send customer email
    try {
      const emailResponse = await fetch(
        'https://api.resend.com/emails',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [review.customer_email],
            subject: `${business.name} has responded to your review`,
            html: `
              <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;color:#222;">
                <h2>Business Response Received!</h2>

                <p>Hello ${customerName},</p>

                <p>
                  <strong>${businessName}</strong>
                  has responded to your feedback.
                </p>

                <div style="background:#f5f5f5;padding:16px;border-radius:8px;margin:20px 0;">
                  <h3>Your Review</h3>
                  <p>${safeComment}</p>
                </div>

                <div style="background:#eef2ff;padding:16px;border-radius:8px;margin:20px 0;">
                  <h3>Business Response</h3>
                  <p style="white-space:pre-wrap;">${safeReply}</p>
                </div>

                <p>
                  <a href="${reviewUrl}"
                    style="display:inline-block;background:#4f46e5;color:white;padding:12px 20px;text-decoration:none;border-radius:8px;">
                    View Public Review
                  </a>
                </p>

                <p>Thank you for sharing your feedback!</p>
                <p>Feedback360</p>
              </div>
            `,
          }),
        }
      );

      const emailResult = await emailResponse.json();

      if (!emailResponse.ok) {
        console.error('Resend error:', emailResult);

        return NextResponse.json({
          success: true,
          emailSent: false,
          message: 'Reply saved, but email delivery failed.',
          repliedAt,
          status: newStatus,
        });
      }

      return NextResponse.json({
        success: true,
        emailSent: true,
        message: 'Reply saved and customer notified by email.',
        repliedAt,
        status: newStatus,
      });
    } catch (emailError) {
      console.error('Email sending error:', emailError);

      return NextResponse.json({
        success: true,
        emailSent: false,
        message: 'Reply saved, but email could not be sent.',
        repliedAt,
        status: newStatus,
      });
    }
  } catch (error) {
    console.error('Review response API error:', error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Internal server error.',
      },
      { status: 500 }
    );
  }
}
