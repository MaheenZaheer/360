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
import { CardSkeleton } from '@/components/ui/loading';
import {
  computeReviewSummaryStats,
  aggregateCategoryRatings,
  detectRepeatedComplaints,
  isNegativeReview,
  needsAttention,
} from '@/lib/analytics';
import { NICHE_LABELS, normalizeNiche } from '@/lib/niche-templates';
import { formatDate } from '@/lib/utils';
import {
  MessageSquare,
  Star,
  ThumbsUp,
  ThumbsDown,
  Minus,
  Sparkles,
  AlertCircle,
  ArrowRight,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  BarChart2,
  Upload,
  PlayCircle,
  QrCode,
  Lightbulb,
} from 'lucide-react';

export default function DashboardPage() {
  const { business } = useBusiness();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [latestAnalysis, setLatestAnalysis] = useState<AnalysisData | null>(null);
  const [analysisMeta, setAnalysisMeta] = useState<{
    reviewCount: number;
    createdAt: string;
    periodStart?: string | null;
    periodEnd?: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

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
    if (!business?.id || business.id === 'default') {
      setLoading(false);
      setRefreshing(false);
      return;
    }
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
        setAnalysisMeta({
          reviewCount: analysisData.review_count || 0,
          createdAt: analysisData.created_at,
          periodStart: analysisData.period_start,
          periodEnd: analysisData.period_end,
        });
      } else {
        setLatestAnalysis(null);
        setAnalysisMeta(null);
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

  const handleAnalyseMyReviews = async () => {
    if (!business?.id || business.id === 'default') return;
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: business.id }),
      });
      const json = await res.json();
      if (!res.ok || !json.data) {
        throw new Error(json.error || 'Could not analyze reviews right now. Please try again.');
      }
      setLatestAnalysis(json.data as AnalysisData);
      setAnalysisMeta({
        reviewCount: json.review_count || reviews.length,
        createdAt: json.analysis?.created_at || new Date().toISOString(),
        periodStart: json.analysis?.period_start || null,
        periodEnd: json.analysis?.period_end || null,
      });
    } catch (err) {
      setAnalyzeError(
        err instanceof Error ? err.message : 'AI analysis failed. Please try again.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const stats = useMemo(() => computeReviewSummaryStats(reviews), [reviews]);
  const categoryAggregates = useMemo(() => aggregateCategoryRatings(reviews), [reviews]);
  const repeatedIssues = useMemo(() => detectRepeatedComplaints(reviews), [reviews]);
  const urgentNegativeReviews = useMemo(
    () => reviews.filter((r) => needsAttention(r) || (isNegativeReview(r) && !r.owner_reply)).slice(0, 4),
    [reviews]
  );

  // Simple plain-English satisfaction summary for ordinary business owners
  const satisfactionOverview = useMemo(() => {
    if (stats.total === 0) return '';
    const topCategory = [...categoryAggregates].sort((a, b) => b.average - a.average)[0];
    const topComplaint = repeatedIssues[0];
    const parts: string[] = [];

    if (stats.positivePercent >= 70) {
      parts.push(`Customers are very happy overall (${stats.positivePercent}% positive reviews).`);
    } else if (stats.positivePercent >= 45) {
      parts.push(`Most customers had a good experience (${stats.positivePercent}% positive), with room to improve.`);
    } else {
      parts.push(`Customer satisfaction needs attention (${stats.negativePercent}% negative reviews).`);
    }

    if (topCategory && topCategory.average >= 4) {
      parts.push(`Your ${topCategory.category.toLowerCase()} receives strong feedback (${topCategory.average.toFixed(1)}/5).`);
    }
    if (topComplaint) {
      parts.push(`Several customers mentioned ${topComplaint.issue.toLowerCase()}.`);
    }
    return parts.join(' ');
  }, [stats, categoryAggregates, repeatedIssues]);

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
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {business.name}
            </h2>
            <Badge variant="info">{NICHE_LABELS[niche]}</Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            See how your customers feel, spot repeated complaints early, and get clear steps to improve.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={handleAnalyseMyReviews}
            loading={analyzing}
            disabled={stats.total === 0}
            className="gap-1.5 shadow-sm"
          >
            <Sparkles className="h-4 w-4" />
            Analyse My Reviews
          </Button>
          <Link href="/collect">
            <Button variant="outline" size="sm" className="gap-1.5">
              <QrCode className="h-4 w-4 text-slate-600" />
              QR &amp; Link
            </Button>
          </Link>
          <Link href="/import">
            <Button variant="outline" size="sm" className="gap-1.5">
              <Upload className="h-4 w-4 text-slate-600" />
              Import CSV
            </Button>
          </Link>
          <Button variant="ghost" size="sm" onClick={handleRefresh} loading={refreshing} className="gap-1.5">
            <RefreshCw className="h-4 w-4 text-slate-600" />
          </Button>
        </div>
      </div>

      {analyzeError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Could not complete AI review analysis</p>
            <p className="text-xs mt-0.5">{analyzeError}</p>
          </div>
        </div>
      )}

      {/* Guided Onboarding Checklist */}
      {(business.onboarding_completed === false || stats.total === 0) && (
        <Card className="border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-white">
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-indigo-950">
              Welcome to Feedback360 — Quick Start Guide
            </CardTitle>
            <CardDescription className="text-xs text-slate-600">
              Follow these 3 simple steps to start understanding your customers:
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <Link href="/onboarding" className="p-3.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 transition-colors space-y-1">
              <p className="font-bold text-indigo-700">1. Business Setup</p>
              <p className="text-slate-600">Add your business name, industry type, and contact details.</p>
            </Link>
            <Link href="/collect" className="p-3.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 transition-colors space-y-1">
              <p className="font-bold text-indigo-700">2. Collect or Import Reviews</p>
              <p className="text-slate-600">Print your QR code for customers, or upload an existing CSV file.</p>
            </Link>
            <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1">
              <p className="font-bold text-indigo-700">3. Analyse My Reviews</p>
              <p className="text-slate-600">Click &quot;Analyse My Reviews&quot; to get a plain-English summary and action tips.</p>
            </div>
          </CardContent>
        </Card>
      )}

      {stats.total === 0 ? (
        <Card className="p-8 text-center space-y-4">
          <div className="h-14 w-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <MessageSquare className="h-7 w-7" />
          </div>
          <div className="max-w-md mx-auto space-y-2">
            <h3 className="text-lg font-bold text-slate-900">Your dashboard is waiting for its first review</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              No reviews have been added for <strong>{business.name}</strong> yet. Share your QR code with customers, upload past reviews from a spreadsheet, or preview a sample restaurant in Demo Mode.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Link href="/collect">
              <Button className="gap-2">
                <QrCode className="h-4 w-4" />
                Get QR Code &amp; Link
              </Button>
            </Link>
            <Link href="/import">
              <Button variant="outline" className="gap-2">
                <Upload className="h-4 w-4" />
                Upload CSV Reviews
              </Button>
            </Link>
            <Link href="/demo">
              <Button variant="secondary" className="gap-2 bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200">
                <PlayCircle className="h-4 w-4" />
                Explore Demo Dashboard
              </Button>
            </Link>
          </div>
        </Card>
      ) : (
        <>
          {/* Plain-English Satisfaction Overview Banner */}
          <Card className="border-indigo-100 bg-white">
            <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  Customer Satisfaction Overview
                </p>
                <p className="text-sm sm:text-base font-medium text-slate-800 leading-relaxed">
                  {satisfactionOverview}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={handleAnalyseMyReviews}
                loading={analyzing}
                className="gap-1.5 shrink-0"
              >
                <Sparkles className="h-4 w-4 text-indigo-600" />
                {latestAnalysis ? 'Refresh AI Summary' : 'Analyse My Reviews'}
              </Button>
            </CardContent>
          </Card>

          {/* Primary KPI Row */}
          {modules.kpis && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KPICard
                  title="Total Customer Reviews"
                  value={stats.total}
                  subtitle="All verified & imported feedback"
                  icon={MessageSquare}
                />
                <KPICard
                  title="Average Rating"
                  value={`${stats.averageRating.toFixed(1)} ★`}
                  subtitle={`${reviews.filter((r) => r.rating === 5).length} five-star reviews`}
                  icon={Star}
                />
                <KPICard
                  title="Positive Reviews"
                  value={stats.positive}
                  subtitle={`${stats.positivePercent}% of customers happy`}
                  icon={ThumbsUp}
                  trend={{ value: stats.positivePercent, positive: stats.positivePercent >= 60 }}
                />
                <KPICard
                  title="Negative Reviews"
                  value={stats.negative}
                  subtitle={`${stats.negativePercent}% need follow-up`}
                  icon={ThumbsDown}
                  className={stats.negative > 0 ? 'border-red-200 bg-red-50/20' : ''}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <KPICard
                  title="Neutral Reviews"
                  value={stats.neutral}
                  subtitle={`${stats.neutralPercent}% mixed or average`}
                  icon={Minus}
                />
                <Link href="/reviews?status=unresolved" className="block">
                  <KPICard
                    title="Needs Attention"
                    value={stats.unresolved}
                    subtitle="Unresolved reviews — click to view"
                    icon={AlertTriangle}
                    className="hover:border-amber-300 cursor-pointer h-full"
                  />
                </Link>
                <Link href="/reviews?status=not_replied" className="block">
                  <KPICard
                    title="Waiting for Reply"
                    value={stats.replyPending}
                    subtitle={`${stats.replied} internal replies saved`}
                    icon={Clock}
                    className="hover:border-indigo-300 cursor-pointer h-full"
                  />
                </Link>
              </div>
            </div>
          )}

          {/* AI Insights & Owner Summary */}
          {modules.ai_insights && (
            <Card className="border-indigo-200 bg-gradient-to-br from-indigo-50/40 via-white to-white">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-indigo-600" />
                    <CardTitle className="text-base">AI Summary &amp; Practical Advice</CardTitle>
                  </div>
                  {analysisMeta && (
                    <CardDescription className="text-xs mt-1">
                      Based on <strong>{analysisMeta.reviewCount}</strong> analyzed review(s)
                      {analysisMeta.periodStart && analysisMeta.periodEnd
                        ? ` from ${formatDate(analysisMeta.periodStart)} to ${formatDate(analysisMeta.periodEnd)}`
                        : ''}{' '}
                      • Updated {formatDate(analysisMeta.createdAt)}
                    </CardDescription>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={handleAnalyseMyReviews} loading={analyzing} className="gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    Analyse My Reviews
                  </Button>
                  <Link href="/analysis">
                    <Button size="sm" variant="outline" className="gap-1 text-xs">
                      Full Report <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              </CardHeader>
              <CardContent>
                {analyzing ? (
                  <p className="text-sm text-indigo-700 py-4 animate-pulse">
                    Reading your customer reviews and preparing plain-language insights…
                  </p>
                ) : latestAnalysis ? (
                  <div className="space-y-4">
                    {latestAnalysis.summary && (
                      <p className="text-sm text-slate-800 bg-white p-3.5 rounded-xl border border-indigo-100 leading-relaxed">
                        {latestAnalysis.summary}
                      </p>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                      <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-100 space-y-1.5">
                        <p className="font-bold text-emerald-800 flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4" />
                          What Customers Like
                        </p>
                        {(latestAnalysis.strengths || []).slice(0, 3).map((s, idx) => (
                          <p key={idx} className="text-slate-700">• {s}</p>
                        ))}
                      </div>
                      <div className="p-3.5 rounded-xl bg-red-50/50 border border-red-100 space-y-1.5">
                        <p className="font-bold text-red-800 flex items-center gap-1.5">
                          <AlertCircle className="h-4 w-4" />
                          Common Complaints
                        </p>
                        {(latestAnalysis.key_concerns || []).slice(0, 3).map((c, idx) => (
                          <p key={idx} className="text-slate-700">• {c}</p>
                        ))}
                      </div>
                      <div className="p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-100 space-y-1.5">
                        <p className="font-bold text-indigo-800 flex items-center gap-1.5">
                          <Lightbulb className="h-4 w-4" />
                          Recommended Actions
                        </p>
                        {(latestAnalysis.recommendations || []).slice(0, 3).map((r, idx) => (
                          <p key={idx} className="text-slate-700">• {r}</p>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-slate-600">
                    <span>
                      Click <strong>Analyse My Reviews</strong> to summarize what customers love and what needs improvement.
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Negative Review Alerts & Repeated Complaints */}
          {modules.negative_alerts && (urgentNegativeReviews.length > 0 || repeatedIssues.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card className="lg:col-span-2 border-red-200 bg-red-50/20">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-5 w-5 text-red-600" />
                    <div>
                      <CardTitle className="text-base text-red-900">Negative Review Alerts</CardTitle>
                      <CardDescription className="text-xs text-red-700/80">
                        Unhappy customers waiting for your response
                      </CardDescription>
                    </div>
                  </div>
                  <Link
                    href="/reviews?sentiment=negative"
                    className="text-xs font-semibold text-red-700 hover:text-red-900 flex items-center gap-1"
                  >
                    View all <ArrowRight className="h-3.5 w-3.5" />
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
                            <span className="font-semibold text-sm text-slate-900">
                              {r.customer_name || 'Anonymous'}
                            </span>
                            <Badge variant="danger" className="text-[10px]">
                              {r.rating} ★ Negative
                            </Badge>
                          </div>
                          <span className="text-[11px] text-slate-400 capitalize">
                            {r.status || 'new'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 line-clamp-2">{r.comment}</p>
                      </Link>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Most Common Complaints</CardTitle>
                  <CardDescription className="text-xs">
                    Click any complaint to read matching reviews
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {repeatedIssues.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">
                      No repeated complaint patterns detected yet.
                    </p>
                  ) : (
                    repeatedIssues.slice(0, 5).map((item) => (
                      <Link
                        key={item.issue}
                        href={`/reviews?sentiment=negative&search=${encodeURIComponent(
                          item.issue.split(' ')[0]
                        )}`}
                        className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-slate-50 border border-slate-100 hover:border-indigo-300 transition-colors"
                      >
                        <div>
                          <p className="font-semibold text-slate-800">{item.issue}</p>
                          <p className="text-[11px] text-slate-500">
                            {item.unresolvedCount} unresolved • View reviews →
                          </p>
                        </div>
                        <Badge variant={item.count >= 2 ? 'danger' : 'warning'}>
                          {item.count}x
                        </Badge>
                      </Link>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Niche Category Performance */}
          {modules.niche_metrics && categoryAggregates.length > 0 && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div className="flex items-center gap-2">
                  <BarChart2 className="h-5 w-5 text-indigo-600" />
                  <div>
                    <CardTitle className="text-base">
                      {NICHE_LABELS[niche]} Area Scores
                    </CardTitle>
                    <CardDescription className="text-xs">
                      How customers rated each part of your business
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
                      <div key={cat.category} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800 truncate">{cat.category}</span>
                          <span className="text-sm font-bold text-slate-900">{cat.average.toFixed(1)}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-[11px] text-slate-500">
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

          {modules.rating_breakdown && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RatingChart data={ratingDistribution} />
              {modules.recent_reviews && (
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle>Recent Customer Feedback</CardTitle>
                      <p className="text-xs text-slate-500 mt-1">Click any review to reply or resolve</p>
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
                    <div className="divide-y divide-slate-100">
                      {reviews.slice(0, 4).map((review) => (
                        <Link
                          key={review.id}
                          href={`/reviews?open=${encodeURIComponent(review.id)}`}
                          className="block hover:bg-slate-50/70 -mx-3 px-3 rounded-lg transition-colors"
                        >
                          <ReviewItem review={review} compact />
                        </Link>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
