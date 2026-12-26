'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useBusiness } from '@/lib/hooks/use-business';
import { createClient } from '@/lib/supabase/client';
import type { AnalysisResult, AnalysisData } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { CardSkeleton } from '@/components/ui/loading';
import { formatDate, formatDateTime } from '@/lib/utils';
import {
  Brain,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ThumbsUp,
  ThumbsDown,
  AlertCircle,
  Lightbulb,
  ArrowRight,
  Clock,
  History,
  TrendingUp,
} from 'lucide-react';

export default function AnalysisPage() {
  const { business } = useBusiness();
  const [isConfigured, setIsConfigured] = useState<boolean | null>(null);
  const [providerName, setProviderName] = useState<string | null>(null);

  const [currentAnalysis, setCurrentAnalysis] = useState<AnalysisData | null>(null);
  const [analysisMeta, setAnalysisMeta] = useState<{
    createdAt: string;
    reviewCount: number;
    periodStart?: string | null;
    periodEnd?: string | null;
  } | null>(null);
  const [pastAnalyses, setPastAnalyses] = useState<AnalysisResult[]>([]);

  // Filters for running a targeted analysis
  const [datePreset, setDatePreset] = useState<'all' | '7' | '30' | '90'>('all');
  const [sentimentFilter, setSentimentFilter] = useState<'all' | 'positive' | 'neutral' | 'negative'>('all');

  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [totalReviewsCount, setTotalReviewsCount] = useState<number>(0);

  useEffect(() => {
    async function init() {
      if (!business?.id || business.id === 'default') {
        setLoading(false);
        return;
      }
      try {
        const configRes = await fetch('/api/analyze');
        const configData = await configRes.json();
        setIsConfigured(configData.configured);
        setProviderName(configData.provider);

        const supabase = createClient();
        const { count } = await supabase
          .from('reviews')
          .select('*', { count: 'exact', head: true })
          .eq('business_id', business.id);

        setTotalReviewsCount(count || 0);

        const { data: analyses, error: anError } = await supabase
          .from('analysis_results')
          .select('*')
          .eq('business_id', business.id)
          .order('created_at', { ascending: false });

        if (!anError && analyses && analyses.length > 0) {
          setPastAnalyses(analyses as AnalysisResult[]);
          setCurrentAnalysis(analyses[0].result as AnalysisData);
          setAnalysisMeta({
            createdAt: analyses[0].created_at,
            reviewCount: analyses[0].review_count,
            periodStart: analyses[0].period_start,
            periodEnd: analyses[0].period_end,
          });
        } else {
          setPastAnalyses([]);
          setCurrentAnalysis(null);
          setAnalysisMeta(null);
        }
      } catch (err) {
        console.error('Initialization error:', err);
      } finally {
        setLoading(false);
      }
    }

    init();
  }, [business?.id]);

  const handleRunAnalysis = async () => {
    if (!business?.id || business.id === 'default') return;
    setAnalyzing(true);
    setError(null);

    let startDate: string | undefined;
    let endDate: string | undefined;
    if (datePreset !== 'all') {
      const end = new Date();
      const start = new Date();
      start.setDate(end.getDate() - Number(datePreset));
      startDate = start.toISOString().slice(0, 10);
      endDate = end.toISOString().slice(0, 10);
    }

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: business.id,
          start_date: startDate,
          end_date: endDate,
          sentiment: sentimentFilter,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to complete AI analysis.');
      }

      if (data.analysis) {
        setCurrentAnalysis(data.analysis.result);
        setAnalysisMeta({
          createdAt: data.analysis.created_at,
          reviewCount: data.analysis.review_count,
          periodStart: data.analysis.period_start,
          periodEnd: data.analysis.period_end,
        });
        setPastAnalyses((prev) => [data.analysis, ...prev]);
      } else if (data.data) {
        setCurrentAnalysis(data.data);
        setAnalysisMeta({
          createdAt: new Date().toISOString(),
          reviewCount: data.review_count,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed. Please try again.');
    } finally {
      setAnalyzing(false);
    }
  };

  const negativeTopics = (currentAnalysis?.topics || []).filter((t) => t.sentiment === 'negative');
  const improvementTopics = (currentAnalysis?.topics || []).filter(
    (t) => t.sentiment === 'negative' || t.sentiment === 'neutral'
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 bg-gray-200 rounded animate-pulse" />
        <CardSkeleton />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Brain className="h-6 w-6 text-indigo-600" />
            AI Review Insights
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Understand what customers love, what frustrates them, and practical steps to improve <strong>{business.name}</strong>.
          </p>
        </div>

        {isConfigured && (
          <Button
            onClick={handleRunAnalysis}
            loading={analyzing}
            disabled={totalReviewsCount === 0}
            className="flex items-center gap-2 shrink-0 shadow-sm"
          >
            <Sparkles className="h-4 w-4" />
            {currentAnalysis ? 'Analyse My Reviews Again' : 'Analyse My Reviews'}
          </Button>
        )}
      </div>

      {/* Filters Bar */}
      {totalReviewsCount > 0 && isConfigured && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Date Range:</span>
              {[
                { key: 'all', label: 'All Time' },
                { key: '7', label: 'Last 7 Days' },
                { key: '30', label: 'Last 30 Days' },
                { key: '90', label: 'Last 90 Days' },
              ].map((p) => (
                <button
                  key={p.key}
                  onClick={() => setDatePreset(p.key as typeof datePreset)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    datePreset === p.key
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Sentiment:</span>
              <select
                aria-label="Filter analysis by sentiment"
                value={sentimentFilter}
                onChange={(e) => setSentimentFilter(e.target.value as typeof sentimentFilter)}
                className="text-xs px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">All Reviews</option>
                <option value="positive">Positive Only</option>
                <option value="neutral">Neutral Only</option>
                <option value="negative">Negative Only</option>
              </select>
            </div>
          </div>
        </Card>
      )}

      {/* Missing AI Configuration Notice */}
      {isConfigured === false && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardContent className="p-6 flex items-start gap-4">
            <div className="h-10 w-10 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-2 flex-1 text-sm">
              <h3 className="font-semibold text-slate-900">AI Service Not Configured</h3>
              <p className="text-slate-700">
                Feedback360 never generates fake AI results. Set <code className="font-mono">AI_PROVIDER</code>, <code className="font-mono">AI_API_KEY</code>, and <code className="font-mono">AI_MODEL</code> in your server environment variables to enable live review analysis.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {error && (
        <div className="flex items-center gap-2 p-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {totalReviewsCount === 0 ? (
        <Card className="p-8">
          <EmptyState
            icon={Brain}
            title="No reviews available for analysis"
            description="Collect customer reviews with your QR link or upload a CSV file first. Once reviews exist, AI will summarize what customers like and what to improve."
            action={
              <Link href="/collect">
                <Button className="mt-2 flex items-center gap-2">
                  Collect Reviews <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            }
          />
        </Card>
      ) : isConfigured && !currentAnalysis && !analyzing ? (
        <Card className="p-12 text-center">
          <div className="max-w-md mx-auto space-y-4">
            <div className="h-14 w-14 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 mx-auto">
              <Sparkles className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Ready to Analyse {totalReviewsCount} Customer Reviews
            </h3>
            <p className="text-sm text-slate-500 leading-relaxed">
              Using {providerName || 'your configured AI provider'}, Feedback360 will summarize what customers love, spot common complaints, and suggest practical improvements.
            </p>
            <Button onClick={handleRunAnalysis} className="flex items-center gap-2 mx-auto">
              <Sparkles className="h-4 w-4" />
              Analyse My Reviews
            </Button>
          </div>
        </Card>
      ) : analyzing ? (
        <Card className="p-12 text-center">
          <div className="max-w-md mx-auto space-y-4">
            <div className="h-14 w-14 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 mx-auto animate-pulse">
              <Brain className="h-7 w-7 animate-bounce" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">Analysing Your Reviews…</h3>
            <p className="text-sm text-slate-500">
              Reading customer comments and organizing strengths, complaints, and practical recommendations.
            </p>
          </div>
        </Card>
      ) : currentAnalysis ? (
        <div className="space-y-6">
          {/* Meta Banner */}
          {analysisMeta && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-600 bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Clock className="h-4 w-4 text-indigo-600" />
                <span>Generated {formatDateTime(analysisMeta.createdAt)}</span>
                <span>•</span>
                <span>
                  <strong>{analysisMeta.reviewCount}</strong> real review(s) analyzed
                  {analysisMeta.periodStart && analysisMeta.periodEnd
                    ? ` (${formatDate(analysisMeta.periodStart)} – ${formatDate(analysisMeta.periodEnd)})`
                    : ''}
                </span>
              </div>
              <Link href="/reviews" className="font-semibold text-indigo-600 hover:text-indigo-800">
                Browse all reviews →
              </Link>
            </div>
          )}

          {/* 1. Overall Summary */}
          {currentAnalysis.summary && (
            <Card className="border-indigo-100 bg-gradient-to-br from-indigo-50/40 via-white to-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-indigo-600" />
                  1. Overall Summary
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-slate-800 leading-relaxed text-sm font-medium">
                  {currentAnalysis.summary}
                </p>
              </CardContent>
            </Card>
          )}

          {/* 2. What Customers Like & 3. What Customers Dislike */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border-emerald-100">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2 text-emerald-900">
                  <ThumbsUp className="h-5 w-5 text-emerald-600" />
                  2. What Customers Like
                </CardTitle>
                <CardDescription>Highlights praised in positive customer reviews</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {currentAnalysis.strengths && currentAnalysis.strengths.length > 0 ? (
                  currentAnalysis.strengths.map((s, idx) => (
                    <div key={idx} className="flex items-start justify-between gap-2 text-xs text-slate-700 p-2.5 rounded-lg bg-emerald-50/40 border border-emerald-100">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{s}</span>
                      </div>
                      <Link href="/reviews?sentiment=positive" className="text-emerald-700 font-semibold shrink-0 hover:underline">
                        Reviews →
                      </Link>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-400">No positive highlights identified in this selection.</p>
                )}
              </CardContent>
            </Card>

            <Card className="border-red-100">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2 text-red-900">
                  <ThumbsDown className="h-5 w-5 text-red-600" />
                  3. What Customers Dislike
                </CardTitle>
                <CardDescription>Specific pain points mentioned by customers</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {currentAnalysis.key_concerns && currentAnalysis.key_concerns.length > 0 ? (
                  currentAnalysis.key_concerns.map((concern, idx) => (
                    <div key={idx} className="flex items-start justify-between gap-2 text-xs text-slate-700 p-2.5 rounded-lg bg-red-50/40 border border-red-100">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{concern}</span>
                      </div>
                      <Link href="/reviews?sentiment=negative" className="text-red-700 font-semibold shrink-0 hover:underline">
                        Reviews →
                      </Link>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-400">No major dislikes flagged in this selection.</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* 4. Common Complaints & 5. Improvement Opportunities */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2 text-red-950">
                  <AlertTriangle className="h-5 w-5 text-amber-600" />
                  4. Common Complaints
                </CardTitle>
                <CardDescription>Repeated issues — click to inspect matching reviews</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(currentAnalysis.repeated_problems && currentAnalysis.repeated_problems.length > 0) ||
                negativeTopics.length > 0 ? (
                  <>
                    {(currentAnalysis.repeated_problems || []).map((prob, idx) => {
                      const keyword = prob.split(/\s+/).find((w) => w.length > 3) || '';
                      return (
                        <Link
                          key={idx}
                          href={`/reviews?sentiment=negative${keyword ? `&search=${encodeURIComponent(keyword)}` : ''}`}
                          className="flex items-center justify-between gap-2 text-xs p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-red-300 transition-colors"
                        >
                          <span className="font-medium text-slate-800">{prob}</span>
                          <span className="text-red-600 font-semibold shrink-0">View reviews →</span>
                        </Link>
                      );
                    })}
                    {negativeTopics.map((t, idx) => (
                      <Link
                        key={`nt-${idx}`}
                        href={`/reviews?sentiment=negative&search=${encodeURIComponent(t.topic)}`}
                        className="flex items-center justify-between gap-2 text-xs p-3 rounded-xl bg-red-50/40 border border-red-100 hover:border-red-300 transition-colors"
                      >
                        <span className="font-semibold text-slate-800">{t.topic}</span>
                        <Badge variant="danger">{t.count} mentions</Badge>
                      </Link>
                    ))}
                  </>
                ) : (
                  <p className="text-sm text-slate-400">No repeated complaints found.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-indigo-600" />
                  5. Improvement Opportunities
                </CardTitle>
                <CardDescription>Topics with mixed or negative customer feedback</CardDescription>
              </CardHeader>
              <CardContent>
                {improvementTopics.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {improvementTopics.map((t, idx) => (
                      <Link
                        key={idx}
                        href={`/reviews?search=${encodeURIComponent(t.topic)}`}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:border-indigo-300 text-xs transition-colors"
                      >
                        <span className="font-semibold text-slate-800">{t.topic}</span>
                        <Badge variant={t.sentiment === 'negative' ? 'danger' : 'warning'} className="text-[10px]">
                          {t.count}x
                        </Badge>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">
                    All detected topics are currently positive. Keep monitoring new reviews!
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* 6. Recommended Actions */}
          <Card className="border-indigo-100">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2 text-indigo-950">
                <Lightbulb className="h-5 w-5 text-indigo-600" />
                6. Recommended Actions for Your Business
              </CardTitle>
              <CardDescription>Practical next steps based directly on your customer reviews</CardDescription>
            </CardHeader>
            <CardContent>
              {currentAnalysis.recommendations && currentAnalysis.recommendations.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {currentAnalysis.recommendations.map((rec, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-3.5 rounded-xl bg-indigo-50/40 border border-indigo-100 text-xs text-slate-800">
                      <div className="h-5 w-5 rounded-full bg-indigo-600 text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </div>
                      <span className="leading-relaxed">{rec}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No recommendations available.</p>
              )}
            </CardContent>
          </Card>

          {/* Past Analyses History */}
          {pastAnalyses.length > 1 && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <History className="h-5 w-5 text-slate-500" />
                  <CardTitle className="text-base">Previous Analyses</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-slate-100">
                {pastAnalyses.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-800">{formatDateTime(item.created_at)}</p>
                      <p className="text-slate-500">{item.review_count} reviews analyzed</p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setCurrentAnalysis(item.result as AnalysisData);
                        setAnalysisMeta({
                          createdAt: item.created_at,
                          reviewCount: item.review_count,
                          periodStart: item.period_start,
                          periodEnd: item.period_end,
                        });
                      }}
                    >
                      View
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      ) : null}
    </div>
  );
}
