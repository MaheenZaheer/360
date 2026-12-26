-- ============================================================================
-- Feedback360 — Additive Fix for Table Grants & Strict RLS Policies (003)
-- Fixes "permission denied for table businesses" (SQLSTATE 42501) while
-- preserving strict Row Level Security (owners can only access/modify their own).
-- Safe to run multiple times (idempotent). Does NOT drop or truncate any data.
-- ============================================================================

-- 1. Ensure schema & table privileges exist for authenticated / anon roles
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT ON TABLE public.businesses TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.businesses TO authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;

GRANT SELECT, INSERT ON TABLE public.reviews TO anon, authenticated;
GRANT UPDATE, DELETE ON TABLE public.reviews TO authenticated;

GRANT SELECT, INSERT, DELETE ON TABLE public.analysis_results TO authenticated;

-- Optional upgrade tables (guarded in case 001/002 were run in any order)
DO $$
BEGIN
  IF to_regclass('public.review_templates') IS NOT NULL THEN
    GRANT SELECT ON TABLE public.review_templates TO anon, authenticated;
    GRANT INSERT, UPDATE, DELETE ON TABLE public.review_templates TO authenticated;
  END IF;

  IF to_regclass('public.review_collections') IS NOT NULL THEN
    GRANT SELECT ON TABLE public.review_collections TO anon, authenticated;
    GRANT INSERT, UPDATE, DELETE ON TABLE public.review_collections TO authenticated;
  END IF;

  IF to_regclass('public.report_history') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.report_history TO authenticated;
  END IF;

  IF to_regclass('public.notifications') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.notifications TO authenticated;
  END IF;

  IF to_regclass('public.push_subscriptions') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;
  END IF;

  IF to_regclass('public.csv_imports') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.csv_imports TO authenticated;
  END IF;
END $$;

-- 2. Ensure strict RLS policies on public.businesses include WITH CHECK
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can update their own businesses" ON public.businesses;
CREATE POLICY "Users can update their own businesses"
  ON public.businesses FOR UPDATE
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can delete their own businesses" ON public.businesses;
CREATE POLICY "Users can delete their own businesses"
  ON public.businesses FOR DELETE
  USING (auth.uid() = owner_id);

-- 3. Ensure strict RLS policies on public.reviews UPDATE include WITH CHECK
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can update reviews for their businesses" ON public.reviews;
CREATE POLICY "Owners can update reviews for their businesses"
  ON public.reviews FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = reviews.business_id
        AND businesses.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses
      WHERE businesses.id = reviews.business_id
        AND businesses.owner_id = auth.uid()
    )
  );
