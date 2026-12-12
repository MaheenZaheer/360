import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isValidEmail } from '@/lib/email/resend';

function computeNextRunAt(frequency: 'daily' | 'weekly' | 'monthly'): string {
  const next = new Date();
  if (frequency === 'daily') next.setUTCDate(next.getUTCDate() + 1);
  else if (frequency === 'weekly') next.setUTCDate(next.getUTCDate() + 7);
  else next.setUTCMonth(next.getUTCMonth() + 1);
  return next.toISOString();
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const businessId = searchParams.get('business_id');
    if (!businessId) return NextResponse.json({ error: 'Missing business_id.' }, { status: 400 });

    const { data: biz } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', businessId)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (!biz) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    const { data, error } = await supabase
      .from('scheduled_reports')
      .select('*')
      .eq('business_id', businessId)
      .order('created_at', { ascending: false });

    if (error) {
      if (error.code === 'PGRST205' || error.message?.includes('scheduled_reports')) {
        return NextResponse.json({ success: true, schedules: [], migrationRequired: true });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, schedules: data || [], migrationRequired: false });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Internal server error.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const body = await request.json();
    const { business_id, name, frequency, period_days, recipients, send_time, timezone, custom_message } = body;

    if (!business_id || !name?.trim() || !Array.isArray(recipients) || recipients.length === 0) {
      return NextResponse.json({ error: 'Missing required schedule fields.' }, { status: 400 });
    }

    const cleanRecipients = Array.from(
      new Set(
        recipients.map((r: unknown) => String(r || '').trim().toLowerCase()).filter(isValidEmail)
      )
    );
    if (cleanRecipients.length === 0) {
      return NextResponse.json({ error: 'No valid recipient emails provided.' }, { status: 400 });
    }

    const { data: biz } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (!biz) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    const safeFreq: 'daily' | 'weekly' | 'monthly' =
      frequency === 'daily' || frequency === 'monthly' ? frequency : 'weekly';

    const { data, error } = await supabase
      .from('scheduled_reports')
      .insert({
        business_id,
        name: name.trim().slice(0, 100),
        frequency: safeFreq,
        period_days: Math.max(1, Math.min(365, Number(period_days) || (safeFreq === 'daily' ? 1 : safeFreq === 'weekly' ? 7 : 30))),
        recipients: cleanRecipients,
        send_time: send_time || '09:00',
        timezone: timezone || 'UTC',
        custom_message: custom_message?.trim() || null,
        enabled: true,
        next_run_at: computeNextRunAt(safeFreq),
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        {
          error:
            error.code === 'PGRST205' || error.message?.includes('scheduled_reports')
              ? 'Run supabase/migrations/001_product_upgrade.sql in Supabase first to create scheduled reports.'
              : error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, schedule: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Internal server error.' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const body = await request.json();
    const { id, business_id, enabled } = body;
    if (!id || !business_id) return NextResponse.json({ error: 'Missing id or business_id.' }, { status: 400 });

    const { data: biz } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (!biz) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    const { data, error } = await supabase
      .from('scheduled_reports')
      .update({ enabled: Boolean(enabled) })
      .eq('id', id)
      .eq('business_id', business_id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true, schedule: data });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Internal server error.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const businessId = searchParams.get('business_id');
    if (!id || !businessId) return NextResponse.json({ error: 'Missing id or business_id.' }, { status: 400 });

    const { data: biz } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', businessId)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (!biz) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    const { error } = await supabase
      .from('scheduled_reports')
      .delete()
      .eq('id', id)
      .eq('business_id', businessId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Internal server error.' }, { status: 500 });
  }
}
