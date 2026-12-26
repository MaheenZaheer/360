import { NextResponse, type NextRequest } from 'next/server';
import { analyzeReviews, isAIConfigured } from '@/lib/ai/provider';
import { createInitialDemoReviews } from '@/lib/demo-data';
import type { Review } from '@/lib/types';

export async function GET() {
  return NextResponse.json({
    configured: isAIConfigured(),
    provider: isAIConfigured() ? process.env.AI_PROVIDER || null : null,
  });
}

export async function POST(request: NextRequest) {
  try {
    if (!isAIConfigured()) {
      return NextResponse.json(
        {
          success: false,
          configured: false,
          error:
            'Live AI provider is not configured on the server (AI_PROVIDER / AI_API_KEY). Showing precomputed demonstration insights instead.',
        },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const demoReviews: Review[] = Array.isArray(body?.reviews) && body.reviews.length > 0
      ? body.reviews.slice(0, 50)
      : createInitialDemoReviews();

    const result = await analyzeReviews(demoReviews, 'Restaurant & Cafe');

    if (!result.success || !result.data) {
      return NextResponse.json(
        {
          success: false,
          configured: result.configured,
          error: result.error || 'Live AI analysis failed. Precomputed demonstration results remain available.',
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      configured: true,
      source: 'live_ai',
      provider: process.env.AI_PROVIDER || 'ai',
      data: result.data,
      review_count: demoReviews.length,
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to run live AI analysis on demo data.',
      },
      { status: 500 }
    );
  }
}
