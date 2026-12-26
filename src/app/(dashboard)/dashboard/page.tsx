'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useBusiness } from '@/lib/hooks/use-business';
import { createClient } from '@/lib/supabase/client';
import type { Review, AnalysisData } from '@/lib/types';
import { KPICard } from '@/components/dashboard/kpi-card';
import { ReviewItem } from '@/components/dashboard/review-item';
import { SentimentChart } from '@/components/charts/sentiment-chart';
import { TrendChart } from '@/components/charts/trend-chart';
import { RatingChart } from '@/components/charts/rating-chart';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { CardSkeleton } from '@/components/ui/loading';
import {
  computeReviewSummaryStats,
  aggregateCategoryRatings,
  detectRepeatedComplaints,
  isNegativeReview,
  needsAttention,
} from '@/lib/analytics';
import { NICHE_LABELS, normalizeNiche } from '@/lib/niche-templates';
import {
  MessageSquare,
  Star,
  ThumbsUp,
  ThumbsDown,
  Minus,
  PlusCircle,
  Sparkles,
  AlertCircle,
  ArrowRight,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Settings,
  BarChart2,
  Upload,
  PlayCircle,
} from 'lucide-react';

export default function DashboardPage() {
  const { business } = useBusiness();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [latestAnalysis, setLatestAnalysis] = useState<AnalysisData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const niche = normalizeNiche(business?.niche || business?.industry);
  const modules = business?.dashboard_modules || {
    kpis: true,
    negative_alerts: true,
    niche_metrics: true,
    trends: true,
    sentiment: true,
    rating_breakdown: true,
    ai_insights: true,
    recent_reviews: true,
  };

  const fetchData = useCallback(async () => {
    if (!business?.id) return;
    try {
      const supabase = createClient();

      const { data: reviewsData, error: reviewsError } = await supabase
        .from('reviews')
        .select('*')
        .eq('business_id', business.id)
        .order('created_at', { ascending: false });

      if (reviewsError) {
        console.error('Error fetching reviews:', reviewsError);
      } else {
        setReviews((reviewsData as Review[]) || []);
      }

      const { data: analysisData } = await supabase
        .from('analysis_results')
        .select('*')
        .eq('business_id', business.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (analysisData?.result) {
        setLatestAnalysis(analysisData.result as AnalysisData);
      }
    } catch (err) {
      console.error('Dashboard load error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [business?.id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const stats = useMemo(() => computeReviewSummaryStats(reviews), [reviews]);
  const categoryAggregates = useMemo(() => aggregateCategoryRatings(reviews), [reviews]);
  const repeatedIssues = useMemo(() => detectRepeatedComplaints(reviews), [reviews]);
  const urgentNegativeReviews = useMemo(
    () => reviews.filter((r) => needsAttention(r) || (isNegativeReview(r) && !r.owner_reply)).slice(0, 4),
    [reviews]
  );

  const sentimentDistribution = [
    { name: 'Positive', value: stats.positive, color: '#10b981' },
    { name: 'Neutral', value: stats.neutral, color: '#f59e0b' },
    { name: 'Negative', value: stats.negative, color: '#ef4444' },
  ];

  const ratingDistribution = [5, 4, 3, 2, 1].map((star) => ({
    rating: `${star} ★`,
    count: reviews.filter((r) => r.rating === star).length,
  }));

  const days = 14;
  const trendMap: Record<string, { count: number; sumRating: number }> = {};
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    trendMap[key] = { count: 0, sumRating: 0 };
  }
  reviews.forEach((r) => {
    const rd = new Date(r.created_at);
    const diff = Math.floor((today.getTime() - rd.getTime()) / (1000 * 3600 * 24));
    if (diff < days && diff >= 0) {
      const key = rd.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      if (trendMap[key]) {
        trendMap[key].count += 1;
        trendMap[key].sumRating += r.rating;
      }
    }
  });
  const reviewTrends = Object.keys(trendMap).map((date) => ({
    date,
    count: trendMap[date].count,
    avgRating: trendMap[date].count > 0 ? trendMap[date].sumRating / trendMap[date].count : 0,
  }));

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-2xl font-bold tracking-tight text-gray-900">
              {business.name} Overview
            </h2>
            <Badge variant="info">{NICHE_LABELS[niche]}</Badge>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Live feedback analytics, negative review alerts, and {NICHE_LABELS[niche].toLowerCase()} category scores.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/import">
            <Button variant="outline" size="sm" className="gap-1.5">
              <Upload className="h-4 w-4 text-gray-600" />
              Import CSV
            </Button>
          </Link>
          <Link href="/settings">
            <Button variant="outline" size="sm" className="gap-1.5">
              <Settings className="h-4 w-4 text-gray-600" />
              Configure
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={handleRefresh} loading={refreshing} className="gap-1.5">
            <RefreshCw className="h-4 w-4 text-gray-600" />
            Refresh
          </Button>
          <Link href="/collect">
            <Button size="sm" className="gap-1.5">
              <PlusCircle className="h-4 w-4" />
              Collect Reviews
            </Button>
          </Link>
        </div>
      </div>

      {/* Onboarding reminder (only if not yet completed) */}
      {business.onboarding_completed === false && (
        <Link href="/onboarding">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 hover:bg-indigo-50 transition-colors">
            <div>
              <p className="text-sm font-semibold text-indigo-900">
                Complete your business profile &amp; niche setup
              </p>
              <p className="text-xs text-indigo-700">
                Set your industry, business contact details, and dashboard modules to personalize your templates and analytics.
              </p>
            </div>
            <ArrowRight className="h-4 w-4 text-indigo-600 shrink-0" />
          </div>
        </Link>
      )}

      {stats.total === 0 ? (
        <Card className="p-8">
          <EmptyState
            icon={MessageSquare}
            title="No reviews received yet"
            description="Share your public review link or QR code, import existing reviews from CSV, or explore the isolated Demo Dashboard."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2.5 mt-2">
                <Link href="/collect">
                  <Button className="gap-2">
                    Get Your Review Link
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link href="/import">
                  <Button variant="outline" className="gap-2">
                    <Upload className="h-4 w-4" />
                    Import CSV
                  </Button>
                </Link>
                <Link href="/demo">
                  <Button variant="secondary" className="gap-2 bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200">
                    <PlayCircle className="h-4 w-4" />
                    Explore Demo Dashboard
                  </Button>
                </Link>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          {/* Primary KPI Row */}
          {modules.kpis && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KPICard
                  title="Total Reviews"
                  value={stats.total}
                  subtitle={`Avg rating: ${stats.averageRating.toFixed(1)} / 5.0`}
                  icon={MessageSquare}
                />
                <KPICard
                  title="Positive Reviews"
                  value={stats.positive}
                  subtitle={`${stats.positivePercent}% of all feedback`}
                  icon={ThumbsUp}
                  trend={{ value: stats.positivePercent, positive: stats.positivePercent >= 60 }}
                />
                <KPICard
                  title="Neutral Reviews"
                  value={stats.neutral}
                  subtitle={`${stats.neutralPercent}% of all feedback`}
                  icon={Minus}
                />
                <KPICard
                  title="Negative Reviews"
                  value={stats.negative}
                  subtitle={`${stats.negativePercent}% require follow-up`}
                  icon={ThumbsDown}
                  className={stats.negative > 0 ? 'border-red-200 bg-red-50/20' : ''}
                />
              </div>

              {/* Operational KPI Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KPICard
                  title="Average Rating"
                  value={stats.averageRating.toFixed(1)}
                  subtitle={`${reviews.filter((r) => r.rating === 5).length} five-star reviews`}
                  icon={Star}
                />
                <Link href="/reviews?status=unresolved" className="block">
                  <KPICard
                    title="Unresolved Reviews"
                    value={stats.unresolved}
                    subtitle="Click to review & resolve"
                    icon={AlertTriangle}
                    className="hover:border-amber-300 cursor-pointer h-full"
                  />
                </Link>
                <Link href="/reviews?status=not_replied" className="block">
                  <KPICard
                    title="Replies Pending"
                    value={stats.replyPending}
                    subtitle="Customers awaiting response"
                    icon={Clock}
                    className="hover:border-indigo-300 cursor-pointer h-full"
                  />
                </Link>
                <Link href="/reviews?status=replied" className="block">
                  <KPICard
                    title="Replies Saved"
                    value={stats.replied}
                    subtitle={stats.replied > 0 ? 'Internal responses recorded' : 'No replies saved yet'}
                    icon={CheckCircle2}
                    className="hover:border-emerald-300 cursor-pointer h-full"
                  />
                </Link>
              </div>
            </div>
          )}

          {/* Negative Review Highlight & Repeated Complaints Panel */}
          {modules.negative_alerts && (urgentNegativeReviews.length > 0 || repeatedIssues.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card className="lg:col-span-2 border-red-200 bg-red-50/20">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-5 w-5 text-red-600" />
                    <div>
                      <CardTitle className="text-base text-red-900">Negative Review Alerts</CardTitle>
                      <CardDescription className="text-xs text-red-700/80">
                        Unresolved or unreplied negative feedback requiring attention
                      </CardDescription>
                    </div>
                  </div>
                  <Link
                    href="/reviews?sentiment=negative"
                    className="text-xs font-semibold text-red-700 hover:text-red-900 flex items-center gap-1"
                  >
                    View all
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </CardHeader>
                <CardContent className="space-y-3">
                  {urgentNegativeReviews.length === 0 ? (
                    <p className="text-sm text-emerald-700">No urgent unresolved negative reviews.</p>
                  ) : (
                    urgentNegativeReviews.map((r) => (
                      <Link
                        key={r.id}
                        href={`/reviews?open=${encodeURIComponent(r.id)}`}
                        className="block p-3.5 rounded-xl bg-white border border-red-200/80 hover:border-red-400 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-gray-900">
                              {r.customer_name || 'Anonymous'}
                            </span>
                            <Badge variant="danger" className="text-[10px]">
                              {r.rating} ★ Negative
                            </Badge>
                            {!r.owner_reply && (
                              <Badge variant="warning" className="text-[10px]">
                                No Reply
                              </Badge>
                            )}
                          </div>
                          <span className="text-[11px] text-gray-400 capitalize">
                            {r.status || 'new'}
                          </span>
                        </div>
                        <p className="text-xs text-gray-700 line-clamp-2">{r.comment}</p>
                      </Link>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Repeated Complaints</CardTitle>
                  <CardDescription className="text-xs">
                    Recurring issue categories from lower-rated reviews
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {repeatedIssues.length === 0 ? (
                    <p className="text-xs text-gray-400 py-4 text-center">
                      No repeated complaint patterns detected yet.
                    </p>
                  ) : (
                    repeatedIssues.slice(0, 5).map((item) => (
                      <div key={item.issue} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-gray-50 border border-gray-100">
                        <div>
                          <p className="font-semibold text-gray-800">{item.issue}</p>
                          <p className="text-[11px] text-gray-500">
                            {item.unresolvedCount} unresolved
                          </p>
                        </div>
                        <Badge variant={item.count >= 2 ? 'danger' : 'warning'}>
                          {item.count}x
                        </Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Niche-Specific Category Metrics */}
          {modules.niche_metrics && categoryAggregates.length > 0 && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div className="flex items-center gap-2">
                  <BarChart2 className="h-5 w-5 text-indigo-600" />
                  <div>
                    <CardTitle className="text-base">
                      {NICHE_LABELS[niche]} Performance Categories
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Category scores aggregated directly from submitted template reviews
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {categoryAggregates.map((cat) => {
                    const pct = Math.round((cat.average / 5) * 100);
                    const barColor =
                      cat.average >= 4 ? 'bg-emerald-500' : cat.average >= 3 ? 'bg-amber-500' : 'bg-red-500';
                    return (
                      <div key={cat.category} className="p-3.5 rounded-xl border border-gray-200 bg-gray-50/40 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-gray-800 truncate">{cat.category}</span>
                          <span className="text-sm font-bold text-gray-900">{cat.average.toFixed(1)}</span>
                        </div>
                        <div className="h-2 rounded-full bg-gray-200 overflow-hidden">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-[11px] text-gray-500">
                          {cat.count} rating{cat.count !== 1 ? 's' : ''}
                          {cat.lowCount > 0 ? ` • ${cat.lowCount} low (≤2★)` : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Charts Row */}
          {(modules.trends || modules.sentiment) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {modules.trends && (
                <div className={modules.sentiment ? 'lg:col-span-2' : 'lg:col-span-3'}>
                  <TrendChart data={reviewTrends} />
                </div>
              )}
              {modules.sentiment && (
                <div>
                  <SentimentChart data={sentimentDistribution} totalReviews={stats.total} />
                </div>
              )}
            </div>
          )}

          {/* Rating Breakdown & AI Highlights */}
          {(modules.rating_breakdown || modules.ai_insights) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {modules.rating_breakdown && (
                <div>
                  <RatingChart data={ratingDistribution} />
                </div>
              )}

              {modules.ai_insights && (
                <div className={modules.rating_breakdown ? 'lg:col-span-2' : 'lg:col-span-3'}>
                  <Card className="h-full flex flex-col">
                    <CardHeader className="flex flex-row items-center justify-between pb-3">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-5 w-5 text-indigo-600" />
                        <CardTitle>AI Key Insights &amp; Recommendations</CardTitle>
                      </div>
                      <Link
                        href="/analysis"
                        className="text-xs font-medium text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                      >
                        Deep Dive
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </CardHeader>
                    <CardContent className="flex-1">
                      {latestAnalysis ? (
                        <div className="space-y-4">
                          {latestAnalysis.summary && (
                            <p className="text-sm text-gray-700 bg-indigo-50/60 p-3 rounded-lg border border-indigo-100/80 leading-relaxed">
                              {latestAnalysis.summary}
                            </p>
                          )}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {latestAnalysis.key_concerns && latestAnalysis.key_concerns.length > 0 && (
                              <div className="space-y-2">
                                <h4 className="text-xs font-semibold uppercase tracking-wider text-red-600 flex items-center gap-1.5">
                                  <AlertCircle className="h-3.5 w-3.5" />
                                  Key Concerns
                                </h4>
                                <ul className="text-xs text-gray-600 space-y-1.5 pl-1">
                                  {latestAnalysis.key_concerns.slice(0, 3).map((item, idx) => (
                                    <li key={idx} className="flex items-start gap-1.5">
                                      <span className="text-red-500 font-bold">•</span>
                                      <span>{item}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {latestAnalysis.recommendations && latestAnalysis.recommendations.length > 0 && (
                              <div className="space-y-2">
                                <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
                                  <ThumbsUp className="h-3.5 w-3.5" />
                                  Action Items
                                </h4>
                                <ul className="text-xs text-gray-600 space-y-1.5 pl-1">
                                  {latestAnalysis.recommendations.slice(0, 3).map((item, idx) => (
                                    <li key={idx} className="flex items-start gap-1.5">
                                      <span className="text-emerald-500 font-bold">•</span>
                                      <span>{item}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="py-8 text-center space-y-3">
                          <div className="h-10 w-10 mx-auto rounded-full bg-indigo-50 flex items-center justify-center text-indigo-600">
                            <Sparkles className="h-5 w-5" />
                          </div>
                          <p className="text-sm text-gray-600 max-w-sm mx-auto">
                            Run AI analysis to uncover category issues, strengths, and actionable recommendations.
                          </p>
                          <Link href="/analysis">
                            <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                              Run AI Analysis
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}
            </div>
          )}

          {/* Recent Reviews */}
          {modules.recent_reviews && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent Reviews</CardTitle>
                  <p className="text-xs text-gray-500 mt-1">
                    Latest customer submissions and resolution statuses
                  </p>
                </div>
                <Link
                  href="/reviews"
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                >
                  View all ({stats.total})
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>
              <CardContent>
                <div className="divide-y divide-gray-100">
                  {reviews.slice(0, 5).map((review) => (
                    <Link
                      key={review.id}
                      href={`/reviews?open=${encodeURIComponent(review.id)}`}
                      className="block hover:bg-gray-50/70 -mx-3 px-3 rounded-lg transition-colors"
                    >
                      <ReviewItem review={review} compact />
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
