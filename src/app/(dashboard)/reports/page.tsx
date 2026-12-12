'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useBusiness } from '@/lib/hooks/use-business';
import { createClient } from '@/lib/supabase/client';
import type { AnalysisData, Review } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CardSkeleton } from '@/components/ui/loading';
import { downloadReviewsCsv } from '@/lib/reports/csv-generator';
import { downloadEvaluationPdf } from '@/lib/reports/pdf-generator';
import {
  aggregateCategoryRatings,
  computeReviewSummaryStats,
  detectRepeatedComplaints,
  getEffectiveSentiment,
  isNegativeReview,
  isUnresolvedReview,
} from '@/lib/analytics';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  AreaChart,
  Area,
} from 'recharts';
import {
  BarChart3,
  Download,
  FileDown,
  Star,
  RefreshCw,
  FileText,
  Mail,
  AlertCircle,
} from 'lucide-react';

export default function ReportsPage() {
  const { business } = useBusiness();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [latestAnalysis, setLatestAnalysis] = useState<AnalysisData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [periodLabel, setPeriodLabel] = useState('Last 30 Days');
  const [sentimentFilter, setSentimentFilter] = useState<'all' | 'positive' | 'neutral' | 'negative'>('all');

  const fetchReviews = useCallback(async () => {
    if (!business?.id) return;
    try {
      const supabase = createClient();
      const [revRes, anRes] = await Promise.all([
        supabase
          .from('reviews')
          .select('*')
          .eq('business_id', business.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('analysis_results')
          .select('*')
          .eq('business_id', business.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (!revRes.error) setReviews((revRes.data as Review[]) || []);
      if (anRes.data?.result) setLatestAnalysis(anRes.data.result as AnalysisData);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [business?.id]);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  const setRangePreset = (days: number, label: string) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setStartDate(start.toISOString().slice(0, 10));
    setEndDate(end.toISOString().slice(0, 10));
    setPeriodLabel(label);
  };

  const filteredReviews = useMemo(() => {
    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);

    return reviews.filter((r) => {
      const rd = new Date(r.created_at);
      if (rd < start || rd > end) return false;
      if (sentimentFilter !== 'all' && getEffectiveSentiment(r) !== sentimentFilter) return false;
      return true;
    });
  }, [reviews, startDate, endDate, sentimentFilter]);

  const stats = useMemo(() => computeReviewSummaryStats(filteredReviews), [filteredReviews]);
  const categories = useMemo(() => aggregateCategoryRatings(filteredReviews), [filteredReviews]);
  const repeatedIssues = useMemo(() => detectRepeatedComplaints(filteredReviews), [filteredReviews]);
  const unresolvedNeg = useMemo(
    () => filteredReviews.filter((r) => isNegativeReview(r) && isUnresolvedReview(r)),
    [filteredReviews]
  );

  const chartData = useMemo(() => {
    const map: Record<
      string,
      { label: string; count: number; positive: number; neutral: number; negative: number }
    > = {};

    filteredReviews.forEach((r) => {
      const d = new Date(r.created_at);
      let key = '';
      let label = '';
      if (period === 'daily') {
        key = d.toISOString().slice(0, 10);
        label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      } else if (period === 'weekly') {
        const firstDay = new Date(d);
        firstDay.setDate(d.getDate() - d.getDay());
        key = firstDay.toISOString().slice(0, 10);
        label = `Wk ${firstDay.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
      } else {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      }
      if (!map[key]) map[key] = { label, count: 0, positive: 0, neutral: 0, negative: 0 };
      map[key].count += 1;
      const s = getEffectiveSentiment(r);
      map[key][s] += 1;
    });

    return Object.keys(map)
      .sort()
      .map((k) => map[k]);
  }, [filteredReviews, period]);

  const logHistory = async (report_type: 'pdf_download' | 'csv_export') => {
    try {
      const supabase = createClient();
      await supabase.from('report_history').insert({
        business_id: business.id,
        report_type,
        period_label: periodLabel,
        period_start: startDate,
        period_end: endDate,
        review_count: filteredReviews.length,
        status: 'completed',
      });
    } catch {
      // Optional table before migration
    }
  };

  const handleDownloadPdf = () => {
    downloadEvaluationPdf(
      {
        business,
        reviews: filteredReviews,
        analysis: latestAnalysis,
        periodLabel,
        startDate,
        endDate,
      },
      `${business.slug || 'business'}-evaluation-${startDate}-to-${endDate}.pdf`
    );
    logHistory('pdf_download');
  };

  const handleExportCsv = () => {
    if (filteredReviews.length === 0) return;
    downloadReviewsCsv(
      filteredReviews,
      business.name,
      `${business.slug || 'business'}-reviews-${startDate}-to-${endDate}.csv`,
      { includeEmails: true }
    );
    logHistory('csv_export');
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-gray-900 flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-indigo-600" />
            Evaluation Reports (PDF &amp; CSV)
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Generate polished PDF evaluation reports or export raw UTF-8 CSV data from verified database records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setRefreshing(true);
              fetchReviews();
            }}
            loading={refreshing}
            className="gap-1.5"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={filteredReviews.length === 0}
            className="gap-1.5"
          >
            <Download className="h-4 w-4" />
            Export CSV ({filteredReviews.length})
          </Button>
          <Button
            size="sm"
            onClick={handleDownloadPdf}
            className="gap-1.5 shadow-sm"
          >
            <FileDown className="h-4 w-4" />
            Download PDF Report
          </Button>
          <Link href="/campaigns">
            <Button variant="secondary" size="sm" className="gap-1.5">
              <Mail className="h-4 w-4" />
              Email / Schedule
            </Button>
          </Link>
        </div>
      </div>

      {/* Date Range & Controls */}
      <Card className="p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Presets:</span>
            <button
              onClick={() => setRangePreset(7, 'Last 7 Days')}
              className="text-xs px-2.5 py-1 rounded bg-gray-100 hover:bg-indigo-50 hover:text-indigo-600 font-medium"
            >
              Last 7 Days
            </button>
            <button
              onClick={() => setRangePreset(30, 'Last 30 Days')}
              className="text-xs px-2.5 py-1 rounded bg-gray-100 hover:bg-indigo-50 hover:text-indigo-600 font-medium"
            >
              Last 30 Days
            </button>
            <button
              onClick={() => setRangePreset(90, 'Last 3 Months')}
              className="text-xs px-2.5 py-1 rounded bg-gray-100 hover:bg-indigo-50 hover:text-indigo-600 font-medium"
            >
              Last 3 Months
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="startDate" className="text-xs font-medium text-gray-600">From:</label>
              <input
                id="startDate"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPeriodLabel('Custom Range');
                }}
                className="text-xs px-2.5 py-1.5 border border-gray-300 rounded-lg"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="endDate" className="text-xs font-medium text-gray-600">To:</label>
              <input
                id="endDate"
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPeriodLabel('Custom Range');
                }}
                className="text-xs px-2.5 py-1.5 border border-gray-300 rounded-lg"
              />
            </div>
            <select
              aria-label="Filter by sentiment"
              value={sentimentFilter}
              onChange={(e) => setSentimentFilter(e.target.value as 'all' | 'positive' | 'neutral' | 'negative')}
              className="text-xs px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white"
            >
              <option value="all">All Sentiments</option>
              <option value="positive">Positive Only</option>
              <option value="neutral">Neutral Only</option>
              <option value="negative">Negative Only</option>
            </select>
            <div className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-gray-50">
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize ${
                    period === p ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-900'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Period Volume</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-gray-900">{stats.total}</span>
            <FileText className="h-5 w-5 text-indigo-500" />
          </div>
          <p className="text-xs text-gray-400 mt-1">{periodLabel}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Average Rating</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-gray-900">{stats.averageRating.toFixed(1)} ★</span>
            <Star className="h-5 w-5 text-amber-500" />
          </div>
          <p className="text-xs text-gray-400 mt-1">Out of 5.0 maximum</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Positive Reviews</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-emerald-600">{stats.positive}</span>
            <Badge variant="success">{stats.positivePercent}%</Badge>
          </div>
          <p className="text-xs text-gray-400 mt-1">Satisfied customers</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Negative / Unresolved</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold text-red-600">{stats.negative}</span>
            <Badge variant="danger">{stats.negativePercent}%</Badge>
          </div>
          <p className="text-xs text-gray-400 mt-1">{stats.neutral} neutral • {unresolvedNeg.length} unresolved negative</p>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Review Volume Trend ({period})</CardTitle>
            <CardDescription>Total reviews received over time</CardDescription>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-sm text-gray-400">
                No reviews recorded in this date range.
              </div>
            ) : (
              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} stroke="#94a3b8" fontSize={11} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} stroke="#94a3b8" fontSize={11} />
                    <Tooltip />
                    <Bar dataKey="count" name="Reviews" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sentiment Evolution</CardTitle>
            <CardDescription>Positive, neutral, and negative trends</CardDescription>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-sm text-gray-400">
                No sentiment data available for this range.
              </div>
            ) : (
              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} stroke="#94a3b8" fontSize={11} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} stroke="#94a3b8" fontSize={11} />
                    <Tooltip />
                    <Legend verticalAlign="bottom" height={32} iconType="circle" />
                    <Area type="monotone" dataKey="positive" name="Positive" stackId="1" stroke="#10b981" fill="#10b981" fillOpacity={0.7} />
                    <Area type="monotone" dataKey="neutral" name="Neutral" stackId="1" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.7} />
                    <Area type="monotone" dataKey="negative" name="Negative" stackId="1" stroke="#ef4444" fill="#ef4444" fillOpacity={0.7} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Category Ratings & Unresolved Complaints */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Category-wise Ratings</CardTitle>
            <CardDescription>Average scores across template rating categories</CardDescription>
          </CardHeader>
          <CardContent>
            {categories.length === 0 ? (
              <p className="text-sm text-gray-400 py-6 text-center">No category ratings in this period.</p>
            ) : (
              <div className="space-y-3">
                {categories.map((cat) => (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-gray-800">{cat.category}</span>
                      <span className="text-gray-600">{cat.average.toFixed(2)} / 5 ({cat.count})</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${cat.average >= 4 ? 'bg-emerald-500' : cat.average >= 3 ? 'bg-amber-500' : 'bg-red-500'}`}
                        style={{ width: `${Math.round((cat.average / 5) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2 text-red-900">
              <AlertCircle className="h-4 w-4 text-red-600" />
              Common Complaints &amp; Unresolved Issues
            </CardTitle>
            <CardDescription>Included directly in the downloadable PDF evaluation report</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {repeatedIssues.length === 0 ? (
              <p className="text-sm text-gray-400 py-6 text-center">No complaint patterns detected in this range.</p>
            ) : (
              repeatedIssues.slice(0, 6).map((item) => (
                <div key={item.issue} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-red-50/40 border border-red-100">
                  <span className="font-semibold text-gray-800">{item.issue}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-500">{item.unresolvedCount} unresolved</span>
                    <Badge variant="danger">{item.count} mentions</Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
