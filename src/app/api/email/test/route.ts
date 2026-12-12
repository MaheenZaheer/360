import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { sendEmailViaResend, isValidEmail } from '@/lib/email/resend';
import { buildTestEmail } from '@/lib/email/templates';

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    const body = await request.json();
    const { business_id, recipient_email } = body;

    if (!business_id || !isValidEmail(recipient_email)) {
      return NextResponse.json(
        { error: 'Please provide a valid business_id and recipient email address.' },
        { status: 400 }
      );
    }

    const { data: business } = await supabase
      .from('businesses')
      .select('id, name, reply_to_email, contact_email')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!business) {
      return NextResponse.json({ error: 'Business not found or access denied.' }, { status: 404 });
    }

    const emailContent = buildTestEmail(
      business.name,
      business.reply_to_email || business.contact_email || null
    );

    const result = await sendEmailViaResend({
      supabase,
      businessId: business.id,
      emailType: 'test_email',
      to: recipient_email.trim(),
      recipientName: user.email || 'Owner',
      replyTo: business.reply_to_email || business.contact_email || null,
      subject: emailContent.subject,
      html: emailContent.html,
      text: emailContent.text,
    });

    // Update last test result on email_settings (best effort)
    await supabase
      .from('email_settings')
      .update({
        last_test_sent_at: new Date().toISOString(),
        last_test_status: result.success ? 'sent' : 'failed',
        last_error: result.success ? null : result.error || 'Failed',
      })
      .eq('business_id', business.id)
      .then(() => undefined, () => undefined);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          configured: result.configured,
          error: result.error || 'Failed to send test email.',
        },
        { status: result.configured ? 502 : 503 }
      );
    }

    return NextResponse.json({
      success: true,
      configured: true,
      messageId: result.messageId,
      senderUsed: result.senderUsed,
      message: `Test email sent to ${recipient_email.trim()} via ${result.senderUsed}.`,
    });
  } catch (err) {
    console.error('Test email error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
