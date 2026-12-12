// Shared analytics utilities — combines AI sentiment & star ratings intelligently,
// detects repeat complaints, and aggregates niche-specific category ratings.

import type { Review, SentimentType } from '@/lib/types';

/**
 * Determine effective sentiment using AI sentiment FIRST, and rating only as a fallback.
 * Never classifies a 4-5 star review as negative purely because it mentions a minor issue.
 */
export function getEffectiveSentiment(review: Pick<Review, 'rating' | 'sentiment'>): SentimentType {
  if (review.sentiment === 'positive' || review.sentiment === 'neutral' || review.sentiment === 'negative') {
    return review.sentiment;
  }
  if (review.rating >= 4) return 'positive';
  if (review.rating === 3) return 'neutral';
  return 'negative';
}

export function isNegativeReview(review: Pick<Review, 'rating' | 'sentiment'>): boolean {
  const s = getEffectiveSentiment(review);
  return s === 'negative' || review.rating <= 2;
}

export function isUnresolvedReview(review: Pick<Review, 'status'>): boolean {
  return (review.status ?? 'new') !== 'resolved';
}

export function isReplyPending(review: Pick<Review, 'owner_reply' | 'status'>): boolean {
  return !review.owner_reply && (review.status ?? 'new') !== 'resolved';
}

export function isEmailFailed(review: Pick<Review, 'email_delivery_status'>): boolean {
  return review.email_delivery_status === 'failed' || review.email_delivery_status === 'bounced';
}

export function needsAttention(review: Pick<Review, 'rating' | 'sentiment' | 'status'>): boolean {
  return isNegativeReview(review) && isUnresolvedReview(review);
}

const ISSUE_KEYWORDS: Record<string, string[]> = {
  'Waiting Time': ['wait', 'slow', 'late', 'delay', 'long time', 'hour', 'forever', 'queue'],
  'Staff Behaviour': ['rude', 'unfriendly', 'staff', 'waiter', 'cashier', 'service', 'attitude', 'ignored'],
  'Cleanliness': ['dirty', 'unclean', 'smell', 'stain', 'hygiene', 'messy', 'trash', 'dust'],
  'Food Quality': ['cold food', 'stale', 'tasteless', 'overcooked', 'undercooked', 'food', 'burnt', 'salty'],
  'Pricing / Value': ['expensive', 'overpriced', 'price', 'cost', 'not worth', 'charge', 'bill', 'fee'],
  'Parking': ['parking', 'park', 'valet', 'space'],
  'Room / Comfort': ['noisy', 'noise', 'bed', 'ac ', 'air conditioning', 'wifi', 'wi-fi', 'room', 'hot water'],
  'Delivery / Packaging': ['delivery', 'package', 'damaged', 'broken', 'missing item', 'wrong order', 'shipping'],
  'Product Quality': ['defect', 'poor quality', 'cheap', 'broke', 'faulty', 'product', 'size'],
  'Communication': ['communication', 'no response', 'confusing', 'unclear', 'unanswered', 'email', 'phone'],
  'Appointment / Booking': ['appointment', 'booking', 'cancelled', 'reschedule', 'schedule'],
};

/**
 * Extract concrete issue tags from a review (prefers AI-detected issues if stored).
 */
export function extractReviewIssues(review: Review): string[] {
  if (Array.isArray(review.detected_issues) && review.detected_issues.length > 0) {
    return review.detected_issues;
  }

  const found: string[] = [];
  const lower = (review.comment || '').toLowerCase();

  // Check negative keyword mentions only for negative/neutral or low-rated reviews,
  // or low category ratings (<=2)
  const shouldScanText = review.rating <= 3 || getEffectiveSentiment(review) !== 'positive';
  if (shouldScanText) {
    for (const [issue, words] of Object.entries(ISSUE_KEYWORDS)) {
      if (words.some((w) => lower.includes(w))) {
        found.push(issue);
      }
    }
  }

  if (review.category_ratings && typeof review.category_ratings === 'object') {
    for (const [cat, score] of Object.entries(review.category_ratings)) {
      if (typeof score === 'number' && score <= 2 && !found.includes(cat)) {
        found.push(cat);
      }
    }
  }

  return found;
}

export interface CategoryAggregate {
  category: string;
  average: number;
  count: number;
  lowCount: number;
}

export function aggregateCategoryRatings(reviews: Review[]): CategoryAggregate[] {
  const map: Record<string, { sum: number; count: number; lowCount: number }> = {};

  for (const r of reviews) {
    if (!r.category_ratings || typeof r.category_ratings !== 'object') continue;
    for (const [rawKey, val] of Object.entries(r.category_ratings)) {
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;
      const key = rawKey.trim();
      if (!map[key]) map[key] = { sum: 0, count: 0, lowCount: 0 };
      map[key].sum += val;
      map[key].count += 1;
      if (val <= 2) map[key].lowCount += 1;
    }
  }

  return Object.entries(map)
    .map(([category, agg]) => ({
      category,
      average: Number((agg.sum / agg.count).toFixed(2)),
      count: agg.count,
      lowCount: agg.lowCount,
    }))
    .sort((a, b) => b.count - a.count);
}

export interface RepeatedIssueSummary {
  issue: string;
  count: number;
  reviewIds: string[];
  unresolvedCount: number;
}

export function detectRepeatedComplaints(reviews: Review[]): RepeatedIssueSummary[] {
  const map: Record<string, { count: number; reviewIds: string[]; unresolvedCount: number }> = {};

  for (const r of reviews) {
    if (!isNegativeReview(r) && r.rating > 3) continue;
    const issues = extractReviewIssues(r);
    for (const issue of issues) {
      if (!map[issue]) map[issue] = { count: 0, reviewIds: [], unresolvedCount: 0 };
      map[issue].count += 1;
      map[issue].reviewIds.push(r.id);
      if (isUnresolvedReview(r)) map[issue].unresolvedCount += 1;
    }
  }

  return Object.entries(map)
    .map(([issue, data]) => ({ issue, ...data }))
    .sort((a, b) => b.count - a.count);
}

export function computeReviewSummaryStats(reviews: Review[]) {
  const total = reviews.length;
  const averageRating = total > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / total : 0;

  let positive = 0;
  let neutral = 0;
  let negative = 0;
  let unresolved = 0;
  let replyPending = 0;
  let replied = 0;
  let emailFailed = 0;

  for (const r of reviews) {
    const s = getEffectiveSentiment(r);
    if (s === 'positive') positive++;
    else if (s === 'neutral') neutral++;
    else negative++;

    if (isUnresolvedReview(r)) unresolved++;
    if (isReplyPending(r)) replyPending++;
    if (r.owner_reply) replied++;
    if (isEmailFailed(r)) emailFailed++;
  }

  return {
    total,
    averageRating,
    positive,
    neutral,
    negative,
    positivePercent: total > 0 ? Math.round((positive / total) * 100) : 0,
    neutralPercent: total > 0 ? Math.round((neutral / total) * 100) : 0,
    negativePercent: total > 0 ? Math.round((negative / total) * 100) : 0,
    unresolved,
    replyPending,
    replied,
    emailFailed,
  };
}
