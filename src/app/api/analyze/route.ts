import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { analyzeReviews, isAIConfigured } from '@/lib/ai/provider';
import { createBusinessNotification } from '@/lib/notifications';
import type { Review } from '@/lib/types';

export async function GET() {
  const configured = isAIConfigured();
  const provider = process.env.AI_PROVIDER || null;

  return NextResponse.json({
    configured,
    provider: configured ? provider : null,
  });
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    // 1. Verify user authentication
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized. Please log in.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { business_id, review_ids, start_date, end_date, sentiment } = body;

    if (!business_id) {
      return NextResponse.json(
        { error: 'Missing business_id parameter.' },
        { status: 400 }
      );
    }

    // 2. Verify business ownership (include niche/industry for smarter categorization)
    const { data: business, error: bizError } = await supabase
      .from('businesses')
      .select('id, name, industry')
      .eq('id', business_id)
      .eq('owner_id', user.id)
      .maybeSingle();

    if (bizError || !business) {
      return NextResponse.json(
        { error: 'Business not found or access denied.' },
        { status: 404 }
      );
    }

    // 3. Check AI configuration
    if (!isAIConfigured()) {
      return NextResponse.json(
        {
          configured: false,
          error:
            'AI analysis is not configured on this server. Set AI_PROVIDER (e.g. openai, anthropic, or google) and AI_API_KEY in your environment variables.',
        },
        { status: 503 }
      );
    }

    // 4. Fetch recent reviews for analysis (or specific imported review_ids, up to 50)
    let revQuery = supabase
      .from('reviews')
      .select('*')
      .eq('business_id', business_id);

    if (Array.isArray(review_ids) && review_ids.length > 0) {
      const cleanIds = review_ids
        .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
        .slice(0, 50);
      if (cleanIds.length > 0) {
        revQuery = revQuery.in('id', cleanIds);
      }
    }

    if (typeof start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(start_date)) {
      revQuery = revQuery.gte('created_at', `${start_date}T00:00:00.000Z`);
    }
    if (typeof end_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(end_date)) {
      revQuery = revQuery.lte('created_at', `${end_date}T23:59:59.999Z`);
    }
    if (sentiment === 'positive' || sentiment === 'neutral' || sentiment === 'negative') {
      revQuery = revQuery.eq('sentiment', sentiment);
    }

    const { data: reviews, error: revError } = await revQuery
      .order('created_at', { ascending: false })
      .limit(50);

    if (revError) {
      return NextResponse.json(
        { error: 'Failed to fetch reviews for analysis.' },
        { status: 500 }
      );
    }

    if (!reviews || reviews.length === 0) {
      return NextResponse.json(
        {
          error:
            'No reviews found for this business. Collect some reviews first before running AI analysis.',
        },
        { status: 400 }
      );
    }

    // 5. Run AI analysis with business niche context
    const analysisResponse = await analyzeReviews(
      reviews as Review[],
      business.industry || undefined
    );

    if (!analysisResponse.success || !analysisResponse.data) {
      return NextResponse.json(
        {
          error: analysisResponse.error || 'AI analysis failed to process reviews.',
          configured: analysisResponse.configured,
        },
        { status: 502 }
      );
    }

    const dates = reviews.map((r) => new Date(r.created_at).getTime()).filter((t) => !Number.isNaN(t));
    const periodStart = dates.length > 0 ? new Date(Math.min(...dates)).toISOString() : null;
    const periodEnd = dates.length > 0 ? new Date(Math.max(...dates)).toISOString() : null;

    // 6. Save analysis to Supabase
    const { data: savedAnalysis, error: saveError } = await supabase
      .from('analysis_results')
      .insert({
        business_id,
        analysis_type: 'full',
        result: analysisResponse.data,
        review_count: reviews.length,
        period_start: periodStart,
        period_end: periodEnd,
      })
      .select()
      .single();

    if (saveError) {
      console.error('Error saving analysis to database:', saveError);
      // Still return the generated analysis to the user
      return NextResponse.json({
        success: true,
        data: analysisResponse.data,
        review_count: reviews.length,
        saved: false,
      });
    }

    // Notify business owner if AI detected urgent or repeated complaints
    const repeated = analysisResponse.data.repeated_problems || [];
    const concerns = analysisResponse.data.key_concerns || [];
    if (
      repeated.length > 0 ||
      analysisResponse.data.urgency_level === 'high' ||
      analysisResponse.data.urgency_level === 'critical'
    ) {
      await createBusinessNotification({
        supabase,
        businessId: business_id,
        type: 'ai_complaint',
        title: `AI Detected Key Complaints (${analysisResponse.data.urgency_level || 'medium'})`,
        message: repeated[0] || concerns[0] || 'AI analysis flagged recurring customer complaints.',
        link: '/analysis',
        sendPush: analysisResponse.data.urgency_level === 'critical' || analysisResponse.data.urgency_level === 'high',
      });
    }

    return NextResponse.json({
      success: true,
      analysis: savedAnalysis,
      data: savedAnalysis.result,
      review_count: reviews.length,
      saved: true,
    });
  } catch (err) {
    console.error('Analysis API route error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error.' },
      { status: 500 }
    );
  }
}
