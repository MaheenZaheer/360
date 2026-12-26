import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getVapidConfig } from '@/lib/push';

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const businessId = searchParams.get('business_id');
    const endpoint = searchParams.get('endpoint');

    const vapid = getVapidConfig();

    let subscriptionsCount = 0;
    let subscribed = false;
    let migrationRequired = false;

    if (businessId) {
      const { data: biz } = await supabase
        .from('businesses')
        .select('id')
        .eq('id', businessId)
        .eq('owner_id', user.id)
        .maybeSingle();

      if (!biz) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

      const { data: subs, error } = await supabase
        .from('push_subscriptions')
        .select('id, endpoint')
        .eq('business_id', businessId)
        .eq('user_id', user.id);

      if (error) {
        if (error.code === 'PGRST205' || error.message?.includes('push_subscriptions')) {
          migrationRequired = true;
        }
      } else {
        subscriptionsCount = subs?.length || 0;
        subscribed = endpoint
          ? Boolean(subs?.some((s) => s.endpoint === endpoint))
          : subscriptionsCount > 0;
      }
    }

    return NextResponse.json({
      success: true,
      vapidConfigured: vapid.configured,
      publicKey: vapid.configured ? vapid.publicKey : null,
      subscribed,
      subscriptionsCount,
      migrationRequired,
    });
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
    const { business_id, subscription } = body;

    if (
      !business_id ||
      !subscription?.endpoint ||
      !subscription?.keys?.p256dh ||
      !subscription?.keys?.auth
    ) {
      return NextResponse.json(
        { error: 'Invalid push subscription payload.' },
        { status: 400 }
      );
    }

    const { data: biz } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!biz) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        user_id: user.id,
        business_id,
        endpoint: String(subscription.endpoint),
        p256dh: String(subscription.keys.p256dh),
        auth: String(subscription.keys.auth),
        user_agent: request.headers.get('user-agent')?.slice(0, 250) || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,endpoint' }
    );

    if (error) {
      return NextResponse.json(
        {
          error:
            error.code === 'PGRST205' || error.message?.includes('push_subscriptions')
              ? 'Run supabase/migrations/002_upgrade_notifications_pwa_csv_demo.sql in Supabase first.'
              : error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, message: 'Push notifications enabled for this device.' });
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

    const body = await request.json().catch(() => ({}));
    const endpoint = body?.endpoint;
    const businessId = body?.business_id;

    let query = supabase.from('push_subscriptions').delete().eq('user_id', user.id);
    if (typeof endpoint === 'string' && endpoint) {
      query = query.eq('endpoint', endpoint);
    } else if (typeof businessId === 'string' && businessId) {
      query = query.eq('business_id', businessId);
    }

    const { error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ success: true, message: 'Push notifications disabled for this device.' });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
