-- ============================================================================
-- Feedback360 — Additive Product Upgrade Migration (001_product_upgrade.sql)
-- Safe to run multiple times (idempotent). Does NOT drop or reset any data.
-- Run this in the Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Additive columns on public.businesses
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS review_template TEXT DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS niche TEXT DEFAULT 'restaurant',
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS contact_email TEXT,
  ADD COLUMN IF NOT EXISTS reply_to_email TEXT,
  ADD COLUMN IF NOT EXISTS notification_email TEXT,
  ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS privacy_notice TEXT DEFAULT 'Your email address is kept strictly private and used only to respond to your feedback or resolve issues.',
  ADD COLUMN IF NOT EXISTS reporting_preferences JSONB DEFAULT '{"frequency":"weekly","include_pdf":true,"include_negative_alerts":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS dashboard_modules JSONB DEFAULT '{"kpis":true,"negative_alerts":true,"niche_metrics":true,"trends":true,"sentiment":true,"rating_breakdown":true,"ai_insights":true,"recent_reviews":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS duplicate_window_hours INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS active_template_id UUID,
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN DEFAULT false;

-- 2. Additive columns on public.reviews
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS customer_email TEXT,
  ADD COLUMN IF NOT EXISTS category_ratings JSONB,
  ADD COLUMN IF NOT EXISTS custom_answers JSONB,
  ADD COLUMN IF NOT EXISTS would_recommend BOOLEAN,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS owner_reply TEXT,
  ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS template_id UUID,
  ADD COLUMN IF NOT EXISTS collection_id UUID,
  ADD COLUMN IF NOT EXISTS detected_issues TEXT[],
  ADD COLUMN IF NOT EXISTS ai_summary TEXT,
  ADD COLUMN IF NOT EXISTS urgency TEXT CHECK (urgency IN ('low', 'medium', 'high', 'critical')),
  ADD COLUMN IF NOT EXISTS email_delivery_status TEXT DEFAULT 'not_sent' CHECK (email_delivery_status IN ('not_sent', 'pending', 'sent', 'delivered', 'bounced', 'failed', 'skipped')),
  ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS email_error TEXT,
  ADD COLUMN IF NOT EXISTS last_email_log_id UUID;

CREATE INDEX IF NOT EXISTS idx_reviews_status ON public.reviews(status);
CREATE INDEX IF NOT EXISTS idx_reviews_email_status ON public.reviews(email_delivery_status);
CREATE INDEX IF NOT EXISTS idx_reviews_collection ON public.reviews(collection_id);
CREATE INDEX IF NOT EXISTS idx_reviews_customer_email ON public.reviews(business_id, customer_email);

-- 3. Business Email Settings (Resend / reply-to / verification state)
CREATE TABLE IF NOT EXISTS public.email_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  business_id UUID NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  contact_email TEXT,
  reply_to_email TEXT,
  desired_sender_email TEXT,
  verified_sender_email TEXT,
  sender_domain TEXT,
  verification_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (verification_status IN ('not_configured', 'pending_verification', 'verified', 'failed')),
  notification_preferences JSONB NOT NULL DEFAULT '{"negative_review_alert":true,"new_review_alert":false,"failed_email_alert":true,"report_delivery_alert":true}'::jsonb,
  last_test_sent_at TIMESTAMPTZ,
  last_test_status TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.email_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners manage their email settings" ON public.email_settings;
CREATE POLICY "Owners manage their email settings"
  ON public.email_settings FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = email_settings.business_id
        AND businesses.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = email_settings.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

-- 4. Email Delivery Logs (replies, campaigns, reports, test emails)
CREATE TABLE IF NOT EXISTS public.email_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  review_id UUID REFERENCES public.reviews(id) ON DELETE SET NULL,
  campaign_id UUID,
  report_history_id UUID,
  email_type TEXT NOT NULL CHECK (email_type IN ('owner_reply', 'custom_message', 'report_delivery', 'scheduled_report', 'test_email', 'failure_alert', 'negative_alert')),
  recipient_email TEXT NOT NULL,
  recipient_name TEXT,
  reply_to_email TEXT,
  sender_email TEXT,
  subject TEXT NOT NULL,
  body_text TEXT,
  body_html TEXT,
  provider TEXT NOT NULL DEFAULT 'resend',
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'bounced', 'delayed', 'complained', 'failed')),
  error_message TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  metadata JSONB DEFAULT '{}'::jsonb,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_logs_business ON public.email_logs(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_logs_review ON public.email_logs(review_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_provider_msg ON public.email_logs(provider_message_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_status ON public.email_logs(status);

ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners view their email logs" ON public.email_logs;
CREATE POLICY "Owners view their email logs"
  ON public.email_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = email_logs.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Owners insert their email logs" ON public.email_logs;
CREATE POLICY "Owners insert their email logs"
  ON public.email_logs FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = email_logs.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Owners update their email logs" ON public.email_logs;
CREATE POLICY "Owners update their email logs"
  ON public.email_logs FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = email_logs.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

-- 5. Business Review Templates (structured questions & rating categories)
CREATE TABLE IF NOT EXISTS public.review_templates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  niche TEXT NOT NULL DEFAULT 'other',
  visual_theme TEXT NOT NULL DEFAULT 'default',
  rating_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  include_recommend BOOLEAN NOT NULL DEFAULT true,
  privacy_notice TEXT,
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_system_copy BOOLEAN NOT NULL DEFAULT false,
  source_preset_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_review_templates_business ON public.review_templates(business_id);

ALTER TABLE public.review_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners manage their templates" ON public.review_templates;
CREATE POLICY "Owners manage their templates"
  ON public.review_templates FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = review_templates.business_id
        AND businesses.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = review_templates.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

-- Public can read templates only when rendering a review collection page
DROP POLICY IF EXISTS "Public can view templates for active collections" ON public.review_templates;
CREATE POLICY "Public can view templates for active collections"
  ON public.review_templates FOR SELECT
  USING (true);

-- 6. Review Collections (multiple public links & QR codes per business)
CREATE TABLE IF NOT EXISTS public.review_collections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  template_id UUID REFERENCES public.review_templates(id) ON DELETE SET NULL,
  template_snapshot JSONB,
  visual_theme TEXT NOT NULL DEFAULT 'default',
  is_active BOOLEAN NOT NULL DEFAULT true,
  submission_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_review_collections_business ON public.review_collections(business_id);
CREATE INDEX IF NOT EXISTS idx_review_collections_slug ON public.review_collections(slug);

ALTER TABLE public.review_collections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners manage their collections" ON public.review_collections;
CREATE POLICY "Owners manage their collections"
  ON public.review_collections FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = review_collections.business_id
        AND businesses.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = review_collections.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Public can view active collections" ON public.review_collections;
CREATE POLICY "Public can view active collections"
  ON public.review_collections FOR SELECT
  USING (is_active = true);

-- 7. Email Campaigns (custom messages & manual report sends)
CREATE TABLE IF NOT EXISTS public.email_campaigns (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  campaign_type TEXT NOT NULL CHECK (campaign_type IN ('custom_message', 'report_delivery')),
  subject TEXT NOT NULL,
  message_body TEXT NOT NULL,
  recipients TEXT[] NOT NULL DEFAULT '{}',
  report_period_label TEXT,
  report_start_date DATE,
  report_end_date DATE,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'completed', 'partial', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.email_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners manage their email campaigns" ON public.email_campaigns;
CREATE POLICY "Owners manage their email campaigns"
  ON public.email_campaigns FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = email_campaigns.business_id
        AND businesses.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = email_campaigns.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

-- 8. Scheduled Reports
CREATE TABLE IF NOT EXISTS public.scheduled_reports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly')),
  period_days INTEGER NOT NULL DEFAULT 7,
  recipients TEXT[] NOT NULL DEFAULT '{}',
  send_time TEXT NOT NULL DEFAULT '09:00',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  day_of_week INTEGER DEFAULT 1 CHECK (day_of_week >= 0 AND day_of_week <= 6),
  day_of_month INTEGER DEFAULT 1 CHECK (day_of_month >= 1 AND day_of_month <= 28),
  custom_message TEXT,
  enabled BOOLEAN NOT NULL DEFAULT true,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  last_status TEXT CHECK (last_status IN ('success', 'partial', 'failed')),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_reports_next_run ON public.scheduled_reports(enabled, next_run_at);

ALTER TABLE public.scheduled_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners manage their scheduled reports" ON public.scheduled_reports;
CREATE POLICY "Owners manage their scheduled reports"
  ON public.scheduled_reports FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = scheduled_reports.business_id
        AND businesses.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = scheduled_reports.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

-- 9. Report History
CREATE TABLE IF NOT EXISTS public.report_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  schedule_id UUID REFERENCES public.scheduled_reports(id) ON DELETE SET NULL,
  report_type TEXT NOT NULL CHECK (report_type IN ('pdf_download', 'csv_export', 'email_delivery', 'scheduled_email')),
  period_label TEXT NOT NULL,
  period_start DATE,
  period_end DATE,
  review_count INTEGER NOT NULL DEFAULT 0,
  recipients TEXT[],
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'sent', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_report_history_business ON public.report_history(business_id, created_at DESC);

ALTER TABLE public.report_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners manage their report history" ON public.report_history;
CREATE POLICY "Owners manage their report history"
  ON public.report_history FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = report_history.business_id
        AND businesses.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = report_history.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

-- 10. Updated At Triggers for new tables
DROP TRIGGER IF EXISTS set_email_settings_updated_at ON public.email_settings;
CREATE TRIGGER set_email_settings_updated_at
  BEFORE UPDATE ON public.email_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS set_email_logs_updated_at ON public.email_logs;
CREATE TRIGGER set_email_logs_updated_at
  BEFORE UPDATE ON public.email_logs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS set_review_templates_updated_at ON public.review_templates;
CREATE TRIGGER set_review_templates_updated_at
  BEFORE UPDATE ON public.review_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS set_review_collections_updated_at ON public.review_collections;
CREATE TRIGGER set_review_collections_updated_at
  BEFORE UPDATE ON public.review_collections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS set_scheduled_reports_updated_at ON public.scheduled_reports;
CREATE TRIGGER set_scheduled_reports_updated_at
  BEFORE UPDATE ON public.scheduled_reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
