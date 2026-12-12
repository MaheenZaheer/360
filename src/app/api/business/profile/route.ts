import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isValidEmail } from '@/lib/email/resend';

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
      name,
      niche,
      industry,
      description,
      contact_email,
      reply_to_email,
      notification_email,
      phone,
      website,
      address,
      logo_url,
      timezone,
      privacy_notice,
      duplicate_window_hours,
      reporting_preferences,
      dashboard_modules,
      onboarding_completed,
    } = body;

    if (!business_id || typeof business_id !== 'string') {
      return NextResponse.json({ error: 'Missing business_id.' }, { status: 400 });
    }
    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ error: 'Business name is required.' }, { status: 400 });
    }
    if (contact_email && !isValidEmail(contact_email)) {
      return NextResponse.json({ error: 'Invalid business contact email.' }, { status: 400 });
    }
    if (reply_to_email && !isValidEmail(reply_to_email)) {
      return NextResponse.json({ error: 'Invalid reply-to email.' }, { status: 400 });
    }
    if (notification_email && !isValidEmail(notification_email)) {
      return NextResponse.json({ error: 'Invalid notification email.' }, { status: 400 });
    }

    // Verify ownership
    const { data: existing } = await supabase
      .from('businesses')
      .select('id, owner_id')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: 'Business not found or access denied.' }, { status: 404 });
    }

    const fullPatch: Record<string, unknown> = {
      name: name.trim().slice(0, 120),
      industry: (industry || niche || 'other').toString().trim().slice(0, 60),
      niche: (niche || industry || 'other').toString().trim().toLowerCase().slice(0, 40),
      description: description?.trim() || null,
      contact_email: contact_email?.trim().toLowerCase() || null,
      reply_to_email: reply_to_email?.trim().toLowerCase() || contact_email?.trim().toLowerCase() || null,
      notification_email: notification_email?.trim().toLowerCase() || contact_email?.trim().toLowerCase() || null,
      phone: phone?.trim() || null,
      website: website?.trim() || null,
      address: address?.trim() || null,
      logo_url: logo_url?.trim() || null,
      timezone: timezone?.trim() || 'UTC',
      privacy_notice: privacy_notice?.trim() || null,
      duplicate_window_hours: Math.max(0, Math.min(720, Number(duplicate_window_hours) || 0)),
      updated_at: new Date().toISOString(),
    };

    if (reporting_preferences && typeof reporting_preferences === 'object') {
      fullPatch.reporting_preferences = reporting_preferences;
    }
    if (dashboard_modules && typeof dashboard_modules === 'object') {
      fullPatch.dashboard_modules = dashboard_modules;
    }
    if (typeof onboarding_completed === 'boolean') {
      fullPatch.onboarding_completed = onboarding_completed;
    }

    let { data: updated, error } = await supabase
      .from('businesses')
      .update(fullPatch)
      .eq('id', business_id)
      .select()
      .single();

    // Graceful fallback if additive columns aren't migrated yet
    if (
      error &&
      (error.message?.includes('niche') ||
        error.message?.includes('contact_email') ||
        error.message?.includes('onboarding_completed') ||
        error.message?.includes('dashboard_modules'))
    ) {
      const retry = await supabase
        .from('businesses')
        .update({
          name: fullPatch.name,
          industry: fullPatch.industry,
          description: fullPatch.description,
          website: fullPatch.website,
          updated_at: fullPatch.updated_at,
        })
        .eq('id', business_id)
        .select()
        .single();
      updated = retry.data;
      error = retry.error;

      if (!error) {
        return NextResponse.json({
          success: true,
          business: updated,
          partial: true,
          message:
            'Core business details saved. Run supabase/migrations/001_product_upgrade.sql in Supabase to persist extended profile fields (phone, timezone, notification email, dashboard modules).',
        });
      }
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Also keep email_settings in sync best-effort
    if (contact_email || reply_to_email) {
      await supabase
        .from('email_settings')
        .upsert(
          {
            business_id,
            contact_email: fullPatch.contact_email,
            reply_to_email: fullPatch.reply_to_email,
          },
          { onConflict: 'business_id' }
        )
        .then(() => undefined, () => undefined);
    }

    return NextResponse.json({
      success: true,
      business: updated,
      message: 'Business profile saved successfully.',
    });
  } catch (err) {
    console.error('Business profile PUT error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
