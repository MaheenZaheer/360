
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { classifySentiment } from '@/lib/ai/provider';
import type { Review } from '@/lib/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const {
      business_id,
      customer_name,
      customer_email,
      rating,
      comment,
      category_ratings,
      would_recommend,
      public_consent,
    } = body;

    // Validate business
    if (!business_id || typeof business_id !== 'string') {
      return NextResponse.json(
        { error: 'Missing or invalid business_id.' },
        { status: 400 }
      );
    }

    // Validate rating
    const numRating = Number(rating);

    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      return NextResponse.json(
        { error: 'Rating must be between 1 and 5.' },
        { status: 400 }
      );
    }

    // Validate comment
    if (
      typeof comment !== 'string' ||
      comment.trim().length < 5 ||
      comment.trim().length > 5000
    ) {
      return NextResponse.json(
        { error: 'Feedback must contain 5 to 5000 characters.' },
        { status: 400 }
      );
    }

    // Validate email
    const cleanEmail =
      typeof customer_email === 'string'
        ? customer_email.trim().toLowerCase()
        : '';

    if (
      cleanEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
    ) {
      return NextResponse.json(
        { error: 'Please provide a valid email address.' },
        { status: 400 }
      );
    }

    // Require consent
    if (public_consent !== true) {
      return NextResponse.json(
        { error: 'Public review consent is required.' },
        { status: 400 }
      );
    }

    // Validate customer name
    const cleanName =
      typeof customer_name === 'string'
        ? customer_name.trim().slice(0, 100)
        : null;

    // Sanitize category ratings
    const cleanCategories: Record<string, number> = {};

    if (
      category_ratings &&
      typeof category_ratings === 'object' &&
      !Array.isArray(category_ratings)
    ) {
      for (const [key, val] of Object.entries(category_ratings)) {
        const n = Number(val);

        if (
          key.length <= 40 &&
          Number.isInteger(n) &&
          n >= 1 &&
          n <= 5
        ) {
          cleanCategories[key] = n;
        }
      }
    }

    const cleanRecommend =
      typeof would_recommend === 'boolean'
        ? would_recommend
        : null;

    // Supabase configuration
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json(
        { error: 'Database environment variables are missing.' },
        { status: 500 }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Verify business exists
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id')
      .eq('id', business_id)
      .maybeSingle();

    if (bizError || !business) {
      console.error('Business lookup error:', bizError);

      return NextResponse.json(
        { error: 'Associated business not found.' },
        { status: 404 }
      );
    }

    // Classify sentiment
    const dummyReview: Review = {
      id: '',
      business_id,
      customer_name: cleanName,
      rating: numRating,
      comment: comment.trim(),
      sentiment: null,
      source: 'link',
      created_at: new Date().toISOString(),
    };

    const { sentiment } = await classifySentiment(dummyReview);

    const reviewId = crypto.randomUUID();

    const computedSentiment =
      sentiment ||
      (numRating >= 4
        ? 'positive'
        : numRating === 3
          ? 'neutral'
          : 'negative');

    // Save review and private customer email
    const { error: insertError } = await supabase
      .from('reviews')
      .insert({
        id: reviewId,
        business_id,
        customer_name: cleanName,
        customer_email: cleanEmail,
        rating: numRating,
        comment: comment.trim(),
        sentiment: computedSentiment,
        source: 'link',
        category_ratings:
          Object.keys(cleanCategories).length
            ? cleanCategories
            : null,
        would_recommend: cleanRecommend,
      });

    if (insertError) {
      console.error('Review insertion error:', insertError);

      return NextResponse.json(
        { error: insertError.message || 'Failed to save review.' },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        review: {
          id: reviewId,
          business_id,
          customer_name: cleanName,
          rating: numRating,
          comment: comment.trim(),
          sentiment: computedSentiment,
          created_at: new Date().toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('API /api/reviews error:', error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Internal server error.',
      },
      { status: 500 }
    );
  }
}
