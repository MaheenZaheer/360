import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { generateSlug, isValidEmail } from '@/lib/utils';

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Please sign in to update your business settings.' }, { status: 401 });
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

    const cleanName = name.trim().slice(0, 120);
    const cleanIndustry = (industry || niche || 'other').toString().trim().slice(0, 60);
    const cleanNiche = (niche || industry || 'other').toString().trim().toLowerCase().slice(0, 40);

    // Handle local fallback business id ('default') by creating a real row for this owner
    if (business_id === 'default') {
      const slug = generateSlug(cleanName);
      const { data: created, error: createErr } = await supabase
        .from('businesses')
        .insert({
          owner_id: user.id,
          name: cleanName,
          slug,
          industry: cleanIndustry,
          description: description?.trim() || null,
          website: website?.trim() || null,
        })
        .select()
        .single();

      if (createErr || !created) {
        return NextResponse.json(
          {
            error: createErr?.message?.includes('permission denied')
              ? 'Database permissions need updating. Please run supabase/migrations/003_fix_businesses_grants_and_policies.sql in Supabase SQL Editor.'
              : createErr?.message || 'Could not create business record.',
          },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        business: created,
        message: 'Business profile created and saved successfully.',
      });
    }

    // Verify ownership & fetch existing row so partial updates preserve existing fields
    const { data: existing, error: fetchErr } = await supabase
      .from('businesses')
      .select('*')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json(
        {
          error: fetchErr.message?.includes('permission denied')
            ? 'Database permissions for businesses table need updating. Run supabase/migrations/003_fix_businesses_grants_and_policies.sql in Supabase SQL Editor.'
            : fetchErr.message,
        },
        { status: 500 }
      );
    }

    if (!existing) {
      return NextResponse.json({ error: 'Business not found or access denied.' }, { status: 404 });
    }

    const fullPatch: Record<string, unknown> = {
      name: cleanName,
      industry: cleanIndustry,
      niche: cleanNiche,
      description: description !== undefined ? (description?.trim() || null) : existing.description,
      contact_email:
        contact_email !== undefined
          ? contact_email?.trim().toLowerCase() || null
          : existing.contact_email ?? null,
      reply_to_email:
        reply_to_email !== undefined
          ? reply_to_email?.trim().toLowerCase() || null
          : existing.reply_to_email ?? null,
      notification_email:
        notification_email !== undefined
          ? notification_email?.trim().toLowerCase() || null
          : existing.notification_email ?? null,
      phone: phone !== undefined ? phone?.trim() || null : existing.phone ?? null,
      website: website !== undefined ? website?.trim() || null : existing.website ?? null,
      address: address !== undefined ? address?.trim() || null : existing.address ?? null,
      logo_url: logo_url !== undefined ? logo_url?.trim() || null : existing.logo_url ?? null,
      timezone: timezone !== undefined ? timezone?.trim() || 'UTC' : existing.timezone ?? 'UTC',
      privacy_notice:
        privacy_notice !== undefined ? privacy_notice?.trim() || null : existing.privacy_notice ?? null,
      duplicate_window_hours:
        duplicate_window_hours !== undefined
          ? Math.max(0, Math.min(720, Number(duplicate_window_hours) || 0))
          : existing.duplicate_window_hours ?? 0,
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
      .eq('owner_id', user.id)
      .select()
      .single();

    // Graceful fallback if additive columns aren't migrated yet
    if (
      error &&
      (error.message?.includes('column') ||
        error.message?.includes('niche') ||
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
        .eq('owner_id', user.id)
        .select()
        .single();
      updated = retry.data;
      error = retry.error;

      if (!error && updated) {
        return NextResponse.json({
          success: true,
          business: updated,
          partial: true,
          message:
            'Core business details saved. Run supabase/migrations/001_product_upgrade.sql in Supabase to persist extended profile fields.',
        });
      }
    }

    if (error) {
      const isPermDenied =
        error.code === '42501' || error.message?.toLowerCase().includes('permission denied');
      return NextResponse.json(
        {
          error: isPermDenied
            ? 'Permission denied updating businesses table. Run supabase/migrations/003_fix_businesses_grants_and_policies.sql in Supabase SQL Editor (grants UPDATE to authenticated role with strict owner RLS).'
            : error.message,
        },
        { status: isPermDenied ? 403 : 500 }
      );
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
