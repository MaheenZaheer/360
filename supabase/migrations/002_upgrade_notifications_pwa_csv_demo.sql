-- ============================================================================
-- Feedback360 — Additive Product Upgrade Migration (002_upgrade_notifications_pwa_csv_demo.sql)
-- Safe to run multiple times (idempotent). Does NOT drop, truncate, or reset any data.
-- Run this in the Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Additive columns on public.businesses
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

-- 2. Additive columns on public.reviews
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS import_batch_id UUID,
  ADD COLUMN IF NOT EXISTS source_hash TEXT,
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_reviews_import_batch ON public.reviews(import_batch_id);
CREATE INDEX IF NOT EXISTS idx_reviews_source_hash ON public.reviews(business_id, source_hash);

-- 3. In-App Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  review_id UUID REFERENCES public.reviews(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('new_review', 'negative_review', 'ai_complaint', 'csv_import', 'system')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT DEFAULT '/dashboard',
  is_read BOOLEAN NOT NULL DEFAULT false,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_business ON public.notifications(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.notifications(business_id, is_read);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners view their notifications" ON public.notifications;
CREATE POLICY "Owners view their notifications"
  ON public.notifications FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = notifications.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Owners insert their notifications" ON public.notifications;
CREATE POLICY "Owners insert their notifications"
  ON public.notifications FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = notifications.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Owners update their notifications" ON public.notifications;
CREATE POLICY "Owners update their notifications"
  ON public.notifications FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = notifications.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Owners delete their notifications" ON public.notifications;
CREATE POLICY "Owners delete their notifications"
  ON public.notifications FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = notifications.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

-- Trigger to auto-create an in-app notification on new non-CSV, non-demo customer reviews
CREATE OR REPLACE FUNCTION public.handle_new_review_notification()
RETURNS TRIGGER AS $$
DECLARE
  is_low BOOLEAN;
  notif_type TEXT;
  notif_title TEXT;
  notif_msg TEXT;
BEGIN
  IF COALESCE(NEW.is_demo, false) = true OR COALESCE(NEW.source, '') = 'csv_import' THEN
    RETURN NEW;
  END IF;

  is_low := (NEW.rating <= 2 OR COALESCE(NEW.sentiment, '') = 'negative');
  notif_type := CASE WHEN is_low THEN 'negative_review' ELSE 'new_review' END;
  notif_title := CASE
    WHEN is_low THEN format('Negative Review Alert (%s★)', NEW.rating)
    ELSE format('New %s★ Customer Review', NEW.rating)
  END;
  notif_msg := format(
    '%s left feedback: "%s"',
    COALESCE(NULLIF(TRIM(NEW.customer_name), ''), 'A customer'),
    LEFT(COALESCE(NEW.comment, ''), 120)
  );

  INSERT INTO public.notifications (business_id, review_id, type, title, message, link)
  VALUES (
    NEW.business_id,
    NEW.id,
    notif_type,
    notif_title,
    notif_msg,
    '/reviews?open=' || NEW.id::text
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_review_created_notify ON public.reviews;
CREATE TRIGGER on_review_created_notify
  AFTER INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_review_notification();

-- 4. Web Push Subscriptions Table (VAPID)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subs_business ON public.push_subscriptions(business_id);
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON public.push_subscriptions(user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage their own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users manage their own push subscriptions"
  ON public.push_subscriptions FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = push_subscriptions.business_id
        AND businesses.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = push_subscriptions.business_id
        AND businesses.owner_id = auth.uid()
    )
  );

-- 5. CSV Import History Table
CREATE TABLE IF NOT EXISTS public.csv_imports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  imported_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  mapping_mode TEXT NOT NULL DEFAULT 'manual' CHECK (mapping_mode IN ('ai', 'manual', 'deterministic')),
  column_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_csv_imports_business ON public.csv_imports(business_id, created_at DESC);

ALTER TABLE public.csv_imports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners manage their csv imports" ON public.csv_imports;
CREATE POLICY "Owners manage their csv imports"
  ON public.csv_imports FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = csv_imports.business_id
        AND businesses.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = csv_imports.business_id
        AND businesses.owner_id = auth.uid()
    )
  );
