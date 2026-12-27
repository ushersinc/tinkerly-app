-- =============================================================================
-- Tinkerly P0-B — Campus Ecosystem Schema, RPCs & Row Level Security
-- =============================================================================
-- Prerequisite: Apply P0-A migrations FIRST:
--   1. supabase/migrations/20261226000001_p0a_foundation_schema.sql
--   2. supabase/migrations/20261226000002_p0a_seed_universities.sql
--
-- Scope:
--   - Community: community_posts, community_comments, post_reactions
--   - Clubs: clubs, club_memberships, club_posts, club_comments, club_post_reactions
--   - Marketplace: marketplace_products, marketplace_enquiries (WhatsApp handoff only)
--   - Earn & Errands: service_listings, errand_requests, errand_request_history
--   - Stories: stories, story_bookmarks
--   - Trust & Safety: reports, notifications
--   - Non-cash Rewards: tinker_tasks, tinker_task_completions, tinker_points_ledger
--
-- Commercial guardrail:
--   TinkerPoints are strictly NON-CASH community recognition points.
--   Zero payment processing, zero activation fees, zero cash payouts or conversions.
--   WhatsApp enquiries are strictly unverified external handoffs.
--
-- Security model:
--   - Deny-by-default RLS on EVERY table (REVOKE ALL FROM PUBLIC, anon, authenticated).
--   - Separate anon vs authenticated policies so anon NEVER invokes admin helpers.
--   - Active-account gating (public.is_active_account()) on every write mutation.
--   - All SECURITY DEFINER functions lock SET search_path = '' and schema-qualify objects.
--   - No public exposure of profiles.phone_number or private user credentials.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Domain Enums (schema-qualified, idempotent)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'post_category'
  ) THEN
    CREATE TYPE public.post_category AS ENUM ('campus_update', 'event', 'student_post');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'art_variant'
  ) THEN
    CREATE TYPE public.art_variant AS ENUM ('terracotta', 'sand', 'forest', 'clay');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'product_condition'
  ) THEN
    CREATE TYPE public.product_condition AS ENUM ('New', 'Lightly Used', 'Handmade');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'errand_status'
  ) THEN
    CREATE TYPE public.errand_status AS ENUM (
      'active',
      'accepted',
      'in_progress',
      'completed',
      'confirmed',
      'cancelled',
      'disputed'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'story_group'
  ) THEN
    CREATE TYPE public.story_group AS ENUM ('real_stories', 'originals', 'student_writers');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'report_target_type'
  ) THEN
    CREATE TYPE public.report_target_type AS ENUM ('post', 'product', 'request', 'user', 'story');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'report_status'
  ) THEN
    CREATE TYPE public.report_status AS ENUM ('open', 'investigating', 'resolved', 'dismissed');
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------

-- 2a. Community
CREATE TABLE IF NOT EXISTS public.community_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name text NOT NULL CHECK (char_length(trim(author_name)) BETWEEN 1 AND 120),
  author_role text NOT NULL DEFAULT 'student' CHECK (author_role IN ('student', 'club_admin', 'admin')),
  category public.post_category NOT NULL DEFAULT 'student_post',
  is_official boolean NOT NULL DEFAULT false,
  is_hidden boolean NOT NULL DEFAULT false,
  title text CHECK (title IS NULL OR char_length(trim(title)) BETWEEN 1 AND 160),
  content text NOT NULL CHECK (char_length(trim(content)) BETWEEN 2 AND 4000),
  event_date text CHECK (event_date IS NULL OR char_length(event_date) <= 40),
  event_time text CHECK (event_time IS NULL OR char_length(event_time) <= 40),
  event_venue text CHECK (event_venue IS NULL OR char_length(event_venue) <= 120),
  event_organiser text CHECK (event_organiser IS NULL OR char_length(event_organiser) <= 120),
  art_variant public.art_variant NOT NULL DEFAULT 'sand',
  reaction_count integer NOT NULL DEFAULT 0 CHECK (reaction_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_posts_campus_uni_fk
    FOREIGN KEY (campus_id, university_id)
    REFERENCES public.campuses(id, university_id)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.community_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name text NOT NULL CHECK (char_length(trim(author_name)) BETWEEN 1 AND 120),
  author_role text NOT NULL DEFAULT 'student' CHECK (author_role IN ('student', 'club_admin', 'admin')),
  content text NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 1500),
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.post_reactions (
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

-- 2b. Clubs
CREATE TABLE IF NOT EXISTS public.clubs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL,
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 140),
  tagline text NOT NULL CHECK (char_length(trim(tagline)) BETWEEN 2 AND 200),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 2 AND 2000),
  category text NOT NULL CHECK (char_length(trim(category)) BETWEEN 2 AND 80),
  meeting_schedule text NOT NULL CHECK (char_length(trim(meeting_schedule)) BETWEEN 2 AND 160),
  accent public.art_variant NOT NULL DEFAULT 'forest',
  member_count integer NOT NULL DEFAULT 0 CHECK (member_count >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT clubs_campus_uni_fk
    FOREIGN KEY (campus_id, university_id)
    REFERENCES public.campuses(id, university_id)
    ON DELETE RESTRICT,
  CONSTRAINT clubs_campus_slug_unique UNIQUE (campus_id, slug)
);

CREATE TABLE IF NOT EXISTS public.club_memberships (
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.club_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name text NOT NULL CHECK (char_length(trim(author_name)) BETWEEN 1 AND 120),
  is_pinned boolean NOT NULL DEFAULT false,
  is_announcement boolean NOT NULL DEFAULT false,
  is_hidden boolean NOT NULL DEFAULT false,
  content text NOT NULL CHECK (char_length(trim(content)) BETWEEN 2 AND 3000),
  reaction_count integer NOT NULL DEFAULT 0 CHECK (reaction_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.club_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_post_id uuid NOT NULL REFERENCES public.club_posts(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name text NOT NULL CHECK (char_length(trim(author_name)) BETWEEN 1 AND 120),
  author_role text NOT NULL DEFAULT 'student' CHECK (author_role IN ('student', 'club_admin', 'admin')),
  content text NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 1500),
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.club_post_reactions (
  club_post_id uuid NOT NULL REFERENCES public.club_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_post_id, user_id)
);

-- 2c. Marketplace (WhatsApp enquiry handoff only — no payments/escrow)
CREATE TABLE IF NOT EXISTS public.marketplace_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL,
  seller_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  seller_name text NOT NULL CHECK (char_length(trim(seller_name)) BETWEEN 1 AND 120),
  seller_business text NOT NULL CHECK (char_length(trim(seller_business)) BETWEEN 1 AND 140),
  seller_whatsapp text NOT NULL CHECK (char_length(trim(seller_whatsapp)) BETWEEN 7 AND 25),
  seller_verified boolean NOT NULL DEFAULT false,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 2 AND 3000),
  price_ghs numeric(10, 2) NOT NULL CHECK (price_ghs > 0 AND price_ghs <= 100000),
  category text NOT NULL CHECK (char_length(trim(category)) BETWEEN 2 AND 80),
  condition public.product_condition NOT NULL DEFAULT 'New',
  pickup_location text NOT NULL CHECK (char_length(trim(pickup_location)) BETWEEN 2 AND 160),
  stock_note text NOT NULL DEFAULT 'Available' CHECK (char_length(trim(stock_note)) BETWEEN 1 AND 120),
  art_variant public.art_variant NOT NULL DEFAULT 'terracotta',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT marketplace_products_campus_uni_fk
    FOREIGN KEY (campus_id, university_id)
    REFERENCES public.campuses(id, university_id)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.marketplace_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) > 0),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  status text NOT NULL DEFAULT 'handoff_opened' CHECK (status = 'handoff_opened'),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2d. Earn — Student Services & Campus Errands
CREATE TABLE IF NOT EXISTS public.service_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL,
  provider_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  provider_name text NOT NULL CHECK (char_length(trim(provider_name)) BETWEEN 1 AND 120),
  provider_whatsapp text NOT NULL CHECK (char_length(trim(provider_whatsapp)) BETWEEN 7 AND 25),
  provider_verified boolean NOT NULL DEFAULT false,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  category text NOT NULL CHECK (char_length(trim(category)) BETWEEN 2 AND 80),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 2 AND 2500),
  rate_label text NOT NULL CHECK (char_length(trim(rate_label)) BETWEEN 1 AND 80),
  turnaround text NOT NULL CHECK (char_length(trim(turnaround)) BETWEEN 1 AND 80),
  art_variant public.art_variant NOT NULL DEFAULT 'forest',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_listings_campus_uni_fk
    FOREIGN KEY (campus_id, university_id)
    REFERENCES public.campuses(id, university_id)
    ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.errand_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL,
  poster_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  poster_name text NOT NULL CHECK (char_length(trim(poster_name)) BETWEEN 1 AND 120),
  helper_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  helper_name text CHECK (helper_name IS NULL OR char_length(trim(helper_name)) BETWEEN 1 AND 120),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 2 AND 2500),
  category text NOT NULL CHECK (char_length(trim(category)) BETWEEN 2 AND 80),
  offered_budget_ghs numeric(10, 2) NOT NULL CHECK (offered_budget_ghs >= 0 AND offered_budget_ghs <= 10000),
  location text NOT NULL CHECK (char_length(trim(location)) BETWEEN 2 AND 160),
  due_label text NOT NULL CHECK (char_length(trim(due_label)) BETWEEN 1 AND 80),
  status public.errand_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT errand_requests_campus_uni_fk
    FOREIGN KEY (campus_id, university_id)
    REFERENCES public.campuses(id, university_id)
    ON DELETE RESTRICT,
  CONSTRAINT errand_requests_helper_not_poster CHECK (
    helper_id IS NULL OR poster_id IS NULL OR helper_id <> poster_id
  )
);

CREATE TABLE IF NOT EXISTS public.errand_request_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.errand_requests(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name text NOT NULL CHECK (char_length(trim(actor_name)) BETWEEN 1 AND 120),
  status public.errand_status NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2e. Stories
CREATE TABLE IF NOT EXISTS public.stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 180),
  excerpt text NOT NULL CHECK (char_length(trim(excerpt)) BETWEEN 2 AND 500),
  body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'array' AND jsonb_array_length(body) > 0),
  story_group public.story_group NOT NULL DEFAULT 'real_stories',
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name text NOT NULL CHECK (char_length(trim(author_name)) BETWEEN 1 AND 120),
  author_role text NOT NULL DEFAULT 'Student contributor' CHECK (char_length(trim(author_role)) BETWEEN 1 AND 120),
  university_name text NOT NULL CHECK (char_length(trim(university_name)) BETWEEN 2 AND 160),
  read_time text NOT NULL DEFAULT '4 min read' CHECK (char_length(trim(read_time)) BETWEEN 1 AND 40),
  access_level text NOT NULL DEFAULT 'free' CHECK (access_level IN ('free', 'preview')),
  art_variant public.art_variant NOT NULL DEFAULT 'clay',
  rights_confirmed boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT true,
  published_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.story_bookmarks (
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, user_id)
);

-- 2f. Trust & Safety — Reports & Notifications
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reporter_name text NOT NULL CHECK (char_length(trim(reporter_name)) BETWEEN 1 AND 120),
  target_type public.report_target_type NOT NULL,
  target_id text NOT NULL CHECK (char_length(trim(target_id)) BETWEEN 1 AND 120),
  target_label text NOT NULL CHECK (char_length(trim(target_label)) BETWEEN 1 AND 200),
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 2 AND 160),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 2000),
  status public.report_status NOT NULL DEFAULT 'open',
  outcome text CHECK (outcome IS NULL OR char_length(outcome) <= 500),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 600),
  target_tab text CHECK (target_tab IS NULL OR target_tab IN ('home', 'community', 'earn', 'marketplace', 'stories', 'clubs', 'profile', 'admin')),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2g. Non-Cash TinkerPoints (community recognition only — NEVER cash, fees, or payouts)
CREATE TABLE IF NOT EXISTS public.tinker_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 2 AND 600),
  category text NOT NULL CHECK (char_length(trim(category)) BETWEEN 2 AND 80),
  points integer NOT NULL CHECK (points > 0 AND points <= 500),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tinker_task_completions (
  task_id uuid NOT NULL REFERENCES public.tinker_tasks(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.tinker_points_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.tinker_tasks(id) ON DELETE SET NULL,
  points_delta integer NOT NULL CHECK (points_delta <> 0 AND abs(points_delta) <= 500),
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 2 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_community_posts_scope_created ON public.community_posts (university_id, campus_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_comments_post ON public.community_comments (post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_clubs_scope ON public.clubs (university_id, campus_id);
CREATE INDEX IF NOT EXISTS idx_club_posts_club_created ON public.club_posts (club_id, is_pinned DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_club_comments_post ON public.club_comments (club_post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_marketplace_products_scope_created ON public.marketplace_products (university_id, campus_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketplace_enquiries_buyer ON public.marketplace_enquiries (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_listings_scope ON public.service_listings (university_id, campus_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_errand_requests_scope_status ON public.errand_requests (university_id, campus_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_errand_history_req ON public.errand_request_history (request_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_stories_group_pub ON public.stories (story_group, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status_scope ON public.reports (status, university_id, campus_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tinker_ledger_user_created ON public.tinker_points_ledger (user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. Updated-at & Immutability Triggers
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_community_posts_updated_at ON public.community_posts;
CREATE TRIGGER trg_community_posts_updated_at
  BEFORE UPDATE ON public.community_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_marketplace_products_updated_at ON public.marketplace_products;
CREATE TRIGGER trg_marketplace_products_updated_at
  BEFORE UPDATE ON public.marketplace_products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_errand_requests_updated_at ON public.errand_requests;
CREATE TRIGGER trg_errand_requests_updated_at
  BEFORE UPDATE ON public.errand_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Keep tinker_points_ledger immutable (append-only non-cash points history)
CREATE OR REPLACE FUNCTION public.prevent_points_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'tinker_points_ledger is append-only and cannot be updated or deleted.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_tinker_points_ledger_immutable ON public.tinker_points_ledger;
CREATE TRIGGER trg_tinker_points_ledger_immutable
  BEFORE UPDATE OR DELETE ON public.tinker_points_ledger
  FOR EACH ROW EXECUTE FUNCTION public.prevent_points_ledger_mutation();

REVOKE ALL ON FUNCTION public.prevent_points_ledger_mutation() FROM PUBLIC;

-- Helper: check whether a campus+university pair is active (safe for anon & authenticated)
CREATE OR REPLACE FUNCTION public.is_active_campus_pair(p_university_id uuid, p_campus_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.campuses c
    JOIN public.universities u ON u.id = c.university_id
    WHERE c.id = p_campus_id
      AND c.university_id = p_university_id
      AND c.is_active = true
      AND u.is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_campus_pair(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_campus_pair(uuid, uuid) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Trusted RPCs (SECURITY DEFINER + locked search_path = '')
-- -----------------------------------------------------------------------------

-- 5a. Toggle reaction on a community post (server-authoritative counter)
CREATE OR REPLACE FUNCTION public.toggle_post_reaction(p_post_id uuid)
RETURNS TABLE (reacted boolean, reaction_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_post public.community_posts;
  v_reacted boolean;
  v_count integer;
BEGIN
  IF v_user IS NULL OR NOT public.is_active_account() THEN
    RAISE EXCEPTION 'Active authenticated account required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_post
  FROM public.community_posts
  WHERE id = p_post_id AND is_hidden = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Post not found.' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (SELECT 1 FROM public.post_reactions WHERE post_id = p_post_id AND user_id = v_user) THEN
    DELETE FROM public.post_reactions WHERE post_id = p_post_id AND user_id = v_user;
    v_reacted := false;
  ELSE
    INSERT INTO public.post_reactions (post_id, user_id) VALUES (p_post_id, v_user);
    v_reacted := true;
  END IF;

  SELECT count(*)::integer INTO v_count FROM public.post_reactions WHERE post_id = p_post_id;
  UPDATE public.community_posts SET reaction_count = v_count WHERE id = p_post_id;

  RETURN QUERY SELECT v_reacted, v_count;
END;
$$;

-- 5b. Toggle reaction on a club post
CREATE OR REPLACE FUNCTION public.toggle_club_post_reaction(p_club_post_id uuid)
RETURNS TABLE (reacted boolean, reaction_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_post public.club_posts;
  v_reacted boolean;
  v_count integer;
BEGIN
  IF v_user IS NULL OR NOT public.is_active_account() THEN
    RAISE EXCEPTION 'Active authenticated account required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_post
  FROM public.club_posts
  WHERE id = p_club_post_id AND is_hidden = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Club post not found.' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_post_reactions WHERE club_post_id = p_club_post_id AND user_id = v_user) THEN
    DELETE FROM public.club_post_reactions WHERE club_post_id = p_club_post_id AND user_id = v_user;
    v_reacted := false;
  ELSE
    INSERT INTO public.club_post_reactions (club_post_id, user_id) VALUES (p_club_post_id, v_user);
    v_reacted := true;
  END IF;

  SELECT count(*)::integer INTO v_count FROM public.club_post_reactions WHERE club_post_id = p_club_post_id;
  UPDATE public.club_posts SET reaction_count = v_count WHERE id = p_club_post_id;

  RETURN QUERY SELECT v_reacted, v_count;
END;
$$;

-- 5c. Toggle club membership (server-authoritative member_count)
CREATE OR REPLACE FUNCTION public.toggle_club_membership(p_club_id uuid)
RETURNS TABLE (joined boolean, member_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_club public.clubs;
  v_joined boolean;
  v_count integer;
BEGIN
  IF v_user IS NULL OR NOT public.is_active_account() THEN
    RAISE EXCEPTION 'Active authenticated account required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_club
  FROM public.clubs
  WHERE id = p_club_id AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Club not found.' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (SELECT 1 FROM public.club_memberships WHERE club_id = p_club_id AND user_id = v_user) THEN
    DELETE FROM public.club_memberships WHERE club_id = p_club_id AND user_id = v_user;
    v_joined := false;
  ELSE
    INSERT INTO public.club_memberships (club_id, user_id, role) VALUES (p_club_id, v_user, 'member');
    v_joined := true;
  END IF;

  SELECT count(*)::integer INTO v_count FROM public.club_memberships WHERE club_id = p_club_id;
  UPDATE public.clubs SET member_count = v_count WHERE id = p_club_id;

  RETURN QUERY SELECT v_joined, v_count;
END;
$$;

-- 5d. Transition an errand request safely with strict lifecycle & audit history
CREATE OR REPLACE FUNCTION public.transition_errand_request(
  p_request_id uuid,
  p_next_status public.errand_status,
  p_note text DEFAULT NULL
)
RETURNS public.errand_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_name text;
  v_req public.errand_requests;
  v_updated public.errand_requests;
  v_is_admin boolean;
  v_allowed boolean := false;
BEGIN
  IF v_actor IS NULL OR NOT public.is_active_account() THEN
    RAISE EXCEPTION 'Active authenticated account required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req FROM public.errand_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Errand request not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Student') INTO v_actor_name
  FROM public.profiles WHERE id = v_actor;

  v_is_admin := public.has_admin_scope(v_req.university_id, v_req.campus_id);

  -- Strict transition rules
  IF v_req.status = 'active' AND p_next_status = 'accepted' THEN
    IF v_req.poster_id = v_actor THEN
      RAISE EXCEPTION 'You cannot accept your own errand request.' USING ERRCODE = '42501';
    END IF;
    v_allowed := true;
  ELSIF v_req.status = 'active' AND p_next_status = 'cancelled' THEN
    v_allowed := (v_req.poster_id = v_actor OR v_is_admin);
  ELSIF v_req.status = 'accepted' AND p_next_status = 'in_progress' THEN
    v_allowed := (v_req.helper_id = v_actor OR v_is_admin);
  ELSIF v_req.status = 'accepted' AND p_next_status = 'cancelled' THEN
    v_allowed := (v_req.poster_id = v_actor OR v_req.helper_id = v_actor OR v_is_admin);
  ELSIF v_req.status = 'in_progress' AND p_next_status = 'completed' THEN
    v_allowed := (v_req.helper_id = v_actor OR v_is_admin);
  ELSIF v_req.status = 'completed' AND p_next_status = 'confirmed' THEN
    v_allowed := (v_req.poster_id = v_actor OR v_is_admin);
  ELSIF v_req.status IN ('accepted', 'in_progress', 'completed') AND p_next_status = 'disputed' THEN
    v_allowed := (v_req.poster_id = v_actor OR v_req.helper_id = v_actor OR v_is_admin);
  ELSIF v_req.status = 'disputed' AND p_next_status IN ('confirmed', 'cancelled') THEN
    v_allowed := v_is_admin;
  END IF;

  IF NOT v_allowed THEN
    IF v_req.status = p_next_status THEN
      RAISE EXCEPTION 'Request already has status %.', p_next_status USING ERRCODE = '55000';
    END IF;
    RAISE EXCEPTION 'Not authorised to transition request from % to %.', v_req.status, p_next_status
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.errand_requests
  SET status = p_next_status,
      helper_id = CASE WHEN v_req.status = 'active' AND p_next_status = 'accepted' THEN v_actor ELSE helper_id END,
      helper_name = CASE WHEN v_req.status = 'active' AND p_next_status = 'accepted' THEN v_actor_name ELSE helper_name END
  WHERE id = p_request_id
  RETURNING * INTO v_updated;

  INSERT INTO public.errand_request_history (request_id, actor_id, actor_name, status, note)
  VALUES (
    p_request_id,
    v_actor,
    v_actor_name,
    p_next_status,
    left(COALESCE(trim(p_note), 'Status updated'), 500)
  );

  RETURN v_updated;
END;
$$;

-- 5e. Complete a non-cash TinkerTask atomically (prevents double-claiming points)
CREATE OR REPLACE FUNCTION public.complete_tinker_task(p_task_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_task public.tinker_tasks;
  v_total integer;
BEGIN
  IF v_user IS NULL OR NOT public.is_active_account() THEN
    RAISE EXCEPTION 'Active authenticated account required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_task
  FROM public.tinker_tasks
  WHERE id = p_task_id AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found.' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.tinker_task_completions (task_id, user_id)
  VALUES (p_task_id, v_user);

  INSERT INTO public.tinker_points_ledger (user_id, task_id, points_delta, reason)
  VALUES (v_user, p_task_id, v_task.points, 'Completed task: ' || v_task.title);

  SELECT COALESCE(sum(points_delta), 0)::integer INTO v_total
  FROM public.tinker_points_ledger
  WHERE user_id = v_user;

  RETURN v_total;
END;
$$;

-- 5f. Return caller's authoritative non-cash TinkerPoints balance
CREATE OR REPLACE FUNCTION public.get_my_tinker_points()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(sum(l.points_delta), 0)::integer
  FROM public.tinker_points_ledger l
  WHERE l.user_id = auth.uid();
$$;

-- 5g. Resolve or update a report (scoped active admins only + immutable audit log)
CREATE OR REPLACE FUNCTION public.resolve_report(
  p_report_id uuid,
  p_new_status public.report_status,
  p_outcome text
)
RETURNS public.reports
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_rep public.reports;
  v_updated public.reports;
BEGIN
  IF v_actor IS NULL OR NOT public.has_any_admin_role() THEN
    RAISE EXCEPTION 'Not authorised to review reports.' USING ERRCODE = '42501';
  END IF;

  IF p_new_status NOT IN ('investigating', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Invalid report status.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_rep FROM public.reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Report not found.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.is_super_admin()
    OR (v_rep.university_id IS NOT NULL AND public.is_university_admin(v_rep.university_id))
    OR (v_rep.university_id IS NOT NULL AND v_rep.campus_id IS NOT NULL AND public.is_campus_admin(v_rep.university_id, v_rep.campus_id))
  ) THEN
    RAISE EXCEPTION 'Not authorised to review reports for this scope.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.reports
  SET status = p_new_status,
      outcome = left(COALESCE(NULLIF(trim(p_outcome), ''), 'Reviewed by administrator'), 500),
      reviewed_by = v_actor,
      reviewed_at = now()
  WHERE id = p_report_id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (
    v_actor,
    'report_reviewed',
    'report',
    p_report_id::text,
    jsonb_strip_nulls(jsonb_build_object(
      'status', p_new_status,
      'university_id', v_rep.university_id,
      'campus_id', v_rep.campus_id,
      'outcome', left(COALESCE(trim(p_outcome), ''), 300)
    ))
  );

  RETURN v_updated;
END;
$$;

-- 5h. Publish an official campus update (scoped active admins only + immutable audit log)
CREATE OR REPLACE FUNCTION public.publish_official_update(
  p_university_id uuid,
  p_campus_id uuid,
  p_title text,
  p_content text,
  p_art_variant public.art_variant DEFAULT 'forest'
)
RETURNS public.community_posts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_name text;
  v_post public.community_posts;
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_scope(p_university_id, p_campus_id) THEN
    RAISE EXCEPTION 'Not authorised to publish official campus updates for this campus.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_active_campus_pair(p_university_id, p_campus_id) THEN
    RAISE EXCEPTION 'Target university or campus is inactive.' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Tinkerly Campus Desk') INTO v_actor_name
  FROM public.profiles WHERE id = v_actor;

  INSERT INTO public.community_posts (
    university_id, campus_id, author_id, author_name, author_role,
    category, is_official, title, content, art_variant
  )
  VALUES (
    p_university_id, p_campus_id, v_actor, v_actor_name, 'admin',
    'campus_update', true, trim(p_title), trim(p_content), COALESCE(p_art_variant, 'forest')
  )
  RETURNING * INTO v_post;

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (
    v_actor,
    'official_update_published',
    'community_post',
    v_post.id::text,
    jsonb_build_object(
      'university_id', p_university_id,
      'campus_id', p_campus_id,
      'title', left(trim(p_title), 160)
    )
  );

  RETURN v_post;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_post_reaction(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.toggle_club_post_reaction(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.toggle_club_membership(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.transition_errand_request(uuid, public.errand_status, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.complete_tinker_task(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_tinker_points() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_report(uuid, public.report_status, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publish_official_update(uuid, uuid, text, text, public.art_variant) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.toggle_post_reaction(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_club_post_reaction(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_club_membership(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_errand_request(uuid, public.errand_status, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_tinker_task(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_tinker_points() TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_report(uuid, public.report_status, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_official_update(uuid, uuid, text, text, public.art_variant) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Least-Privilege Grants
-- -----------------------------------------------------------------------------
REVOKE ALL ON public.community_posts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.community_comments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.post_reactions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.clubs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.club_memberships FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.club_posts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.club_comments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.club_post_reactions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.marketplace_products FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.marketplace_enquiries FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.service_listings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.errand_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.errand_request_history FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.stories FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.story_bookmarks FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.reports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.tinker_tasks FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.tinker_task_completions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.tinker_points_ledger FROM PUBLIC, anon, authenticated;

-- Public read directory / campus feeds
GRANT SELECT ON public.community_posts TO anon, authenticated;
GRANT SELECT ON public.community_comments TO anon, authenticated;
GRANT SELECT ON public.clubs TO anon, authenticated;
GRANT SELECT ON public.club_posts TO anon, authenticated;
GRANT SELECT ON public.club_comments TO anon, authenticated;
GRANT SELECT ON public.marketplace_products TO anon, authenticated;
GRANT SELECT ON public.service_listings TO anon, authenticated;
GRANT SELECT ON public.errand_requests TO anon, authenticated;
GRANT SELECT ON public.stories TO anon, authenticated;
GRANT SELECT ON public.tinker_tasks TO anon, authenticated;

-- Authenticated reads on personal/private records
GRANT SELECT ON public.post_reactions TO authenticated;
GRANT SELECT ON public.club_memberships TO authenticated;
GRANT SELECT ON public.club_post_reactions TO authenticated;
GRANT SELECT ON public.marketplace_enquiries TO authenticated;
GRANT SELECT ON public.errand_request_history TO authenticated;
GRANT SELECT ON public.story_bookmarks TO authenticated;
GRANT SELECT ON public.reports TO authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT SELECT ON public.tinker_task_completions TO authenticated;
GRANT SELECT ON public.tinker_points_ledger TO authenticated;

-- Strict column-level INSERT / UPDATE / DELETE grants
GRANT INSERT (
  university_id, campus_id, author_id, author_name, category,
  title, content, event_date, event_time, event_venue, event_organiser, art_variant
) ON public.community_posts TO authenticated;
GRANT DELETE ON public.community_posts TO authenticated;

GRANT INSERT (post_id, author_id, author_name, content) ON public.community_comments TO authenticated;
GRANT DELETE ON public.community_comments TO authenticated;

GRANT INSERT (club_id, author_id, author_name, content) ON public.club_posts TO authenticated;
GRANT DELETE ON public.club_posts TO authenticated;

GRANT INSERT (club_post_id, author_id, author_name, content) ON public.club_comments TO authenticated;
GRANT DELETE ON public.club_comments TO authenticated;

GRANT INSERT (
  university_id, campus_id, seller_id, seller_name, seller_business, seller_whatsapp,
  title, description, price_ghs, category, condition, pickup_location, stock_note, art_variant
) ON public.marketplace_products TO authenticated;
GRANT UPDATE (
  title, description, price_ghs, category, condition, pickup_location, stock_note, is_active
) ON public.marketplace_products TO authenticated;
GRANT DELETE ON public.marketplace_products TO authenticated;

GRANT INSERT (buyer_id, items, note) ON public.marketplace_enquiries TO authenticated;

GRANT INSERT (
  university_id, campus_id, provider_id, provider_name, provider_whatsapp,
  title, category, description, rate_label, turnaround, art_variant
) ON public.service_listings TO authenticated;
GRANT UPDATE (title, category, description, rate_label, turnaround, is_active) ON public.service_listings TO authenticated;
GRANT DELETE ON public.service_listings TO authenticated;

GRANT INSERT (
  university_id, campus_id, poster_id, poster_name,
  title, description, category, offered_budget_ghs, location, due_label
) ON public.errand_requests TO authenticated;

GRANT INSERT (story_id, user_id) ON public.story_bookmarks TO authenticated;
GRANT DELETE ON public.story_bookmarks TO authenticated;

GRANT INSERT (
  university_id, campus_id, reporter_id, reporter_name,
  target_type, target_id, target_label, reason, details
) ON public.reports TO authenticated;

GRANT UPDATE (is_read) ON public.notifications TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. Row Level Security Policies (split anon vs authenticated)
-- -----------------------------------------------------------------------------
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.errand_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.errand_request_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tinker_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tinker_task_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tinker_points_ledger ENABLE ROW LEVEL SECURITY;

-- community_posts
DROP POLICY IF EXISTS community_posts_select_anon ON public.community_posts;
CREATE POLICY community_posts_select_anon ON public.community_posts FOR SELECT TO anon
  USING (is_hidden = false AND public.is_active_campus_pair(university_id, campus_id));

DROP POLICY IF EXISTS community_posts_select_auth ON public.community_posts;
CREATE POLICY community_posts_select_auth ON public.community_posts FOR SELECT TO authenticated
  USING ((is_hidden = false AND public.is_active_campus_pair(university_id, campus_id)) OR author_id = auth.uid() OR public.has_admin_scope(university_id, campus_id));

DROP POLICY IF EXISTS community_posts_insert_own ON public.community_posts;
CREATE POLICY community_posts_insert_own ON public.community_posts FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.is_active_account()
    AND is_official = false
    AND is_hidden = false
    AND author_role = 'student'
    AND category IN ('student_post', 'event')
    AND public.is_active_campus_pair(university_id, campus_id)
  );

DROP POLICY IF EXISTS community_posts_delete_own ON public.community_posts;
CREATE POLICY community_posts_delete_own ON public.community_posts FOR DELETE TO authenticated
  USING ((author_id = auth.uid() AND public.is_active_account()) OR public.has_admin_scope(university_id, campus_id));

-- community_comments
DROP POLICY IF EXISTS community_comments_select_anon ON public.community_comments;
CREATE POLICY community_comments_select_anon ON public.community_comments FOR SELECT TO anon
  USING (is_hidden = false AND EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = post_id AND p.is_hidden = false));

DROP POLICY IF EXISTS community_comments_select_auth ON public.community_comments;
CREATE POLICY community_comments_select_auth ON public.community_comments FOR SELECT TO authenticated
  USING (is_hidden = false OR author_id = auth.uid() OR public.has_any_admin_role());

DROP POLICY IF EXISTS community_comments_insert_own ON public.community_comments;
CREATE POLICY community_comments_insert_own ON public.community_comments FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.is_active_account()
    AND is_hidden = false
    AND author_role = 'student'
    AND EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = post_id AND p.is_hidden = false)
  );

DROP POLICY IF EXISTS community_comments_delete_own ON public.community_comments;
CREATE POLICY community_comments_delete_own ON public.community_comments FOR DELETE TO authenticated
  USING (author_id = auth.uid() AND public.is_active_account());

-- post_reactions (own only; written solely via RPC)
DROP POLICY IF EXISTS post_reactions_select_own ON public.post_reactions;
CREATE POLICY post_reactions_select_own ON public.post_reactions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- clubs
DROP POLICY IF EXISTS clubs_select_anon ON public.clubs;
CREATE POLICY clubs_select_anon ON public.clubs FOR SELECT TO anon
  USING (is_active = true AND public.is_active_campus_pair(university_id, campus_id));

DROP POLICY IF EXISTS clubs_select_auth ON public.clubs;
CREATE POLICY clubs_select_auth ON public.clubs FOR SELECT TO authenticated
  USING ((is_active = true AND public.is_active_campus_pair(university_id, campus_id)) OR public.has_admin_scope(university_id, campus_id));

-- club_memberships (own only; written solely via RPC)
DROP POLICY IF EXISTS club_memberships_select_own ON public.club_memberships;
CREATE POLICY club_memberships_select_own ON public.club_memberships FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- club_posts
DROP POLICY IF EXISTS club_posts_select_anon ON public.club_posts;
CREATE POLICY club_posts_select_anon ON public.club_posts FOR SELECT TO anon
  USING (is_hidden = false AND EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = club_id AND c.is_active = true));

DROP POLICY IF EXISTS club_posts_select_auth ON public.club_posts;
CREATE POLICY club_posts_select_auth ON public.club_posts FOR SELECT TO authenticated
  USING (is_hidden = false OR author_id = auth.uid() OR public.has_any_admin_role());

DROP POLICY IF EXISTS club_posts_insert_member ON public.club_posts;
CREATE POLICY club_posts_insert_member ON public.club_posts FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.is_active_account()
    AND is_pinned = false
    AND is_announcement = false
    AND is_hidden = false
    AND EXISTS (SELECT 1 FROM public.club_memberships cm WHERE cm.club_id = club_posts.club_id AND cm.user_id = auth.uid())
  );

DROP POLICY IF EXISTS club_posts_delete_own ON public.club_posts;
CREATE POLICY club_posts_delete_own ON public.club_posts FOR DELETE TO authenticated
  USING (author_id = auth.uid() AND public.is_active_account());

-- club_comments
DROP POLICY IF EXISTS club_comments_select_anon ON public.club_comments;
CREATE POLICY club_comments_select_anon ON public.club_comments FOR SELECT TO anon
  USING (is_hidden = false AND EXISTS (SELECT 1 FROM public.club_posts p WHERE p.id = club_post_id AND p.is_hidden = false));

DROP POLICY IF EXISTS club_comments_select_auth ON public.club_comments;
CREATE POLICY club_comments_select_auth ON public.club_comments FOR SELECT TO authenticated
  USING (is_hidden = false OR author_id = auth.uid() OR public.has_any_admin_role());

DROP POLICY IF EXISTS club_comments_insert_own ON public.club_comments;
CREATE POLICY club_comments_insert_own ON public.club_comments FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.is_active_account()
    AND is_hidden = false
    AND author_role = 'student'
    AND EXISTS (SELECT 1 FROM public.club_posts p WHERE p.id = club_post_id AND p.is_hidden = false)
  );

DROP POLICY IF EXISTS club_comments_delete_own ON public.club_comments;
CREATE POLICY club_comments_delete_own ON public.club_comments FOR DELETE TO authenticated
  USING (author_id = auth.uid() AND public.is_active_account());

-- club_post_reactions (own only; written solely via RPC)
DROP POLICY IF EXISTS club_post_reactions_select_own ON public.club_post_reactions;
CREATE POLICY club_post_reactions_select_own ON public.club_post_reactions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- marketplace_products
DROP POLICY IF EXISTS marketplace_products_select_anon ON public.marketplace_products;
CREATE POLICY marketplace_products_select_anon ON public.marketplace_products FOR SELECT TO anon
  USING (is_active = true AND public.is_active_campus_pair(university_id, campus_id));

DROP POLICY IF EXISTS marketplace_products_select_auth ON public.marketplace_products;
CREATE POLICY marketplace_products_select_auth ON public.marketplace_products FOR SELECT TO authenticated
  USING ((is_active = true AND public.is_active_campus_pair(university_id, campus_id)) OR seller_id = auth.uid() OR public.has_admin_scope(university_id, campus_id));

DROP POLICY IF EXISTS marketplace_products_insert_own ON public.marketplace_products;
CREATE POLICY marketplace_products_insert_own ON public.marketplace_products FOR INSERT TO authenticated
  WITH CHECK (
    seller_id = auth.uid()
    AND public.is_active_account()
    AND seller_verified = false
    AND is_active = true
    AND public.is_active_campus_pair(university_id, campus_id)
  );

DROP POLICY IF EXISTS marketplace_products_update_own ON public.marketplace_products;
CREATE POLICY marketplace_products_update_own ON public.marketplace_products FOR UPDATE TO authenticated
  USING (seller_id = auth.uid() AND public.is_active_account())
  WITH CHECK (seller_id = auth.uid() AND public.is_active_account());

DROP POLICY IF EXISTS marketplace_products_delete_own ON public.marketplace_products;
CREATE POLICY marketplace_products_delete_own ON public.marketplace_products FOR DELETE TO authenticated
  USING ((seller_id = auth.uid() AND public.is_active_account()) OR public.has_admin_scope(university_id, campus_id));

-- marketplace_enquiries (strictly private to buyer)
DROP POLICY IF EXISTS marketplace_enquiries_select_own ON public.marketplace_enquiries;
CREATE POLICY marketplace_enquiries_select_own ON public.marketplace_enquiries FOR SELECT TO authenticated
  USING (buyer_id = auth.uid());

DROP POLICY IF EXISTS marketplace_enquiries_insert_own ON public.marketplace_enquiries;
CREATE POLICY marketplace_enquiries_insert_own ON public.marketplace_enquiries FOR INSERT TO authenticated
  WITH CHECK (buyer_id = auth.uid() AND public.is_active_account() AND status = 'handoff_opened');

-- service_listings
DROP POLICY IF EXISTS service_listings_select_anon ON public.service_listings;
CREATE POLICY service_listings_select_anon ON public.service_listings FOR SELECT TO anon
  USING (is_active = true AND public.is_active_campus_pair(university_id, campus_id));

DROP POLICY IF EXISTS service_listings_select_auth ON public.service_listings;
CREATE POLICY service_listings_select_auth ON public.service_listings FOR SELECT TO authenticated
  USING ((is_active = true AND public.is_active_campus_pair(university_id, campus_id)) OR provider_id = auth.uid() OR public.has_admin_scope(university_id, campus_id));

DROP POLICY IF EXISTS service_listings_insert_own ON public.service_listings;
CREATE POLICY service_listings_insert_own ON public.service_listings FOR INSERT TO authenticated
  WITH CHECK (
    provider_id = auth.uid()
    AND public.is_active_account()
    AND provider_verified = false
    AND is_active = true
    AND public.is_active_campus_pair(university_id, campus_id)
  );

DROP POLICY IF EXISTS service_listings_update_own ON public.service_listings;
CREATE POLICY service_listings_update_own ON public.service_listings FOR UPDATE TO authenticated
  USING (provider_id = auth.uid() AND public.is_active_account())
  WITH CHECK (provider_id = auth.uid() AND public.is_active_account());

DROP POLICY IF EXISTS service_listings_delete_own ON public.service_listings;
CREATE POLICY service_listings_delete_own ON public.service_listings FOR DELETE TO authenticated
  USING ((provider_id = auth.uid() AND public.is_active_account()) OR public.has_admin_scope(university_id, campus_id));

-- errand_requests (active visible publicly; non-active restricted to poster, helper, scoped admins)
DROP POLICY IF EXISTS errand_requests_select_anon ON public.errand_requests;
CREATE POLICY errand_requests_select_anon ON public.errand_requests FOR SELECT TO anon
  USING (status = 'active' AND public.is_active_campus_pair(university_id, campus_id));

DROP POLICY IF EXISTS errand_requests_select_auth ON public.errand_requests;
CREATE POLICY errand_requests_select_auth ON public.errand_requests FOR SELECT TO authenticated
  USING (
    (status = 'active' AND public.is_active_campus_pair(university_id, campus_id))
    OR poster_id = auth.uid()
    OR helper_id = auth.uid()
    OR public.has_admin_scope(university_id, campus_id)
  );

DROP POLICY IF EXISTS errand_requests_insert_own ON public.errand_requests;
CREATE POLICY errand_requests_insert_own ON public.errand_requests FOR INSERT TO authenticated
  WITH CHECK (
    poster_id = auth.uid()
    AND public.is_active_account()
    AND status = 'active'
    AND helper_id IS NULL
    AND public.is_active_campus_pair(university_id, campus_id)
  );

-- errand_request_history (poster, helper, scoped admins only; written solely via RPC)
DROP POLICY IF EXISTS errand_history_select_participants ON public.errand_request_history;
CREATE POLICY errand_history_select_participants ON public.errand_request_history FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.errand_requests r
      WHERE r.id = request_id
        AND (r.poster_id = auth.uid() OR r.helper_id = auth.uid() OR public.has_admin_scope(r.university_id, r.campus_id))
    )
  );

-- stories
DROP POLICY IF EXISTS stories_select_anon ON public.stories;
CREATE POLICY stories_select_anon ON public.stories FOR SELECT TO anon
  USING (is_published = true AND rights_confirmed = true);

DROP POLICY IF EXISTS stories_select_auth ON public.stories;
CREATE POLICY stories_select_auth ON public.stories FOR SELECT TO authenticated
  USING ((is_published = true AND rights_confirmed = true) OR author_id = auth.uid() OR public.is_super_admin());

-- story_bookmarks (strictly own)
DROP POLICY IF EXISTS story_bookmarks_select_own ON public.story_bookmarks;
CREATE POLICY story_bookmarks_select_own ON public.story_bookmarks FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS story_bookmarks_insert_own ON public.story_bookmarks;
CREATE POLICY story_bookmarks_insert_own ON public.story_bookmarks FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_active_account());

DROP POLICY IF EXISTS story_bookmarks_delete_own ON public.story_bookmarks;
CREATE POLICY story_bookmarks_delete_own ON public.story_bookmarks FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND public.is_active_account());

-- reports (reporter reads/creates own open; scoped admins read; resolved via RPC)
DROP POLICY IF EXISTS reports_select_own ON public.reports;
CREATE POLICY reports_select_own ON public.reports FOR SELECT TO authenticated
  USING (reporter_id = auth.uid());

DROP POLICY IF EXISTS reports_select_admin_scoped ON public.reports;
CREATE POLICY reports_select_admin_scoped ON public.reports FOR SELECT TO authenticated
  USING (
    public.is_super_admin()
    OR (university_id IS NOT NULL AND public.is_university_admin(university_id))
    OR (university_id IS NOT NULL AND campus_id IS NOT NULL AND public.is_campus_admin(university_id, campus_id))
  );

DROP POLICY IF EXISTS reports_insert_own ON public.reports;
CREATE POLICY reports_insert_own ON public.reports FOR INSERT TO authenticated
  WITH CHECK (
    reporter_id = auth.uid()
    AND public.is_active_account()
    AND status = 'open'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

-- notifications (strictly own)
DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS notifications_update_own_read ON public.notifications;
CREATE POLICY notifications_update_own_read ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.is_active_account())
  WITH CHECK (user_id = auth.uid() AND public.is_active_account());

-- tinker_tasks (non-cash recognition task catalog)
DROP POLICY IF EXISTS tinker_tasks_select_anon ON public.tinker_tasks;
CREATE POLICY tinker_tasks_select_anon ON public.tinker_tasks FOR SELECT TO anon
  USING (is_active = true);

DROP POLICY IF EXISTS tinker_tasks_select_auth ON public.tinker_tasks;
CREATE POLICY tinker_tasks_select_auth ON public.tinker_tasks FOR SELECT TO authenticated
  USING (is_active = true OR public.is_super_admin());

-- tinker_task_completions (own only; written solely via RPC)
DROP POLICY IF EXISTS tinker_completions_select_own ON public.tinker_task_completions;
CREATE POLICY tinker_completions_select_own ON public.tinker_task_completions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- tinker_points_ledger (own read-only; written solely via RPC; immutable append-only)
DROP POLICY IF EXISTS tinker_ledger_select_own ON public.tinker_points_ledger;
CREATE POLICY tinker_ledger_select_own ON public.tinker_points_ledger FOR SELECT TO authenticated
  USING (user_id = auth.uid());
