import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Please log in first.' }, { status: 401 });
    }

    const body = await request.json();
    const { review_id, reply, resolve } = body;

    if (
      typeof review_id !== 'string' ||
      typeof reply !== 'string' ||
      reply.trim().length < 3 ||
      reply.trim().length > 5000
    ) {
      return NextResponse.json(
        { error: 'Reply must contain 3 to 5000 characters.' },
        { status: 400 }
      );
    }

    // Fetch review with RLS
    const { data: review, error: reviewError } = await supabase
      .from('reviews')
      .select('id, business_id, customer_name, comment, rating')
      .eq('id', review_id)
      .maybeSingle();

    if (reviewError || !review) {
      return NextResponse.json(
        { error: 'Review not found or access denied.' },
        { status: 404 }
      );
    }

    // Verify ownership
    const { data: business, error: businessError } = await supabase
      .from('businesses')
      .select('id, owner_id')
      .eq('id', review.business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (businessError || !business) {
      return NextResponse.json(
        { error: 'You are not authorized to reply to this review.' },
        { status: 403 }
      );
    }

    const cleanReply = reply.trim();
    const repliedAt = new Date().toISOString();
    const newStatus = resolve === true ? 'resolved' : 'replied';

    const { data: updatedReview, error: updateError } = await supabase
      .from('reviews')
      .update({
        owner_reply: cleanReply,
        replied_at: repliedAt,
        status: newStatus,
      })
      .eq('id', review_id)
      .select('id')
      .maybeSingle();

    if (updateError || !updatedReview) {
      return NextResponse.json(
        { error: updateError?.message || 'Reply could not be saved.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message:
        newStatus === 'resolved'
          ? 'Internal reply saved and review marked as resolved.'
          : 'Internal reply saved to your dashboard.',
      repliedAt,
      status: newStatus,
    });
  } catch (error) {
    console.error('Review response API error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
