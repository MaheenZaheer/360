import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { generateSlug } from '@/lib/utils';

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const businessId = searchParams.get('business_id');
    if (!businessId) return NextResponse.json({ error: 'Missing business_id.' }, { status: 400 });

    const { data: business } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', businessId)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!business) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    const { data, error } = await supabase
      .from('review_collections')
      .select('*')
      .eq('business_id', businessId)
      .order('created_at', { ascending: false });

    if (error) {
      if (error.code === 'PGRST205' || error.message?.includes('review_collections')) {
        return NextResponse.json({ success: true, collections: [], migrationRequired: true });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, collections: data || [], migrationRequired: false });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const body = await request.json();
    const { business_id, name, description, template_id, visual_theme, template_snapshot } = body;

    if (!business_id || !name || typeof name !== 'string') {
      return NextResponse.json({ error: 'Missing business_id or collection name.' }, { status: 400 });
    }

    const { data: business } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!business) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    let snapshot = template_snapshot || null;
    if (template_id && !snapshot) {
      const { data: tpl } = await supabase
        .from('review_templates')
        .select('*')
        .eq('id', template_id)
        .eq('business_id', business_id)
        .maybeSingle();
      if (tpl) snapshot = tpl;
    }

    const { data, error } = await supabase
      .from('review_collections')
      .insert({
        business_id,
        name: name.trim().slice(0, 100),
        slug: generateSlug(name.trim()),
        description: description?.trim() || null,
        template_id: template_id || null,
        template_snapshot: snapshot,
        visual_theme: visual_theme || 'default',
        is_active: true,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        {
          error:
            error.code === 'PGRST205' || error.message?.includes('review_collections')
              ? 'Run supabase/migrations/001_product_upgrade.sql in Supabase first to create multiple collection links.'
              : error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, collection: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const businessId = searchParams.get('business_id');
    if (!id || !businessId) return NextResponse.json({ error: 'Missing id or business_id.' }, { status: 400 });

    const { data: business } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', businessId)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!business) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    const { error } = await supabase
      .from('review_collections')
      .delete()
      .eq('id', id)
      .eq('business_id', businessId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
