import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getResendConfig, isValidEmail } from '@/lib/email/resend';

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const businessId = searchParams.get('business_id');

    let bizQuery = supabase
      .from('businesses')
      .select('id, owner_id, name, contact_email, reply_to_email, notification_email')
      .eq('owner_id', user.id);

    if (businessId) {
      bizQuery = bizQuery.eq('id', businessId);
    }

    const { data: business } = await bizQuery.order('created_at', { ascending: true }).limit(1).maybeSingle();
    if (!business) {
      return NextResponse.json({ error: 'Business not found.' }, { status: 404 });
    }

    const resendConfig = getResendConfig();

    let settings = null;
    let migrationRequired = false;
    const { data, error } = await supabase
      .from('email_settings')
      .select('*')
      .eq('business_id', business.id)
      .maybeSingle();

    if (error) {
      if (error.message?.includes('email_settings') || error.code === '42P01' || error.code === 'PGRST205') {
        migrationRequired = true;
      }
    } else {
      settings = data;
    }

    const computedStatus = !resendConfig.configured
      ? 'not_configured'
      : settings?.verification_status || 'verified';

    return NextResponse.json({
      success: true,
      migrationRequired,
      provider: {
        name: 'Resend',
        configured: resendConfig.configured,
        hasApiKey: resendConfig.hasApiKey,
        hasFromEmail: resendConfig.hasFromEmail,
        verifiedFromEmail: resendConfig.fromEmail || null,
        webhookConfigured: Boolean(resendConfig.webhookSecret),
      },
      settings: settings || {
        business_id: business.id,
        contact_email: business.contact_email || null,
        reply_to_email: business.reply_to_email || null,
        desired_sender_email: null,
        verified_sender_email: null,
        sender_domain: null,
        verification_status: computedStatus,
        notification_preferences: {
          negative_review_alert: true,
          new_review_alert: false,
          failed_email_alert: true,
          report_delivery_alert: true,
        },
        last_test_sent_at: null,
        last_test_status: null,
        last_error: null,
      },
    });
  } catch (err) {
    console.error('Email settings GET error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    const body = await request.json();
    const {
      business_id,
      contact_email,
      reply_to_email,
      desired_sender_email,
      notification_preferences,
    } = body;

    if (!business_id || typeof business_id !== 'string') {
      return NextResponse.json({ error: 'Missing business_id.' }, { status: 400 });
    }

    // Verify ownership
    const { data: business } = await supabase
      .from('businesses')
      .select('id, owner_id')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!business) {
      return NextResponse.json({ error: 'Business not found or access denied.' }, { status: 404 });
    }

    if (contact_email && !isValidEmail(contact_email)) {
      return NextResponse.json({ error: 'Invalid business contact email.' }, { status: 400 });
    }
    if (reply_to_email && !isValidEmail(reply_to_email)) {
      return NextResponse.json({ error: 'Invalid reply-to email.' }, { status: 400 });
    }
    if (desired_sender_email && !isValidEmail(desired_sender_email)) {
      return NextResponse.json({ error: 'Invalid desired sender email.' }, { status: 400 });
    }

    const resendConfig = getResendConfig();
    const senderDomain = desired_sender_email
      ? String(desired_sender_email).split('@')[1]?.toLowerCase() || null
      : null;

    // Never auto-verify a custom sender email entered by the owner.
    // Only mark verified if it matches the server's configured verified RESEND_FROM_EMAIL domain.
    let verificationStatus: 'not_configured' | 'pending_verification' | 'verified' | 'failed' =
      resendConfig.configured ? 'verified' : 'not_configured';

    if (desired_sender_email && resendConfig.configured) {
      const serverFromLower = resendConfig.fromEmail.toLowerCase();
      const desiredLower = String(desired_sender_email).trim().toLowerCase();
      if (serverFromLower.includes(desiredLower)) {
        verificationStatus = 'verified';
      } else {
        verificationStatus = 'pending_verification';
      }
    }

    const safePrefs = {
      negative_review_alert: Boolean(notification_preferences?.negative_review_alert ?? true),
      new_review_alert: Boolean(notification_preferences?.new_review_alert ?? false),
      failed_email_alert: Boolean(notification_preferences?.failed_email_alert ?? true),
      report_delivery_alert: Boolean(notification_preferences?.report_delivery_alert ?? true),
    };

    // Save to email_settings
    const { data: saved, error: upsertError } = await supabase
      .from('email_settings')
      .upsert(
        {
          business_id,
          contact_email: contact_email?.trim().toLowerCase() || null,
          reply_to_email: reply_to_email?.trim().toLowerCase() || null,
          desired_sender_email: desired_sender_email?.trim().toLowerCase() || null,
          sender_domain: senderDomain,
          verification_status: verificationStatus,
          notification_preferences: safePrefs,
        },
        { onConflict: 'business_id' }
      )
      .select()
      .maybeSingle();

    if (upsertError) {
      return NextResponse.json(
        {
          error:
            upsertError.code === 'PGRST205' || upsertError.message?.includes('email_settings')
              ? 'Database migration 001_product_upgrade.sql has not been run yet in Supabase.'
              : upsertError.message,
        },
        { status: 500 }
      );
    }

    // Also mirror contact/reply-to email on businesses table (best-effort)
    await supabase
      .from('businesses')
      .update({
        contact_email: contact_email?.trim().toLowerCase() || null,
        reply_to_email: reply_to_email?.trim().toLowerCase() || null,
      })
      .eq('id', business_id)
      .then(() => undefined, () => undefined);

    return NextResponse.json({
      success: true,
      settings: saved,
      message:
        verificationStatus === 'pending_verification'
          ? 'Settings saved. Your custom sender domain requires verification in Resend before it can be used as the From address. Until then, verified system sender with your Reply-To address will be used.'
          : 'Email settings saved successfully.',
    });
  } catch (err) {
    console.error('Email settings PUT error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
