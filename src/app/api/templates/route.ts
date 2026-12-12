import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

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
      .from('review_templates')
      .select('*')
      .eq('business_id', businessId)
      .order('created_at', { ascending: false });

    if (error) {
      if (error.code === 'PGRST205' || error.message?.includes('review_templates')) {
        return NextResponse.json({ success: true, templates: [], migrationRequired: true });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, templates: data || [], migrationRequired: false });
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
    const {
      business_id,
      name,
      description,
      niche,
      visual_theme,
      rating_categories,
      questions,
      include_recommend,
      privacy_notice,
      is_default,
      source_preset_key,
    } = body;

    if (!business_id || !name || typeof name !== 'string') {
      return NextResponse.json({ error: 'Missing business_id or template name.' }, { status: 400 });
    }

    const { data: business } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!business) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    if (is_default) {
      await supabase
        .from('review_templates')
        .update({ is_default: false })
        .eq('business_id', business_id);
    }

    const { data, error } = await supabase
      .from('review_templates')
      .insert({
        business_id,
        name: name.trim().slice(0, 100),
        description: description?.trim() || null,
        niche: niche || 'other',
        visual_theme: visual_theme || 'default',
        rating_categories: Array.isArray(rating_categories) ? rating_categories.slice(0, 15) : [],
        questions: Array.isArray(questions) ? questions.slice(0, 20) : [],
        include_recommend: include_recommend !== false,
        privacy_notice: privacy_notice?.trim() || null,
        is_default: Boolean(is_default),
        source_preset_key: source_preset_key || null,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        {
          error:
            error.code === 'PGRST205' || error.message?.includes('review_templates')
              ? 'Run supabase/migrations/001_product_upgrade.sql in Supabase first to save custom templates.'
              : error.message,
        },
        { status: 500 }
      );
    }

    if (is_default && data?.id) {
      await supabase
        .from('businesses')
        .update({ active_template_id: data.id, review_template: data.visual_theme })
        .eq('id', business_id)
        .then(() => undefined, () => undefined);
    }

    return NextResponse.json({ success: true, template: data }, { status: 201 });
  } catch (err) {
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
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const body = await request.json();
    const { id, business_id, is_default, ...updates } = body;

    if (!id || !business_id) {
      return NextResponse.json({ error: 'Missing template id or business_id.' }, { status: 400 });
    }

    const { data: business } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!business) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    if (is_default === true) {
      await supabase
        .from('review_templates')
        .update({ is_default: false })
        .eq('business_id', business_id);
    }

    const patch: Record<string, unknown> = {};
    if (typeof updates.name === 'string') patch.name = updates.name.trim().slice(0, 100);
    if (updates.description !== undefined) patch.description = updates.description?.trim() || null;
    if (updates.niche) patch.niche = updates.niche;
    if (updates.visual_theme) patch.visual_theme = updates.visual_theme;
    if (Array.isArray(updates.rating_categories)) patch.rating_categories = updates.rating_categories.slice(0, 15);
    if (Array.isArray(updates.questions)) patch.questions = updates.questions.slice(0, 20);
    if (typeof updates.include_recommend === 'boolean') patch.include_recommend = updates.include_recommend;
    if (updates.privacy_notice !== undefined) patch.privacy_notice = updates.privacy_notice?.trim() || null;
    if (typeof is_default === 'boolean') patch.is_default = is_default;

    const { data, error } = await supabase
      .from('review_templates')
      .update(patch)
      .eq('id', id)
      .eq('business_id', business_id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    if (is_default === true && data?.id) {
      await supabase
        .from('businesses')
        .update({ active_template_id: data.id, review_template: data.visual_theme })
        .eq('id', business_id)
        .then(() => undefined, () => undefined);
    }

    return NextResponse.json({ success: true, template: data });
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
    if (!id || !businessId) {
      return NextResponse.json({ error: 'Missing id or business_id.' }, { status: 400 });
    }

    const { data: business } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', businessId)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!business) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    const { error } = await supabase
      .from('review_templates')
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
