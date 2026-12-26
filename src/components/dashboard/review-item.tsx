'use client';

import React from 'react';
import type { Review } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { timeAgo } from '@/lib/utils';
import { getEffectiveSentiment, needsAttention } from '@/lib/analytics';
import { Star, User } from 'lucide-react';

interface ReviewItemProps {
  review: Review;
  compact?: boolean;
}

export function ReviewItem({ review, compact = false }: ReviewItemProps) {
  const sentiment = getEffectiveSentiment(review);
  const badgeVariant =
    sentiment === 'positive' ? 'success' : sentiment === 'negative' ? 'danger' : 'warning';
  const alert = needsAttention(review);

  return (
    <div
      className={`py-4 border-b border-gray-100 last:border-b-0 ${
        alert ? 'border-l-2 border-l-red-500 pl-3 -ml-3 bg-red-50/25' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 shrink-0">
            <User className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-gray-900">
              {review.customer_name || 'Anonymous Customer'}
            </h4>
            <div className="flex items-center gap-1.5 mt-0.5">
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
              <span className="text-xs text-gray-400">•</span>
              <span className="text-xs text-gray-400">{timeAgo(review.created_at)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Badge variant={badgeVariant} className="capitalize">
            {sentiment}
          </Badge>
          {review.owner_reply && review.status !== 'resolved' && (
            <Badge variant="info" className="text-[10px]">
              Replied
            </Badge>
          )}
          {review.status === 'resolved' && (
            <Badge variant="success" className="text-[10px]">
              Resolved
            </Badge>
          )}
        </div>
      </div>

      <p
        className={`mt-2.5 text-sm text-gray-600 leading-relaxed ${
          compact ? 'line-clamp-2' : ''
        }`}
      >
        {review.comment}
      </p>
    </div>
  );
}
