
import React from 'react';
import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { ReviewForm } from '@/components/reviews/review-form';
import { getTemplate } from '@/lib/templates';
import {
  MessageSquareHeart,
  Globe,
  Utensils,
  Sparkles,
  HeartHandshake,
  ShieldCheck,
} from 'lucide-react';
import type { Metadata } from 'next';
import { cn } from '@/lib/utils';

interface Props {
  params: Promise<{
    slug: string;
  }>;
}

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: Props): Promise<Metadata> {
  const { slug } = await params;

  return {
    title: `Leave Feedback — Feedback360`,
    description: `Submit your feedback and review.`,
  };
}

export default async function PublicReviewPage({ params }: Props) {
  const { slug } = await params;

  if (!slug) {
    notFound();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white p-6 rounded-xl border border-gray-200 text-center">
          <h2 className="text-lg font-semibold text-gray-900">
            Configuration Required
          </h2>
          <p className="text-sm text-gray-500 mt-2">
            The application database connection is not configured yet.
            Please check environment variables.
          </p>
        </div>
      </div>
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  // Fetch business
  let business: {
    id: string;
    name: string;
    description: string | null;
    website: string | null;
    review_template?: string | null;
  } | null = null;

  const res = await supabase
    .from('businesses')
    .select('id, name, description, website, review_template')
    .eq('slug', slug)
    .maybeSingle();

  if (!res.error && res.data) {
    business = res.data;
  }

  // Fallback for databases without review_template
  if (!business) {
    const fallbackRes = await supabase
      .from('businesses')
      .select('id, name, description, website')
      .eq('slug', slug)
      .maybeSingle();

    if (fallbackRes.error || !fallbackRes.data) {
      console.error('Business lookup error:', res.error, fallbackRes.error);
      notFound();
    }

    business = fallbackRes.data;
  }

  // Fetch reviews with public business responses
  const {
    data: publicReviews,
    error: reviewsError,
  } = await supabase
    .from('reviews')
    .select(`
      id,
      customer_name,
      rating,
      comment,
      owner_reply,
      replied_at,
      created_at
    `)
    .eq('business_id', business.id)
    .not('owner_reply', 'is', null)
    .not('replied_at', 'is', null)
    .order('replied_at', { ascending: false })
    .limit(20);

  if (reviewsError) {
   console.error('Public reviews fetch error:', {
     message: reviewsError.message,
     code: reviewsError.code,
     details: reviewsError.details,
     hint: reviewsError.hint,
  });
  }

  // Determine template
  let templateId = business.review_template || 'default';
  let cleanDescription = business.description || '';

  const templateTagMatch = cleanDescription.match(
    /\[template:([a-z]+)\]/i
  );

  if (templateTagMatch) {
    templateId = templateTagMatch[1];

    cleanDescription = cleanDescription
      .replace(/\[template:[a-z]+\]/gi, '')
      .trim();
  }

  const template = getTemplate(templateId);
  const styles = template.styles;

  const getHeaderIcon = () => {
    switch (template.id) {
      case 'warm':
        return <Utensils className="h-6 w-6" />;

      case 'dark':
        return <Sparkles className="h-6 w-6" />;

      case 'vibrant':
        return <HeartHandshake className="h-6 w-6" />;

      case 'minimal':
        return <ShieldCheck className="h-6 w-6" />;

      default:
        return <MessageSquareHeart className="h-6 w-6" />;
    }
  };

  return (
    <div
      className={cn(
        'flex flex-col justify-between py-10 px-4 sm:px-6 transition-colors',
        styles.pageWrapper
      )}
    >
      <div className="max-w-xl w-full mx-auto space-y-6">

        {/* Business Header */}
        <div className="text-center space-y-2 pt-2">
          <div
            className={cn(
              'inline-flex items-center justify-center h-14 w-14 rounded-2xl mb-2 transition-transform hover:scale-105',
              styles.headerIconWrapper
            )}
          >
            {getHeaderIcon()}
          </div>

          <h1
            className={cn(
              'text-2xl sm:text-3xl font-extrabold tracking-tight',
              styles.titleClass
            )}
          >
            {business.name}
          </h1>

          {cleanDescription ? (
            <p
              className={cn(
                'text-sm max-w-md mx-auto leading-relaxed',
                styles.descClass
              )}
            >
              {cleanDescription}
            </p>
          ) : (
            <p
              className={cn(
                'text-sm max-w-md mx-auto',
                styles.descClass
              )}
            >
              {template.id === 'warm'
                ? 'Thank you for dining with us! Please share your experience.'
                : 'We value your feedback! Tell us about your experience to help us improve.'}
            </p>
          )}

          {business.website && (
            <div className="pt-1">
              <a
                href={business.website}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  'text-xs font-medium inline-flex items-center gap-1',
                  styles.websiteLink
                )}
              >
                <Globe className="h-3 w-3" />
                {business.website.replace(/^https?:\/\//, '')}
              </a>
            </div>
          )}
        </div>

        {/* Review Form */}
        <div className={styles.cardWrapper}>
          <ReviewForm
            businessId={business.id}
            businessName={business.name}
            templateId={template.id}
          />
        </div>

        {/* Public Reviews and Owner Responses */}
        <section className="space-y-4 pt-6">
          <div className="text-center">
            <h2
              className={cn(
                'text-xl font-bold',
                styles.titleClass
              )}
            >
              Customer Reviews & Responses
            </h2>

            <p
              className={cn(
                'text-sm mt-1',
                styles.descClass
              )}
            >
              See what customers shared and how we responded.
            </p>
          </div>

          {!publicReviews || publicReviews.length === 0 ? (
            <div
              className={cn(
                'text-center p-6 rounded-xl border',
                styles.cardWrapper
              )}
            >
              <MessageSquareHeart className="h-8 w-8 mx-auto mb-2 opacity-50" />

              <p className={cn('text-sm', styles.descClass)}>
                No business responses yet. Be the first to share your feedback!
              </p>
            </div>
          ) : (
            publicReviews.map((review) => (
              <div
                key={review.id}
                className={cn(
                  'rounded-xl border p-4 space-y-3',
                  styles.cardWrapper
                )}
              >
                {/* Customer Review */}
                <div>
                  <div className="flex justify-between items-center gap-2">
                    <span
                      className={cn(
                        'font-semibold text-sm',
                        styles.titleClass
                      )}
                    >
                      {review.customer_name || 'Anonymous Customer'}
                    </span>

                    <span className="text-xs text-gray-500">
                      {new Date(review.created_at).toLocaleDateString()}
                    </span>
                  </div>

                  <div
                    className="text-amber-500 mt-1"
                    aria-label={`${review.rating} out of 5 stars`}
                  >
                    {'★'.repeat(review.rating)}
                    {'☆'.repeat(5 - review.rating)}
                  </div>

                  <p
                    className={cn(
                      'text-sm mt-2 whitespace-pre-wrap',
                      styles.descClass
                    )}
                  >
                    {review.comment}
                  </p>
                </div>

                {/* Business Reply */}
                <div className="rounded-lg bg-indigo-50 border border-indigo-100 p-3">
                  <p className="text-xs font-bold text-indigo-700 mb-2">
                    <span className="inline-flex items-center gap-1">
                      <MessageSquareHeart className="h-3.5 w-3.5" />
                      Business Response
                    </span>
                  </p>

                  <p className="text-sm text-gray-800 whitespace-pre-wrap">
                    {review.owner_reply}
                  </p>

                  {review.replied_at && (
                    <p className="text-xs text-gray-500 mt-2">
                      Responded on{' '}
                      {new Date(review.replied_at).toLocaleDateString()}
                    </p>
                  )}
                </div>
              </div>
            ))
          )}
        </section>
      </div>

      {/* Footer */}
      <footer
        className={cn(
          'text-center py-6 text-xs transition-colors',
          styles.footerClass
        )}
      >
        Powered by{' '}
        <span className="font-semibold opacity-90">
          Feedback360
        </span>{' '}
        — Customer Experience Intelligence
      </footer>
    </div>
  );
}
