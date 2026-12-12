import React from 'react';
import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { ReviewForm, type ActiveFormConfig } from '@/components/reviews/review-form';
import { getTemplate } from '@/lib/templates';
import { getDefaultPresetForNiche, normalizeNiche } from '@/lib/niche-templates';
import { MessageSquareHeart, Globe, Utensils, Sparkles, HeartHandshake, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import type { TemplateQuestion } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ c?: string }>;
}

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return {
    title: `Share Your Feedback (${slug}) — Feedback360`,
    description: `Submit your feedback and review.`,
  };
}

export default async function PublicReviewPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { c: collectionSlug } = await searchParams;

  if (!slug) notFound();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white p-6 rounded-xl border border-gray-200 text-center">
          <h2 className="text-lg font-semibold text-gray-900">Configuration Required</h2>
          <p className="text-sm text-gray-500 mt-2">
            The application database connection is not configured yet. Please check environment variables.
          </p>
        </div>
      </div>
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  // Fetch safe public business columns (never exposes owner_id, contact_email, keys)
  let business: {
    id: string;
    name: string;
    description: string | null;
    website: string | null;
    industry?: string | null;
    niche?: string | null;
    logo_url?: string | null;
    privacy_notice?: string | null;
    active_template_id?: string | null;
    review_template?: string | null;
  } | null = null;

  const fullRes = await supabase
    .from('businesses')
    .select('id, name, description, website, industry, niche, logo_url, privacy_notice, active_template_id, review_template')
    .eq('slug', slug)
    .maybeSingle();

  if (!fullRes.error && fullRes.data) {
    business = fullRes.data;
  } else {
    const fallbackRes = await supabase
      .from('businesses')
      .select('id, name, description, website, industry, review_template')
      .eq('slug', slug)
      .maybeSingle();

    if (fallbackRes.error || !fallbackRes.data) {
      notFound();
    }
    business = fallbackRes.data;
  }

  let templateId = business.review_template || 'default';
  let cleanDescription = business.description || '';
  const templateTagMatch = cleanDescription.match(/\[template:([a-z]+)\]/i);
  if (templateTagMatch) {
    templateId = templateTagMatch[1];
    cleanDescription = cleanDescription.replace(/\[template:[a-z]+\]/gi, '').trim();
  }

  // Load niche default preset as guaranteed baseline
  const preset = getDefaultPresetForNiche(business.niche || business.industry);
  let formConfig: ActiveFormConfig = {
    ratingCategories: preset.ratingCategories,
    questions: preset.questions,
    includeRecommend: preset.includeRecommend,
    privacyNotice: business.privacy_notice || preset.privacyNotice,
  };

  // If ?c=<collectionSlug> is supplied, load that collection's snapshot
  if (collectionSlug) {
    const { data: collection } = await supabase
      .from('review_collections')
      .select('id, name, description, template_id, template_snapshot, visual_theme, is_active')
      .eq('slug', collectionSlug)
      .eq('business_id', business.id)
      .eq('is_active', true)
      .maybeSingle();

    if (collection) {
      if (collection.visual_theme) templateId = collection.visual_theme;
      if (collection.description) cleanDescription = collection.description;
      const snap = collection.template_snapshot as {
        rating_categories?: string[];
        questions?: TemplateQuestion[];
        include_recommend?: boolean;
        privacy_notice?: string;
      } | null;

      if (snap) {
        formConfig = {
          templateId: collection.template_id,
          collectionId: collection.id,
          ratingCategories: Array.isArray(snap.rating_categories) ? snap.rating_categories : preset.ratingCategories,
          questions: Array.isArray(snap.questions) ? snap.questions : preset.questions,
          includeRecommend: snap.include_recommend !== false,
          privacyNotice: snap.privacy_notice || business.privacy_notice || preset.privacyNotice,
        };
      } else {
        formConfig.collectionId = collection.id;
      }
    }
  } else if (business.active_template_id) {
    // Load business's active saved template
    const { data: activeTpl } = await supabase
      .from('review_templates')
      .select('id, visual_theme, rating_categories, questions, include_recommend, privacy_notice')
      .eq('id', business.active_template_id)
      .eq('business_id', business.id)
      .maybeSingle();

    if (activeTpl) {
      templateId = activeTpl.visual_theme || templateId;
      formConfig = {
        templateId: activeTpl.id,
        ratingCategories: Array.isArray(activeTpl.rating_categories) ? activeTpl.rating_categories : preset.ratingCategories,
        questions: Array.isArray(activeTpl.questions) ? (activeTpl.questions as TemplateQuestion[]) : preset.questions,
        includeRecommend: activeTpl.include_recommend !== false,
        privacyNotice: activeTpl.privacy_notice || business.privacy_notice || preset.privacyNotice,
      };
    }
  }

  const template = getTemplate(templateId);
  const styles = template.styles;
  const niche = normalizeNiche(business.niche || business.industry);

  const getHeaderIcon = () => {
    if (template.id === 'warm' || niche === 'restaurant') return <Utensils className="h-6 w-6" />;
    if (template.id === 'dark') return <Sparkles className="h-6 w-6" />;
    if (template.id === 'vibrant' || niche === 'healthcare') return <HeartHandshake className="h-6 w-6" />;
    if (template.id === 'minimal') return <ShieldCheck className="h-6 w-6" />;
    return <MessageSquareHeart className="h-6 w-6" />;
  };

  return (
    <div className={cn('flex flex-col justify-between py-10 px-4 sm:px-6 transition-colors', styles.pageWrapper)}>
      <div className="max-w-xl w-full mx-auto space-y-6">
        <div className="text-center space-y-2 pt-2">
          {business.logo_url ? (
            <img
              src={business.logo_url}
              alt={business.name}
              className="h-14 w-14 mx-auto rounded-2xl object-cover border border-gray-200 shadow-sm mb-2"
            />
          ) : (
            <div
              className={cn(
                'inline-flex items-center justify-center h-14 w-14 rounded-2xl mb-2',
                styles.headerIconWrapper
              )}
            >
              {getHeaderIcon()}
            </div>
          )}
          <h1 className={cn('text-2xl sm:text-3xl font-extrabold tracking-tight', styles.titleClass)}>
            {business.name}
          </h1>
          <p className={cn('text-sm max-w-md mx-auto leading-relaxed', styles.descClass)}>
            {cleanDescription || 'We value your feedback! Tell us about your experience to help us improve.'}
          </p>
          {business.website && (
            <div className="pt-1">
              <a
                href={business.website}
                target="_blank"
                rel="noopener noreferrer"
                className={cn('text-xs font-medium inline-flex items-center gap-1', styles.websiteLink)}
              >
                <Globe className="h-3 w-3" />
                {business.website.replace(/^https?:\/\//, '')}
              </a>
            </div>
          )}
        </div>

        <div className={styles.cardWrapper}>
          <ReviewForm
            businessId={business.id}
            businessName={business.name}
            templateId={template.id}
            formConfig={formConfig}
          />
        </div>
      </div>

      <footer className={cn('text-center py-6 text-xs transition-colors', styles.footerClass)}>
        Powered by <span className="font-semibold opacity-90">Feedback360</span> — Customer Experience Intelligence
      </footer>
    </div>
  );
}
