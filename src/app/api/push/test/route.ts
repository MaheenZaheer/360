import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { sendWebPushToBusiness } from '@/lib/push';

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

    const { business_id } = await request.json();
    if (!business_id) {
      return NextResponse.json({ error: 'Missing business_id.' }, { status: 400 });
    }

    const { data: biz } = await supabase
      .from('businesses')
      .select('id, name')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (!biz) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

    const result = await sendWebPushToBusiness({
      supabase,
      businessId: biz.id,
      title: `${biz.name} — Test Push Alert`,
      body: 'Feedback360 phone & desktop push notifications are active.',
      url: '/dashboard',
      tag: 'feedback360-test',
    });

    if (!result.configured) {
      return NextResponse.json(
        {
          success: false,
          error: 'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not configured on the server.',
        },
        { status: 503 }
      );
    }

    if (result.sent === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            result.failed > 0
              ? 'Push delivery failed for the stored subscription (it may have expired).'
              : 'No active push subscriptions found for this business. Enable notifications first.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      sent: result.sent,
      failed: result.failed,
      message: `Test push notification sent to ${result.sent} subscribed device(s).`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
