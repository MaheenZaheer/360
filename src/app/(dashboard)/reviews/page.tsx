'use client';

import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useBusiness } from '@/lib/hooks/use-business';
import { createClient } from '@/lib/supabase/client';
import type { Review } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { CardSkeleton } from '@/components/ui/loading';
import { downloadReviewsCsv } from '@/lib/reports/csv-generator';
import {
  getEffectiveSentiment,
  extractReviewIssues,
  needsAttention,
  isEmailFailed,
} from '@/lib/analytics';
import { formatDate, formatDateTime } from '@/lib/utils';
import {
  MessageSquare,
  Search,
  Download,
  Star,
  User,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  Mail,
  RotateCcw,
  AlertCircle,
  X,
} from 'lucide-react';

function ReviewsContent() {
  const { business } = useBusiness();
  const searchParams = useSearchParams();

  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [sentimentFilter, setSentimentFilter] = useState<string>(searchParams.get('sentiment') || 'all');
  const [ratingFilter, setRatingFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') || 'all');
  const [sortBy, setSortBy] = useState<string>('newest');
  const [displayCount, setDisplayCount] = useState(20);

  // Selected detail modal
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(searchParams.get('open'));
  const [replyDraft, setReplyDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const fetchReviews = useCallback(async () => {
    if (!business?.id) return;
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('reviews')
        .select('*')
        .eq('business_id', business.id)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching reviews:', error);
      } else {
        setReviews((data as Review[]) || []);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [business?.id]);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  const selectedReview = useMemo(
    () => reviews.find((r) => r.id === selectedReviewId) || null,
    [reviews, selectedReviewId]
  );

  useEffect(() => {
    if (selectedReview) {
      setReplyDraft(selectedReview.owner_reply || '');
    }
  }, [selectedReview]);

  const filteredReviews = useMemo(() => {
    return reviews
      .filter((review) => {
        const effSentiment = getEffectiveSentiment(review);
        if (sentimentFilter !== 'all' && effSentiment !== sentimentFilter) return false;
        if (ratingFilter !== 'all' && review.rating !== Number(ratingFilter)) return false;

        const reviewStatus = review.status ?? 'new';
        if (statusFilter === 'attention' && !needsAttention(review)) return false;
        else if (statusFilter === 'unresolved' && reviewStatus === 'resolved') return false;
        else if (statusFilter === 'resolved' && reviewStatus !== 'resolved') return false;
        else if (statusFilter === 'replied' && !review.owner_reply) return false;
        else if (statusFilter === 'not_replied' && Boolean(review.owner_reply)) return false;
        else if (statusFilter === 'email_failed' && !isEmailFailed(review)) return false;

        if (searchTerm.trim()) {
          const term = searchTerm.toLowerCase();
          const hit =
            review.customer_name?.toLowerCase().includes(term) ||
            review.customer_email?.toLowerCase().includes(term) ||
            review.comment.toLowerCase().includes(term);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'newest') return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        if (sortBy === 'oldest') return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        if (sortBy === 'highest') return b.rating - a.rating;
        if (sortBy === 'lowest') return a.rating - b.rating;
        return 0;
      });
  }, [reviews, sentimentFilter, ratingFilter, statusFilter, searchTerm, sortBy]);

  const handleExportCSV = () => {
    if (filteredReviews.length === 0) return;
    downloadReviewsCsv(
      filteredReviews,
      business.name,
      `${business.slug || 'business'}-reviews-${new Date().toISOString().slice(0, 10)}.csv`,
      { includeEmails: true }
    );
  };

  const handleSaveReply = async (review: Review, resolve: boolean) => {
    const text = replyDraft.trim();
    if (text.length < 3 || text.length > 5000) {
      setToast({ type: 'error', text: 'Reply must contain 3 to 5000 characters.' });
      return;
    }
    setBusyId(review.id);
    setToast(null);
    try {
      const res = await fetch('/api/reviews/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ review_id: review.id, reply: text, resolve }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        throw new Error(result.error || 'Could not save reply.');
      }

      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? {
                ...r,
                owner_reply: text,
                replied_at: result.repliedAt,
                status: result.status,
                email_delivery_status: result.emailStatus || (result.emailSent ? 'sent' : 'failed'),
                email_error: result.emailError || null,
              }
            : r
        )
      );
      setToast({
        type: result.emailSent ? 'success' : 'warning',
        text: result.message || 'Reply saved.',
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not save reply.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRetryEmail = async (review: Review) => {
    setRetryingId(review.id);
    setToast(null);
    try {
      const res = await fetch('/api/email/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          review_id: review.id,
          log_id: review.last_email_log_id || undefined,
        }),
      });
      const json = await res.json();
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? {
                ...r,
                email_delivery_status: json.status || (json.success ? 'sent' : 'failed'),
                email_error: json.success ? null : json.message,
              }
            : r
        )
      );
      setToast({
        type: json.success ? 'success' : 'error',
        text: json.message || (json.success ? 'Email resent.' : 'Retry failed.'),
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not retry email.',
      });
    } finally {
      setRetryingId(null);
    }
  };

  const handleSetStatus = async (review: Review, status: 'new' | 'replied' | 'resolved') => {
    setBusyId(review.id);
    try {
      const supabase = createClient();
      const { error } = await supabase.from('reviews').update({ status }).eq('id', review.id);
      if (error) throw error;
      setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, status } : r)));
      setToast({ type: 'success', text: `Review marked as ${status}.` });
    } catch (err) {
      setToast({ type: 'error', text: err instanceof Error ? err.message : 'Could not update status.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSuggestReply = async (review: Review) => {
    setAiBusyId(review.id);
    setToast(null);
    try {
      const res = await fetch('/api/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ review_id: review.id }),
      });
      const json = await res.json();
      if (!res.ok || !json.reply) throw new Error(json.error || 'Could not generate reply.');
      setReplyDraft(json.reply);
    } catch (err) {
      setToast({ type: 'error', text: err instanceof Error ? err.message : 'Could not generate reply.' });
    } finally {
      setAiBusyId(null);
    }
  };

  const renderEmailStatusBadge = (review: Review) => {
    const st = review.email_delivery_status;
    if (!st || st === 'not_sent') return null;
    if (st === 'delivered') return <Badge variant="success" className="text-[10px]">Email Delivered</Badge>;
    if (st === 'sent') return <Badge variant="info" className="text-[10px]">Email Sent</Badge>;
    if (st === 'skipped') return <Badge variant="default" className="text-[10px]">No Customer Email</Badge>;
    return <Badge variant="danger" className="text-[10px]">Email Failed</Badge>;
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-gray-900">Reviews Management</h2>
          <p className="text-sm text-gray-500 mt-1">
            Inspect reviews, reply via Resend email, track resolution status, and retry failed deliveries.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
            onClick={handleExportCSV}
            disabled={filteredReviews.length === 0}
            className="gap-1.5"
          >
            <Download className="h-4 w-4" />
            Export CSV ({filteredReviews.length})
          </Button>
        </div>
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center justify-between gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : toast.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{toast.text}</span>
          </div>
          <button onClick={() => setToast(null)} className="opacity-60 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Quick Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { key: 'all', label: 'All Reviews' },
          { key: 'attention', label: 'Negative & Unresolved' },
          { key: 'unresolved', label: 'Unresolved' },
          { key: 'resolved', label: 'Resolved' },
          { key: 'replied', label: 'Replied' },
          { key: 'not_replied', label: 'Not Replied' },
          { key: 'email_failed', label: 'Email Failed' },
        ].map((f) => (
          <button
            key={f.key}
            onClick={() => setStatusFilter(f.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              statusFilter === f.key
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Search & Dropdowns */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search comment, name, or email..."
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
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="oldest">Sort: Oldest First</option>
            <option value="highest">Sort: Highest Rating</option>
            <option value="lowest">Sort: Lowest Rating</option>
          </select>
        </div>
      </Card>

      {/* Reviews List */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-gray-100">
          <CardTitle className="text-base font-semibold">
            Showing {filteredReviews.length} of {reviews.length} Reviews
          </CardTitle>
          {(searchTerm || sentimentFilter !== 'all' || ratingFilter !== 'all' || statusFilter !== 'all') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setSentimentFilter('all');
                setRatingFilter('all');
                setStatusFilter('all');
              }}
              className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
            >
              Reset Filters
            </button>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {filteredReviews.length === 0 ? (
            <div className="py-12">
              <EmptyState
                icon={MessageSquare}
                title="No reviews match your filters"
                description={
                  reviews.length === 0
                    ? "You haven't received any reviews yet. Share your public link or QR code."
                    : 'Adjust your filters or reset them to view all reviews.'
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {filteredReviews.slice(0, displayCount).map((review) => {
                const effSentiment = getEffectiveSentiment(review);
                const issues = extractReviewIssues(review);
                const alertRow = needsAttention(review);

                return (
                  <div
                    key={review.id}
                    onClick={() => setSelectedReviewId(review.id)}
                    className={`p-5 hover:bg-gray-50/80 transition-colors cursor-pointer ${
                      alertRow ? 'border-l-4 border-l-red-500 bg-red-50/30' : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="h-9 w-9 rounded-full bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0 mt-0.5">
                          <User className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="flex items-center flex-wrap gap-2">
                            <span className="font-semibold text-sm text-gray-900">
                              {review.customer_name || 'Anonymous Customer'}
                            </span>
                            <span className="text-xs text-gray-400">•</span>
                            <span className="text-xs text-gray-500">{formatDate(review.created_at)}</span>
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <div className="flex text-amber-400">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <Star
                                  key={star}
                                  className={`h-3.5 w-3.5 ${
                                    star <= review.rating ? 'fill-current' : 'text-gray-200'
                                  }`}
                                />
                              ))}
                            </div>
                            <span className="text-xs font-semibold text-gray-700">{review.rating}.0</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={
                            effSentiment === 'positive'
                              ? 'success'
                              : effSentiment === 'negative'
                              ? 'danger'
                              : 'warning'
                          }
                          className="capitalize text-[11px]"
                        >
                          {effSentiment}
                        </Badge>
                        <Badge
                          variant={review.status === 'resolved' ? 'success' : review.owner_reply ? 'info' : 'default'}
                          className="capitalize text-[11px]"
                        >
                          {review.status || 'new'}
                        </Badge>
                        {renderEmailStatusBadge(review)}
                      </div>
                    </div>

                    <p className="mt-2.5 text-sm text-gray-700 leading-relaxed line-clamp-2 sm:pl-12">
                      {review.comment}
                    </p>

                    {(issues.length > 0 || review.owner_reply) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:pl-12">
                        {issues.slice(0, 3).map((issue) => (
                          <span key={issue} className="text-[11px] px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-100">
                            {issue}
                          </span>
                        ))}
                        {review.owner_reply && (
                          <span className="text-[11px] text-indigo-700 font-medium ml-auto">
                            Owner replied • Click to view details
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {filteredReviews.length > displayCount && (
            <div className="p-4 border-t border-gray-100 text-center">
              <Button variant="outline" size="sm" onClick={() => setDisplayCount((p) => p + 20)}>
                Load More ({filteredReviews.length - displayCount} remaining)
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Complete Review Details Slide-Over / Modal */}
      {selectedReview && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex justify-end"
          onClick={() => setSelectedReviewId(null)}
        >
          <div
            className="bg-white w-full max-w-xl h-full overflow-y-auto shadow-2xl p-6 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-gray-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-900">
                  {selectedReview.customer_name || 'Anonymous Customer'}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">{formatDateTime(selectedReview.created_at)}</p>
                {selectedReview.customer_email && (
                  <p className="text-xs text-indigo-700 mt-1 flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5" />
                    {selectedReview.customer_email} <span className="text-gray-400">(private)</span>
                  </p>
                )}
              </div>
              <button
                onClick={() => setSelectedReviewId(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Rating & Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                <span className="text-xs font-bold text-amber-900">{selectedReview.rating}.0 / 5</span>
              </div>
              <Badge
                variant={
                  getEffectiveSentiment(selectedReview) === 'positive'
                    ? 'success'
                    : getEffectiveSentiment(selectedReview) === 'negative'
                    ? 'danger'
                    : 'warning'
                }
                className="capitalize"
              >
                {getEffectiveSentiment(selectedReview)}
              </Badge>
              <Badge variant={selectedReview.status === 'resolved' ? 'success' : 'default'} className="capitalize">
                {selectedReview.status || 'new'}
              </Badge>
              {renderEmailStatusBadge(selectedReview)}
            </div>

            {/* Full Review Text */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Customer Review</p>
              <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">
                {selectedReview.comment}
              </div>
            </div>

            {/* Category Ratings */}
            {selectedReview.category_ratings && Object.keys(selectedReview.category_ratings).length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Category Ratings</p>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(selectedReview.category_ratings).map(([cat, score]) => (
                    <div key={cat} className="flex items-center justify-between px-3 py-2 rounded-lg border border-gray-200 text-xs">
                      <span className="text-gray-700 truncate">{cat}</span>
                      <span className="font-bold text-gray-900">{score}/5</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Custom Template Answers */}
            {selectedReview.custom_answers && Object.keys(selectedReview.custom_answers).length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Additional Answers</p>
                <div className="space-y-1.5">
                  {Object.entries(selectedReview.custom_answers).map(([key, val]) => (
                    <div key={key} className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                      <span className="font-semibold text-gray-600 capitalize">{key.replace(/_/g, ' ')}:</span>{' '}
                      <span className="text-gray-900">{typeof val === 'boolean' ? (val ? 'Yes' : 'No') : String(val)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Detected Issues */}
            {extractReviewIssues(selectedReview).length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-red-600">Detected Issues</p>
                <div className="flex flex-wrap gap-1.5">
                  {extractReviewIssues(selectedReview).map((issue) => (
                    <Badge key={issue} variant="danger">
                      {issue}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Email Delivery Error + Retry */}
            {isEmailFailed(selectedReview) && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 space-y-2">
                <p className="text-xs font-semibold text-red-800">
                  Email Delivery Failed: {selectedReview.email_error || 'Could not deliver reply email.'}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  loading={retryingId === selectedReview.id}
                  onClick={() => handleRetryEmail(selectedReview)}
                  className="gap-1.5 text-xs bg-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Retry Email Delivery
                </Button>
              </div>
            )}

            {/* Owner Reply Editor */}
            <div className="space-y-3 pt-4 border-t border-gray-200">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-900">Your Response</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleSuggestReply(selectedReview)}
                  loading={aiBusyId === selectedReview.id}
                  className="gap-1.5 text-xs"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Draft with AI
                </Button>
              </div>
              <p className="text-[11px] text-gray-500">
                Your actual written response above is sent directly to the customer&apos;s email via Resend.
              </p>
              <textarea
                rows={4}
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                placeholder="Write a warm, specific reply to this customer..."
                className="w-full px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  loading={busyId === selectedReview.id}
                  onClick={() => handleSaveReply(selectedReview, false)}
                >
                  Save &amp; Send Email
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyId === selectedReview.id}
                  onClick={() => handleSaveReply(selectedReview, true)}
                >
                  Save, Email &amp; Resolve
                </Button>
                {selectedReview.status !== 'resolved' ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleSetStatus(selectedReview, 'resolved')}
                  >
                    Mark Resolved
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleSetStatus(selectedReview, selectedReview.owner_reply ? 'replied' : 'new')}
                  >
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

export default function ReviewsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <ReviewsContent />
    </Suspense>
  );
}
