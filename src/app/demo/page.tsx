'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  DEMO_BUSINESS,
  PRECOMPUTED_DEMO_ANALYSIS,
  createInitialDemoNotifications,
  createInitialDemoReviews,
} from '@/lib/demo-data';
import {
  aggregateCategoryRatings,
  computeReviewSummaryStats,
  detectRepeatedComplaints,
  getEffectiveSentiment,
  extractReviewIssues,
  isNegativeReview,
  needsAttention,
} from '@/lib/analytics';
import { downloadReviewsCsv } from '@/lib/reports/csv-generator';
import { downloadEvaluationPdf } from '@/lib/reports/pdf-generator';
import type { AnalysisData, AppNotification, Review } from '@/lib/types';
import { KPICard } from '@/components/dashboard/kpi-card';
import { ReviewItem } from '@/components/dashboard/review-item';
import { SentimentChart } from '@/components/charts/sentiment-chart';
import { TrendChart } from '@/components/charts/trend-chart';
import { RatingChart } from '@/components/charts/rating-chart';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatDateTime, timeAgo } from '@/lib/utils';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area,
  Legend,
} from 'recharts';
import {
  MessageSquareHeart,
  RotateCcw,
  LayoutDashboard,
  MessageSquare,
  Brain,
  BarChart3,
  Star,
  ThumbsUp,
  ThumbsDown,
  Minus,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Download,
  FileDown,
  Search,
  Bell,
  ArrowRight,
  User,
  X,
  FlaskConical,
  LogIn,
} from 'lucide-react';

const DEMO_STORAGE_KEY = 'feedback360_demo_workspace_v1';

type DemoTab = 'overview' | 'reviews' | 'analysis' | 'reports';

function DemoDashboardContent() {
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get('tab') as DemoTab) || 'overview';

  const [activeTab, setActiveTab] = useState<DemoTab>(
    ['overview', 'reviews', 'analysis', 'reports'].includes(initialTab) ? initialTab : 'overview'
  );
  const [reviews, setReviews] = useState<Review[]>(() => createInitialDemoReviews());
  const [notifications, setNotifications] = useState<AppNotification[]>(() =>
    createInitialDemoNotifications(createInitialDemoReviews())
  );
  const [hydrated, setHydrated] = useState(false);

  // Notification popover
  const [notifOpen, setNotifOpen] = useState(false);

  // Reviews filters & drawer
  const [searchTerm, setSearchTerm] = useState('');
  const [sentimentFilter, setSentimentFilter] = useState('all');
  const [ratingFilter, setRatingFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(searchParams.get('open'));
  const [replyDraft, setReplyDraft] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Analysis state (distinguishing precomputed vs live AI)
  const [analysisMode, setAnalysisMode] = useState<'precomputed' | 'live_ai'>('precomputed');
  const [liveAnalysis, setLiveAnalysis] = useState<AnalysisData | null>(null);
  const [liveProvider, setLiveProvider] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Reports date range
  const [reportAnchorMs] = useState<number>(() => Date.now());
  const [reportDays, setReportDays] = useState<7 | 30 | 90>(30);
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DEMO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.reviews) && parsed.reviews.length > 0) {
          setReviews(parsed.reviews);
        }
        if (Array.isArray(parsed.notifications)) {
          setNotifications(parsed.notifications);
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify({ reviews, notifications }));
    } catch {
      // ignore
    }
  }, [reviews, notifications, hydrated]);

  const selectedReview = useMemo(
    () => reviews.find((r) => r.id === selectedReviewId) || null,
    [reviews, selectedReviewId]
  );

  useEffect(() => {
    if (selectedReview) {
      setReplyDraft(selectedReview.owner_reply || '');
    }
  }, [selectedReview]);

  const handleResetDemo = () => {
    const freshReviews = createInitialDemoReviews();
    const freshNotifs = createInitialDemoNotifications(freshReviews);
    setReviews(freshReviews);
    setNotifications(freshNotifs);
    setAnalysisMode('precomputed');
    setLiveAnalysis(null);
    setAiError(null);
    setSelectedReviewId(null);
    try {
      localStorage.removeItem(DEMO_STORAGE_KEY);
    } catch {
      // ignore
    }
    setToast('Demo workspace reset to its original 40 sample restaurant reviews.');
  };

  const handleSaveDemoReply = (review: Review, resolve: boolean) => {
    const text = replyDraft.trim();
    if (text.length < 3) return;
    const now = new Date().toISOString();
    const nextStatus: Review['status'] = resolve ? 'resolved' : 'replied';
    setReviews((prev) =>
      prev.map((r) =>
        r.id === review.id ? { ...r, owner_reply: text, replied_at: now, status: nextStatus } : r
      )
    );
    setToast(`Demo internal reply saved (${nextStatus}). Real business records are untouched.`);
  };

  const handleSetDemoStatus = (review: Review, status: 'new' | 'replied' | 'resolved') => {
    setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, status } : r)));
  };

  const handleRunLiveDemoAI = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/demo/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviews }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        setAiError(
          json.error ||
            'AI service is currently unavailable. Displaying precomputed demonstration results.'
        );
        return;
      }
      setLiveAnalysis(json.data);
      setLiveProvider(json.provider || 'AI Provider');
      setAnalysisMode('live_ai');
    } catch {
      setAiError('Could not reach AI service. Precomputed demonstration results remain available.');
    } finally {
      setAiLoading(false);
    }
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

  const reviewTrends = useMemo(() => {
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
    return Object.keys(trendMap).map((date) => ({
      date,
      count: trendMap[date].count,
      avgRating: trendMap[date].count > 0 ? trendMap[date].sumRating / trendMap[date].count : 0,
    }));
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    return reviews.filter((review) => {
      const effSentiment = getEffectiveSentiment(review);
      if (sentimentFilter !== 'all' && effSentiment !== sentimentFilter) return false;
      if (ratingFilter !== 'all' && review.rating !== Number(ratingFilter)) return false;
      const st = review.status ?? 'new';
      if (statusFilter === 'attention' && !needsAttention(review)) return false;
      else if (statusFilter === 'unresolved' && st === 'resolved') return false;
      else if (statusFilter === 'resolved' && st !== 'resolved') return false;
      else if (statusFilter === 'replied' && !review.owner_reply) return false;
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        if (
          !review.customer_name?.toLowerCase().includes(term) &&
          !review.customer_email?.toLowerCase().includes(term) &&
          !review.comment.toLowerCase().includes(term)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [reviews, sentimentFilter, ratingFilter, statusFilter, searchTerm]);

  const reportReviews = useMemo(() => {
    const cutoff = reportAnchorMs - reportDays * 86400 * 1000;
    return reviews.filter((r) => new Date(r.created_at).getTime() >= cutoff);
  }, [reviews, reportDays, reportAnchorMs]);

  const reportStats = useMemo(() => computeReviewSummaryStats(reportReviews), [reportReviews]);

  const reportChartData = useMemo(() => {
    const map: Record<string, { label: string; count: number; positive: number; neutral: number; negative: number }> = {};
    reportReviews.forEach((r) => {
      const d = new Date(r.created_at);
      let key = '';
      let label = '';
      if (reportPeriod === 'daily') {
        key = d.toISOString().slice(0, 10);
        label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      } else if (reportPeriod === 'weekly') {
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
      map[key][getEffectiveSentiment(r)] += 1;
    });
    return Object.keys(map)
      .sort()
      .map((k) => map[k]);
  }, [reportReviews, reportPeriod]);

  const activeAnalysis: AnalysisData =
    analysisMode === 'live_ai' && liveAnalysis ? liveAnalysis : PRECOMPUTED_DEMO_ANALYSIS;

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Persistent Demo Isolation Banner */}
      <div className="bg-amber-500 text-slate-950 px-4 py-2 text-xs font-medium">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 text-amber-300 font-bold uppercase tracking-wider text-[10px]">
              <FlaskConical className="h-3 w-3" />
              DEMO DATA
            </span>
            <span>
              Isolated presentation workspace for <strong>{DEMO_BUSINESS.name}</strong> ({reviews.length} sample reviews). Changes never touch real accounts.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950/10 hover:bg-slate-950/20 font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Demo Data
            </button>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 text-white hover:bg-slate-800 font-semibold transition-colors"
            >
              <LogIn className="h-3 w-3" />
              My Workspace
            </Link>
          </div>
        </div>
      </div>

      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <MessageSquareHeart className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 truncate">Feedback360 Demo</span>
                <Badge variant="warning" className="text-[10px]">DEMO DATA</Badge>
              </div>
              <p className="text-[11px] text-slate-500 truncate">{DEMO_BUSINESS.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Demo Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((p) => !p)}
                aria-label="Demo notifications"
                className="relative p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
              >
                <Bell className="h-4.5 w-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Demo Notifications ({unreadCount} unread)
                    </span>
                    <button
                      onClick={() =>
                        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
                      }
                      className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setNotifications((prev) =>
                            prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item))
                          );
                          if (n.review_id) {
                            setActiveTab('reviews');
                            setSelectedReviewId(n.review_id);
                          } else {
                            setActiveTab('analysis');
                          }
                          setNotifOpen(false);
                        }}
                        className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                          !n.is_read ? 'bg-indigo-50/40' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                          {!n.is_read && <span className="h-2 w-2 rounded-full bg-indigo-600 mt-1 shrink-0" />}
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{n.message}</p>
                        <p className="text-[10px] text-slate-400 mt-1">{timeAgo(n.created_at)} • DEMO</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <Link href="/signup" className="hidden sm:inline-flex">
              <Button size="sm" variant="outline">Create Free Account</Button>
            </Link>
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto border-t border-slate-100">
          {[
            { id: 'overview', label: 'Overview', icon: LayoutDashboard },
            { id: 'reviews', label: `Reviews (${reviews.length})`, icon: MessageSquare },
            { id: 'analysis', label: 'AI Analysis', icon: Brain },
            { id: 'reports', label: 'Reports (PDF & CSV)', icon: BarChart3 },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id as DemoTab)}
              className={`flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === id
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {toast && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{toast}</span>
            </div>
            <button onClick={() => setToast(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KPICard title="Total Reviews" value={stats.total} subtitle={`Avg rating: ${stats.averageRating.toFixed(1)} / 5.0`} icon={MessageSquare} />
              <KPICard
                title="Positive Sentiment"
                value={stats.positive}
                subtitle={`${stats.positivePercent}% positive feedback`}
                icon={ThumbsUp}
                trend={{ value: stats.positivePercent, positive: true }}
              />
              <KPICard title="Neutral Reviews" value={stats.neutral} subtitle={`${stats.neutralPercent}% neutral`} icon={Minus} />
              <KPICard
                title="Negative Reviews"
                value={stats.negative}
                subtitle={`${stats.negativePercent}% require follow-up`}
                icon={ThumbsDown}
                className="border-red-200 bg-red-50/20"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <KPICard title="Average Rating" value={`${stats.averageRating.toFixed(1)} ★`} subtitle={`${reviews.filter((r) => r.rating === 5).length} five-star reviews`} icon={Star} />
              <KPICard title="Unresolved Reviews" value={stats.unresolved} subtitle="Open items across sample data" icon={AlertTriangle} />
              <KPICard title="Owner Replies Saved" value={stats.replied} subtitle="Internal responses recorded" icon={CheckCircle2} />
            </div>

            {/* Negative Alerts & Repeated Complaints */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card className="lg:col-span-2 border-red-200 bg-red-50/20">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-5 w-5 text-red-600" />
                    <div>
                      <CardTitle className="text-base text-red-900">Negative Review Alerts</CardTitle>
                      <CardDescription className="text-xs text-red-700/80">
                        Sample low-rated feedback requiring follow-up
                      </CardDescription>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setStatusFilter('attention');
                      setActiveTab('reviews');
                    }}
                    className="text-xs font-semibold text-red-700 hover:text-red-900 flex items-center gap-1 cursor-pointer"
                  >
                    View all <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </CardHeader>
                <CardContent className="space-y-3">
                  {urgentNegativeReviews.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setActiveTab('reviews');
                        setSelectedReviewId(r.id);
                      }}
                      className="w-full text-left block p-3.5 rounded-xl bg-white border border-red-200/80 hover:border-red-400 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-gray-900">{r.customer_name}</span>
                          <Badge variant="danger" className="text-[10px]">{r.rating} ★ Negative</Badge>
                        </div>
                        <span className="text-[11px] text-gray-400 capitalize">{r.status}</span>
                      </div>
                      <p className="text-xs text-gray-700 line-clamp-2">{r.comment}</p>
                    </button>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Repeated Complaints</CardTitle>
                  <CardDescription className="text-xs">Recurring issues detected across demo reviews</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {repeatedIssues.slice(0, 5).map((item) => (
                    <div key={item.issue} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-gray-50 border border-gray-100">
                      <div>
                        <p className="font-semibold text-gray-800">{item.issue}</p>
                        <p className="text-[11px] text-gray-500">{item.unresolvedCount} unresolved</p>
                      </div>
                      <Badge variant={item.count >= 3 ? 'danger' : 'warning'}>{item.count}x</Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            {/* Category Performance */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Restaurant Category Performance</CardTitle>
                <CardDescription className="text-xs">Aggregated from sample Food Quality, Service, Ambience &amp; Cleanliness scores</CardDescription>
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
                          <span className="text-xs font-semibold text-gray-800">{cat.category}</span>
                          <span className="text-sm font-bold text-gray-900">{cat.average.toFixed(2)}</span>
                        </div>
                        <div className="h-2 rounded-full bg-gray-200 overflow-hidden">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                        <p className="text-[11px] text-gray-500">
                          {cat.count} ratings{cat.lowCount > 0 ? ` • ${cat.lowCount} low (≤2★)` : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <TrendChart data={reviewTrends} />
              </div>
              <SentimentChart data={sentimentDistribution} totalReviews={stats.total} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <RatingChart data={ratingDistribution} />
              <Card className="lg:col-span-2">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-indigo-600" />
                    <CardTitle className="text-base">Demonstration Insights Summary</CardTitle>
                  </div>
                  <Badge variant={analysisMode === 'live_ai' ? 'success' : 'info'}>
                    {analysisMode === 'live_ai' ? 'Live AI Output' : 'Precomputed Demo Result'}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm text-gray-700 bg-indigo-50/60 p-3 rounded-lg border border-indigo-100 leading-relaxed">
                    {activeAnalysis.summary}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-1.5">
                      <p className="font-semibold text-red-700 uppercase tracking-wider">Key Concerns</p>
                      {activeAnalysis.key_concerns?.slice(0, 3).map((c, i) => (
                        <p key={i} className="text-gray-700">• {c}</p>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <p className="font-semibold text-emerald-700 uppercase tracking-wider">Recommendations</p>
                      {activeAnalysis.recommendations?.slice(0, 3).map((r, i) => (
                        <p key={i} className="text-gray-700">• {r}</p>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Recent Demo Reviews */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent Sample Reviews</CardTitle>
                  <CardDescription>Click any sample review to inspect or test internal owner replies</CardDescription>
                </div>
                <button
                  onClick={() => setActiveTab('reviews')}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  View all ({reviews.length}) →
                </button>
              </CardHeader>
              <CardContent className="divide-y divide-gray-100">
                {reviews.slice(0, 5).map((r) => (
                  <div
                    key={r.id}
                    onClick={() => {
                      setActiveTab('reviews');
                      setSelectedReviewId(r.id);
                    }}
                    className="cursor-pointer hover:bg-gray-50 -mx-3 px-3 rounded-lg"
                  >
                    <ReviewItem review={r} compact />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB 2: REVIEWS */}
        {activeTab === 'reviews' && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'all', label: 'All Reviews' },
                { key: 'attention', label: 'Negative & Unresolved' },
                { key: 'unresolved', label: 'Unresolved' },
                { key: 'resolved', label: 'Resolved' },
                { key: 'replied', label: 'Replied' },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => setStatusFilter(f.key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                    statusFilter === f.key
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <Card className="p-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Search sample reviews..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <select
                  value={sentimentFilter}
                  onChange={(e) => setSentimentFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                >
                  <option value="all">All Sentiments</option>
                  <option value="positive">Positive</option>
                  <option value="neutral">Neutral</option>
                  <option value="negative">Negative</option>
                </select>
                <select
                  value={ratingFilter}
                  onChange={(e) => setRatingFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
                >
                  <option value="all">All Ratings</option>
                  <option value="5">5 Stars</option>
                  <option value="4">4 Stars</option>
                  <option value="3">3 Stars</option>
                  <option value="2">2 Stars</option>
                  <option value="1">1 Star</option>
                </select>
              </div>
            </Card>

            <Card>
              <CardHeader className="border-b border-gray-100 pb-3 flex flex-row items-center justify-between">
                <CardTitle className="text-base">
                  Showing {filteredReviews.length} of {reviews.length} Sample Reviews
                </CardTitle>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadReviewsCsv(filteredReviews, DEMO_BUSINESS.name, 'demo-saffron-table-reviews.csv')
                  }
                  className="gap-1.5"
                >
                  <Download className="h-4 w-4" />
                  Export CSV
                </Button>
              </CardHeader>
              <CardContent className="p-0 divide-y divide-gray-100">
                {filteredReviews.map((r) => (
                  <div
                    key={r.id}
                    onClick={() => setSelectedReviewId(r.id)}
                    className={`p-5 hover:bg-gray-50 cursor-pointer ${
                      needsAttention(r) ? 'border-l-4 border-l-red-500 bg-red-50/25' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <User className="h-4 w-4 text-indigo-600" />
                        <span className="font-semibold text-sm text-gray-900">{r.customer_name}</span>
                        <span className="text-xs text-gray-400">• {formatDate(r.created_at)}</span>
                        <span className="text-xs font-bold text-amber-600">{r.rating} ★</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="warning" className="text-[10px]">DEMO DATA</Badge>
                        <Badge
                          variant={
                            getEffectiveSentiment(r) === 'positive'
                              ? 'success'
                              : getEffectiveSentiment(r) === 'negative'
                              ? 'danger'
                              : 'warning'
                          }
                          className="capitalize text-[10px]"
                        >
                          {getEffectiveSentiment(r)}
                        </Badge>
                        <Badge variant={r.status === 'resolved' ? 'success' : r.owner_reply ? 'info' : 'default'} className="capitalize text-[10px]">
                          {r.status}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-sm text-gray-700 mt-2">{r.comment}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {/* TAB 3: AI ANALYSIS */}
        {activeTab === 'analysis' && (
          <div className="space-y-6">
            <Card className="border-indigo-200 bg-indigo-50/40">
              <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant={analysisMode === 'live_ai' ? 'success' : 'info'}>
                      {analysisMode === 'live_ai'
                        ? `ACTUAL LIVE AI OUTPUT (${liveProvider || 'Configured Provider'})`
                        : 'PRECOMPUTED DEMONSTRATION RESULTS'}
                    </Badge>
                    <Badge variant="warning">Sample Review Data (40 Records)</Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    {analysisMode === 'live_ai'
                      ? 'Generated directly from your configured server AI provider on the 40 sample reviews (not saved to production DB).'
                      : 'Precomputed baseline summary for reliable presentations. You can also test real AI analysis below if an AI provider is configured.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {analysisMode === 'live_ai' && (
                    <Button size="sm" variant="outline" onClick={() => setAnalysisMode('precomputed')}>
                      View Precomputed
                    </Button>
                  )}
                  <Button size="sm" onClick={handleRunLiveDemoAI} loading={aiLoading} className="gap-1.5">
                    <Sparkles className="h-4 w-4" />
                    Run Live AI Analysis
                  </Button>
                </div>
              </CardContent>
            </Card>

            {aiError && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Live AI Service Unavailable</p>
                  <p className="text-xs mt-0.5">{aiError}</p>
                </div>
              </div>
            )}

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Executive Summary</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-gray-800 leading-relaxed">{activeAnalysis.summary}</p>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Strengths &amp; Positive Themes</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-gray-700">
                  {(activeAnalysis.strengths || []).map((s, i) => (
                    <p key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>{s}</span>
                    </p>
                  ))}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base text-red-900">Key Concerns &amp; Recommendations</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-gray-700">
                  {(activeAnalysis.key_concerns || []).map((c, i) => (
                    <p key={i} className="flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                      <span>{c}</span>
                    </p>
                  ))}
                  <div className="pt-2 border-t border-gray-100 space-y-2">
                    <p className="font-semibold text-indigo-700">Recommended Actions</p>
                    {(activeAnalysis.recommendations || []).map((r, i) => (
                      <p key={i}>• {r}</p>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 4: REPORTS */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase text-gray-500">Range:</span>
                  {([7, 30, 90] as const).map((d) => (
                    <button
                      key={d}
                      onClick={() => setReportDays(d)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        reportDays === d ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      Last {d} Days
                    </button>
                  ))}
                  <div className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-gray-50 ml-2">
                    {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                      <button
                        key={p}
                        onClick={() => setReportPeriod(p)}
                        className={`px-2.5 py-1 rounded text-xs font-medium capitalize cursor-pointer ${
                          reportPeriod === p ? 'bg-white text-indigo-600 shadow-xs' : 'text-gray-500'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      downloadReviewsCsv(reportReviews, DEMO_BUSINESS.name, `demo-reviews-${reportDays}d.csv`)
                    }
                    className="gap-1.5"
                  >
                    <Download className="h-4 w-4" />
                    Export Demo CSV ({reportReviews.length})
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      const end = new Date().toISOString().slice(0, 10);
                      const start = new Date(Date.now() - reportDays * 86400 * 1000).toISOString().slice(0, 10);
                      downloadEvaluationPdf(
                        {
                          business: DEMO_BUSINESS,
                          reviews: reportReviews,
                          analysis: activeAnalysis,
                          periodLabel: `DEMO DATA — Last ${reportDays} Days`,
                          startDate: start,
                          endDate: end,
                        },
                        `demo-evaluation-report-${reportDays}d.pdf`
                      );
                    }}
                    className="gap-1.5"
                  >
                    <FileDown className="h-4 w-4" />
                    Download Demo PDF
                  </Button>
                </div>
              </div>
            </Card>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <KPICard title="Period Volume" value={reportStats.total} subtitle={`Last ${reportDays} days`} icon={BarChart3} />
              <KPICard title="Avg Rating" value={`${reportStats.averageRating.toFixed(1)} ★`} icon={Star} />
              <KPICard title="Positive" value={`${reportStats.positivePercent}%`} subtitle={`${reportStats.positive} reviews`} icon={ThumbsUp} />
              <KPICard title="Negative" value={`${reportStats.negativePercent}%`} subtitle={`${reportStats.negative} reviews`} icon={ThumbsDown} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Volume Over Time ({reportPeriod})</CardTitle>
                </CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={reportChartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="label" fontSize={11} />
                      <YAxis allowDecimals={false} fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="count" name="Reviews" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Sentiment Trend ({reportPeriod})</CardTitle>
                </CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={reportChartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="label" fontSize={11} />
                      <YAxis allowDecimals={false} fontSize={11} />
                      <Tooltip />
                      <Legend />
                      <Area type="monotone" dataKey="positive" stackId="1" stroke="#10b981" fill="#10b981" fillOpacity={0.7} />
                      <Area type="monotone" dataKey="neutral" stackId="1" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.7} />
                      <Area type="monotone" dataKey="negative" stackId="1" stroke="#ef4444" fill="#ef4444" fillOpacity={0.7} />
                    </AreaChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </main>

      {/* Demo Review Detail Drawer */}
      {selectedReview && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end"
          onClick={() => setSelectedReviewId(null)}
        >
          <div
            className="bg-white w-full max-w-xl h-full overflow-y-auto shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-gray-200 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-gray-900">{selectedReview.customer_name}</h3>
                  <Badge variant="warning" className="text-[10px]">DEMO DATA</Badge>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">{formatDateTime(selectedReview.created_at)}</p>
                <p className="text-xs text-indigo-700 mt-1">{selectedReview.customer_email}</p>
              </div>
              <button onClick={() => setSelectedReviewId(null)} className="p-1.5 rounded-lg hover:bg-gray-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 text-sm text-gray-800">
              {selectedReview.comment}
            </div>

            {selectedReview.category_ratings && (
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(selectedReview.category_ratings).map(([k, v]) => (
                  <div key={k} className="flex justify-between px-3 py-2 rounded-lg border text-xs">
                    <span>{k}</span>
                    <span className="font-bold">{v}/5</span>
                  </div>
                ))}
              </div>
            )}

            {extractReviewIssues(selectedReview).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {extractReviewIssues(selectedReview).map((issue) => (
                  <Badge key={issue} variant="danger">{issue}</Badge>
                ))}
              </div>
            )}

            <div className="space-y-3 pt-4 border-t border-gray-200">
              <p className="text-sm font-semibold text-gray-900">Internal Owner Reply (Demo Sandbox)</p>
              <textarea
                rows={4}
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                placeholder="Write a sample internal reply..."
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg"
              />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => handleSaveDemoReply(selectedReview, false)}>
                  Save Demo Reply
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleSaveDemoReply(selectedReview, true)}>
                  Save &amp; Resolve
                </Button>
                {selectedReview.status !== 'resolved' ? (
                  <Button size="sm" variant="ghost" onClick={() => handleSetDemoStatus(selectedReview, 'resolved')}>
                    Mark Resolved
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => handleSetDemoStatus(selectedReview, 'new')}>
                    Reopen
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DemoPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading Demo Workspace…</div>}>
      <DemoDashboardContent />
    </Suspense>
  );
}
