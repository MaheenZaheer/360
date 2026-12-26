import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { classifySentiment } from '@/lib/ai/provider';
import { extractReviewIssues } from '@/lib/analytics';
import { sendWebPushToBusiness } from '@/lib/push';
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
      custom_answers,
      would_recommend,
      public_consent,
      template_id,
      collection_id,
    } = body;

    // Validate business
    if (!business_id || typeof business_id !== 'string') {
      return NextResponse.json({ error: 'Missing or invalid business_id.' }, { status: 400 });
    }

    // Validate rating
    const numRating = Number(rating);
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      return NextResponse.json({ error: 'Rating must be between 1 and 5.' }, { status: 400 });
    }

    // Validate comment
    if (typeof comment !== 'string' || comment.trim().length < 5 || comment.trim().length > 5000) {
      return NextResponse.json(
        { error: 'Feedback must contain 5 to 5000 characters.' },
        { status: 400 }
      );
    }

    // Optional customer email (validated if provided, never exposed publicly)
    const cleanEmail =
      typeof customer_email === 'string' && customer_email.trim()
        ? customer_email.trim().toLowerCase()
        : null;

    if (cleanEmail && (cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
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

    const cleanName =
      typeof customer_name === 'string' ? customer_name.trim().slice(0, 100) || null : null;

    // Sanitize category ratings
    const cleanCategories: Record<string, number> = {};
    if (category_ratings && typeof category_ratings === 'object' && !Array.isArray(category_ratings)) {
      for (const [key, val] of Object.entries(category_ratings)) {
        const n = Number(val);
        if (key.length <= 60 && Number.isInteger(n) && n >= 1 && n <= 5) {
          cleanCategories[key] = n;
        }
      }
    }

    // Sanitize custom answers
    const cleanAnswers: Record<string, string | number | boolean> = {};
    if (custom_answers && typeof custom_answers === 'object' && !Array.isArray(custom_answers)) {
      for (const [key, val] of Object.entries(custom_answers)) {
        if (key.length > 80) continue;
        if (typeof val === 'string' && val.trim()) {
          cleanAnswers[key] = val.trim().slice(0, 1000);
        } else if (typeof val === 'boolean' || typeof val === 'number') {
          cleanAnswers[key] = val;
        }
      }
    }

    const cleanRecommend = typeof would_recommend === 'boolean' ? would_recommend : null;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json({ error: 'Database environment variables are missing.' }, { status: 500 });
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Verify business exists and is not a demo placeholder
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id, duplicate_window_hours')
      .eq('id', business_id)
      .maybeSingle();

    let bizExists = Boolean(business);
    let duplicateWindowHours = 0;

    if (bizError) {
      const fallback = await supabase
        .from('businesses')
        .select('id')
        .eq('id', business_id)
        .maybeSingle();
      bizExists = Boolean(fallback.data);
    } else if (business?.duplicate_window_hours) {
      duplicateWindowHours = Number(business.duplicate_window_hours) || 0;
    }

    if (!bizExists) {
      return NextResponse.json({ error: 'Associated business not found.' }, { status: 404 });
    }

    // Optional configurable duplicate review protection (scoped to business + time window).
    if (duplicateWindowHours > 0 && cleanEmail) {
      const since = new Date(Date.now() - duplicateWindowHours * 3600 * 1000).toISOString();
      const { data: recentDup } = await supabase
        .from('reviews')
        .select('id')
        .eq('business_id', business_id)
        .eq('customer_email', cleanEmail)
        .gte('created_at', since)
        .limit(1);

      if (recentDup && recentDup.length > 0) {
        return NextResponse.json(
          {
            error: `You recently submitted a review for this business. You can submit another review after ${duplicateWindowHours} hour(s).`,
          },
          { status: 429 }
        );
      }
    }

    // Classify sentiment using AI provider (with rating fallback)
    const dummyReview: Review = {
      id: '',
      business_id,
      customer_name: cleanName,
      rating: numRating,
      comment: comment.trim(),
      sentiment: null,
      category_ratings: Object.keys(cleanCategories).length ? cleanCategories : null,
      source: 'link',
      created_at: new Date().toISOString(),
    };

    const { sentiment } = await classifySentiment(dummyReview);
    const computedSentiment =
      sentiment || (numRating >= 4 ? 'positive' : numRating === 3 ? 'neutral' : 'negative');

    const detectedIssues = extractReviewIssues({
      ...dummyReview,
      sentiment: computedSentiment,
    });

    const urgency: 'low' | 'medium' | 'high' | 'critical' =
      computedSentiment === 'negative' && numRating === 1
        ? 'critical'
        : computedSentiment === 'negative' || numRating <= 2
        ? 'high'
        : computedSentiment === 'neutral'
        ? 'medium'
        : 'low';

    const reviewId = crypto.randomUUID();

    // Try full insert with additive upgrade columns first
    let insertError = (
      await supabase.from('reviews').insert({
        id: reviewId,
        business_id,
        customer_name: cleanName,
        customer_email: cleanEmail,
        rating: numRating,
        comment: comment.trim(),
        sentiment: computedSentiment,
        source: collection_id ? 'collection' : 'link',
        category_ratings: Object.keys(cleanCategories).length ? cleanCategories : null,
        custom_answers: Object.keys(cleanAnswers).length ? cleanAnswers : null,
        would_recommend: cleanRecommend,
        template_id: typeof template_id === 'string' ? template_id : null,
        collection_id: typeof collection_id === 'string' ? collection_id : null,
        detected_issues: detectedIssues.length > 0 ? detectedIssues : null,
        urgency,
      })
    ).error;

    // Graceful fallback if new migration columns haven't been added in Supabase yet
    if (
      insertError &&
      (insertError.message?.includes('custom_answers') ||
        insertError.message?.includes('template_id') ||
        insertError.message?.includes('collection_id') ||
        insertError.message?.includes('detected_issues') ||
        insertError.message?.includes('urgency'))
    ) {
      const retry = await supabase.from('reviews').insert({
        id: reviewId,
        business_id,
        customer_name: cleanName,
        customer_email: cleanEmail,
        rating: numRating,
        comment: comment.trim(),
        sentiment: computedSentiment,
        source: 'link',
        category_ratings: Object.keys(cleanCategories).length ? cleanCategories : null,
        would_recommend: cleanRecommend,
      });
      insertError = retry.error;
    }

    if (insertError) {
      console.error('Review insertion error:', insertError);
      return NextResponse.json(
        { error: insertError.message || 'Failed to save review.' },
        { status: 500 }
      );
    }

    // Increment collection submission count best-effort
    if (typeof collection_id === 'string') {
      const { data: col } = await supabase
        .from('review_collections')
        .select('submission_count')
        .eq('id', collection_id)
        .maybeSingle();
      if (col) {
        await supabase
          .from('review_collections')
          .update({ submission_count: (col.submission_count || 0) + 1 })
          .eq('id', collection_id);
      }
    }

    // Dispatch optional Web Push alert for low-rated reviews (in-app notification is created by DB trigger)
    const isLowRated = numRating <= 2 || computedSentiment === 'negative';
    if (isLowRated) {
      await sendWebPushToBusiness({
        supabase,
        businessId: business_id,
        title: `Negative Review Alert (${numRating}★)`,
        body: `${cleanName || 'A customer'} left feedback: "${comment.trim().slice(0, 120)}"`,
        url: `/reviews?open=${encodeURIComponent(reviewId)}`,
        tag: 'fb360-negative_review',
      }).catch(() => undefined);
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
      { error: error instanceof Error ? error.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
