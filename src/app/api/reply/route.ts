import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { suggestReply, isAIConfigured } from '@/lib/ai/provider';
import type { Review } from '@/lib/types';

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    // 1. Only logged-in business owners can use this
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 });
    }

    const { review_id } = await request.json();
    if (!review_id || typeof review_id !== 'string') {
      return NextResponse.json({ error: 'Missing review_id.' }, { status: 400 });
    }

    if (!isAIConfigured()) {
      return NextResponse.json(
        { error: 'AI is not configured. Set AI_PROVIDER and AI_API_KEY in .env.local.' },
        { status: 503 }
      );
    }

    // 2. Row Level Security only returns reviews of this owner's businesses
    const { data: review, error: reviewError } = await supabase
      .from('reviews')
      .select('*')
      .eq('id', review_id)
      .maybeSingle();

    if (reviewError || !review) {
      return NextResponse.json({ error: 'Review not found or access denied.' }, { status: 404 });
    }

    const { data: business } = await supabase
      .from('businesses')
      .select('name')
      .eq('id', review.business_id)
      .maybeSingle();

    // 3. Generate the suggested reply
    const result = await suggestReply(review as Review, business?.name || 'our business');

    if (!result.success || !result.reply) {
      return NextResponse.json(
        { error: result.error || 'Could not generate a reply.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, reply: result.reply });
  } catch (err) {
    console.error('Reply API route error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
