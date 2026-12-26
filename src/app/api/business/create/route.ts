import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { generateSlug } from '@/lib/utils';
import { NICHE_LABELS, normalizeNiche } from '@/lib/niche-templates';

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
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!rawName || rawName.length < 2) {
      return NextResponse.json(
        { error: 'Business name must be at least 2 characters.' },
        { status: 400 }
      );
    }

    const niche = normalizeNiche(body.niche || body.industry || 'restaurant');
    const cleanName = rawName.slice(0, 120);
    const slug = generateSlug(cleanName);

    const fullPayload = {
      owner_id: user.id,
      name: cleanName,
      slug,
      niche,
      industry: NICHE_LABELS[niche],
      description: typeof body.description === 'string' ? body.description.trim() || null : null,
      contact_email: user.email || null,
      onboarding_completed: true,
    };

    let { data: created, error } = await supabase
      .from('businesses')
      .insert(fullPayload)
      .select()
      .single();

    if (error && (error.message?.includes('niche') || error.message?.includes('onboarding_completed'))) {
      const retry = await supabase
        .from('businesses')
        .insert({
          owner_id: user.id,
          name: cleanName,
          slug,
          industry: NICHE_LABELS[niche],
          description: fullPayload.description,
        })
        .select()
        .single();
      created = retry.data;
      error = retry.error;
    }

    if (error || !created) {
      return NextResponse.json(
        { error: error?.message || 'Could not create business.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, business: created }, { status: 201 });
  } catch (err) {
    console.error('Business create error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
