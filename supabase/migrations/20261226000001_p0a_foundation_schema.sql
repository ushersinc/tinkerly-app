-- =============================================================================
-- Tinkerly P0-A — Foundational Database Schema, RBAC & Row Level Security
-- =============================================================================
-- Scope: universities, campuses, profiles, user_roles, verification_submissions,
--        audit_logs.
-- Note:  Email OTP in Supabase Auth confirms EMAIL OWNERSHIP ONLY.
--        It NEVER grants verified student status. Student verification requires
--        a record in `verification_submissions` approved by an authorised admin.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Domain Enums
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'app_role'
  ) THEN
    CREATE TYPE public.app_role AS ENUM (
      'student',
      'campus_admin',
      'university_admin',
      'super_admin'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'account_status'
  ) THEN
    CREATE TYPE public.account_status AS ENUM (
      'active',
      'deactivated',
      'suspended',
      'deletion_requested'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'verification_status'
  ) THEN
    CREATE TYPE public.verification_status AS ENUM (
      'pending',
      'approved',
      'rejected',
      'needs_info'
    );
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------

-- A. universities
CREATE TABLE IF NOT EXISTS public.universities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 160),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- B. campuses
CREATE TABLE IF NOT EXISTS public.campuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 160),
  location text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Supports composite FKs so a campus can never be paired with a wrong university
  CONSTRAINT campuses_id_university_unique UNIQUE (id, university_id),
  CONSTRAINT campuses_university_name_unique UNIQUE (university_id, name)
);

-- C. profiles (strictly 1:1 with auth.users)
-- Separates institutional identity (university_id, campus_id) from exploration (browsing_campus_id).
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text CHECK (full_name IS NULL OR char_length(trim(full_name)) BETWEEN 1 AND 120),
  username text UNIQUE CHECK (
    username IS NULL OR username ~ '^[a-z0-9_]{3,30}$'
  ),
  avatar_url text CHECK (
    avatar_url IS NULL OR avatar_url ~ '^https?://'
  ),
  university_id uuid REFERENCES public.universities(id) ON DELETE RESTRICT,
  campus_id uuid,
  browsing_campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL,
  phone_number text CHECK (
    phone_number IS NULL OR char_length(trim(phone_number)) BETWEEN 7 AND 25
  ),
  account_status public.account_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Either both university_id and campus_id are NULL, or campus_id belongs to university_id
  CONSTRAINT profiles_campus_matches_university CHECK (
    (university_id IS NULL AND campus_id IS NULL)
    OR (university_id IS NOT NULL AND campus_id IS NOT NULL)
  ),
  CONSTRAINT profiles_campus_university_fk
    FOREIGN KEY (campus_id, university_id)
    REFERENCES public.campuses(id, university_id)
    ON DELETE RESTRICT
);

-- D. user_roles (authoritative RBAC; never writable by ordinary clients)
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  university_id uuid REFERENCES public.universities(id) ON DELETE CASCADE,
  campus_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_roles_scope_check CHECK (
    (role = 'super_admin' AND university_id IS NULL AND campus_id IS NULL)
    OR (role = 'university_admin' AND university_id IS NOT NULL AND campus_id IS NULL)
    OR (role = 'campus_admin' AND university_id IS NOT NULL AND campus_id IS NOT NULL)
    OR (role = 'student' AND (
      (university_id IS NULL AND campus_id IS NULL)
      OR (university_id IS NOT NULL AND campus_id IS NOT NULL)
      OR (university_id IS NOT NULL AND campus_id IS NULL)
    ))
  ),
  CONSTRAINT user_roles_campus_university_fk
    FOREIGN KEY (campus_id, university_id)
    REFERENCES public.campuses(id, university_id)
    ON DELETE CASCADE
);

-- Prevent duplicate scoped role assignments (NULL-safe unique indexes)
CREATE UNIQUE INDEX IF NOT EXISTS user_roles_unique_global
  ON public.user_roles (user_id, role)
  WHERE university_id IS NULL AND campus_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS user_roles_unique_university
  ON public.user_roles (user_id, role, university_id)
  WHERE university_id IS NOT NULL AND campus_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS user_roles_unique_campus
  ON public.user_roles (user_id, role, university_id, campus_id)
  WHERE university_id IS NOT NULL AND campus_id IS NOT NULL;

-- E. verification_submissions (private; never exposed to unauthenticated or other students)
CREATE TABLE IF NOT EXISTS public.verification_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE RESTRICT,
  campus_id uuid NOT NULL,
  -- Stores student ID reference label only; NEVER store university portal passwords.
  student_id text NOT NULL CHECK (char_length(trim(student_id)) BETWEEN 3 AND 80),
  status public.verification_status NOT NULL DEFAULT 'pending',
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT verification_campus_university_fk
    FOREIGN KEY (campus_id, university_id)
    REFERENCES public.campuses(id, university_id)
    ON DELETE RESTRICT,
  CONSTRAINT verification_review_metadata_check CHECK (
    (status = 'pending' AND reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (status IN ('approved', 'rejected', 'needs_info') AND reviewed_at IS NOT NULL)
  )
);

-- Enforce at most one open verification submission (pending or needs_info) and one approved
-- enrolment per user (prevents duplicate review spam or overwriting an already-verified university).
DROP INDEX IF EXISTS public.verification_one_pending_per_user;
CREATE UNIQUE INDEX IF NOT EXISTS verification_one_open_per_user
  ON public.verification_submissions (user_id)
  WHERE status IN ('pending', 'needs_info');

CREATE UNIQUE INDEX IF NOT EXISTS verification_one_approved_per_user
  ON public.verification_submissions (user_id)
  WHERE status = 'approved';

-- F. audit_logs (immutable, append-only security record)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (char_length(trim(action)) BETWEEN 2 AND 120),
  target_type text NOT NULL CHECK (char_length(trim(target_type)) BETWEEN 2 AND 60),
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_campuses_university_id
  ON public.campuses (university_id);

CREATE INDEX IF NOT EXISTS idx_profiles_university_campus
  ON public.profiles (university_id, campus_id);

CREATE INDEX IF NOT EXISTS idx_profiles_browsing_campus
  ON public.profiles (browsing_campus_id);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id
  ON public.user_roles (user_id);

CREATE INDEX IF NOT EXISTS idx_user_roles_scope
  ON public.user_roles (role, university_id, campus_id);

CREATE INDEX IF NOT EXISTS idx_verification_user_id
  ON public.verification_submissions (user_id);

CREATE INDEX IF NOT EXISTS idx_verification_status_scope
  ON public.verification_submissions (status, university_id, campus_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON public.audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id
  ON public.audit_logs (actor_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_target
  ON public.audit_logs (target_type, target_id);

-- -----------------------------------------------------------------------------
-- 4. Security Helper Functions (SECURITY DEFINER + locked search_path)
-- -----------------------------------------------------------------------------
-- Active-account check so suspended/deactivated/deletion-requested admins lose privileges immediately.
CREATE OR REPLACE FUNCTION public.is_active_account()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_active_account() AND EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'super_admin'
      AND ur.university_id IS NULL
      AND ur.campus_id IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_university_admin(target_university_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_active_account() AND target_university_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'university_admin'
      AND ur.university_id = target_university_id
      AND ur.campus_id IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_campus_admin(
  target_university_id uuid,
  target_campus_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_active_account()
    AND target_university_id IS NOT NULL
    AND target_campus_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role = 'campus_admin'
        AND ur.university_id = target_university_id
        AND ur.campus_id = target_campus_id
    );
$$;

CREATE OR REPLACE FUNCTION public.has_admin_scope(
  target_university_id uuid,
  target_campus_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_super_admin()
    OR public.is_university_admin(target_university_id)
    OR public.is_campus_admin(target_university_id, target_campus_id);
$$;

CREATE OR REPLACE FUNCTION public.has_any_admin_role()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_active_account() AND EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('campus_admin', 'university_admin', 'super_admin')
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_account() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_university_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_campus_admin(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_admin_scope(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_any_admin_role() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_active_account() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_university_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_campus_admin(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_admin_scope(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_any_admin_role() TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Triggers & Integrity Guards
-- -----------------------------------------------------------------------------

-- 5a. Keep profiles.updated_at current
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5b. Protect privileged profile fields (even if a client crafts a raw PostgREST update)
CREATE OR REPLACE FUNCTION public.guard_profile_privileged_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  has_locked_verification boolean;
  is_trusted_admin boolean;
BEGIN
  -- Allow server/service_role or internal SQL migrations (auth.uid() IS NULL)
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  is_trusted_admin := public.is_super_admin();

  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Profile ID cannot be modified.' USING ERRCODE = '42501';
  END IF;

  IF NEW.account_status IS DISTINCT FROM OLD.account_status AND NOT is_trusted_admin THEN
    RAISE EXCEPTION 'account_status cannot be modified directly by users.' USING ERRCODE = '42501';
  END IF;

  -- Prevent changing enrolled university/campus while verification is pending, needs_info, or approved.
  -- Allow atomic profile sync during review_verification_submission strictly when caller
  -- actually has admin scope for the target campus/university and is not self-updating.
  IF (NEW.university_id IS DISTINCT FROM OLD.university_id
      OR NEW.campus_id IS DISTINCT FROM OLD.campus_id)
     AND NOT is_trusted_admin THEN
    IF current_setting('tinkerly.in_review_rpc', true) = 'true'
       AND NEW.id <> auth.uid()
       AND NEW.university_id IS NOT NULL
       AND NEW.campus_id IS NOT NULL
       AND public.has_admin_scope(NEW.university_id, NEW.campus_id) THEN
      RETURN NEW;
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.verification_submissions vs
      WHERE vs.user_id = OLD.id
        AND vs.status IN ('pending', 'needs_info', 'approved')
    ) INTO has_locked_verification;

    IF has_locked_verification THEN
      RAISE EXCEPTION 'University and campus are locked while verification is pending, needs info, or approved. Submit a support request.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_guard_privileged ON public.profiles;
CREATE TRIGGER trg_profiles_guard_privileged
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_privileged_fields();

-- 5c. Prevent mutation or deletion of audit_logs (immutable append-only)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and cannot be updated or deleted.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- 5d. Auto-create ONE profile + default 'student' role when a new Auth user signs up.
-- NEVER trusts role or verification status from client user metadata.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_full_name text;
  v_phone text;
  v_uni_id uuid;
  v_campus_id uuid;
  v_valid_campus boolean := false;
BEGIN
  v_full_name := NULLIF(trim(COALESCE(meta->>'full_name', '')), '');
  IF v_full_name IS NOT NULL THEN
    v_full_name := left(v_full_name, 120);
  END IF;

  v_phone := NULLIF(trim(COALESCE(meta->>'phone_number', '')), '');
  IF v_phone IS NOT NULL AND (char_length(v_phone) < 7 OR char_length(v_phone) > 25) THEN
    v_phone := NULL;
  END IF;

  -- Safely parse optional university_id / campus_id from signup metadata
  BEGIN
    IF NULLIF(trim(COALESCE(meta->>'university_id', '')), '') IS NOT NULL THEN
      v_uni_id := (meta->>'university_id')::uuid;
    END IF;
    IF NULLIF(trim(COALESCE(meta->>'campus_id', '')), '') IS NOT NULL THEN
      v_campus_id := (meta->>'campus_id')::uuid;
    END IF;
  EXCEPTION WHEN invalid_text_representation THEN
    v_uni_id := NULL;
    v_campus_id := NULL;
  END;

  IF v_uni_id IS NOT NULL AND v_campus_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.campuses c
      JOIN public.universities u ON u.id = c.university_id
      WHERE c.id = v_campus_id
        AND c.university_id = v_uni_id
        AND c.is_active = true
        AND u.is_active = true
    ) INTO v_valid_campus;
  END IF;

  IF NOT v_valid_campus THEN
    v_uni_id := NULL;
    v_campus_id := NULL;
  END IF;

  INSERT INTO public.profiles (
    id,
    full_name,
    university_id,
    campus_id,
    browsing_campus_id,
    phone_number,
    account_status
  ) VALUES (
    NEW.id,
    v_full_name,
    v_uni_id,
    v_campus_id,
    v_campus_id,
    v_phone,
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  -- Always assign baseline 'student' role only. Admin roles require trusted provisioning.
  INSERT INTO public.user_roles (user_id, role, university_id, campus_id)
  VALUES (NEW.id, 'student', NULL, NULL)
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- Defense-in-depth: revoke direct PUBLIC execute privileges on trigger functions.
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_profile_privileged_fields() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prevent_audit_log_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- 6. Trusted RPCs for Privileged Workflows
-- -----------------------------------------------------------------------------

-- Scoped, privacy-minimal verification review queue for authorised admins.
-- Returns ONLY fields needed to review submitted evidence (explicitly omits phone_number,
-- avatar_url, username, browsing_campus_id, and account_status).
CREATE OR REPLACE FUNCTION public.get_verification_review_queue()
RETURNS TABLE (
  submission_id uuid,
  user_id uuid,
  full_name text,
  university_id uuid,
  campus_id uuid,
  student_id text,
  status public.verification_status,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_any_admin_role() THEN
    RAISE EXCEPTION 'Not authorised to access verification review queue.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    vs.id AS submission_id,
    vs.user_id,
    p.full_name,
    vs.university_id,
    vs.campus_id,
    vs.student_id,
    vs.status,
    vs.submitted_at,
    vs.reviewed_at,
    vs.reviewed_by
  FROM public.verification_submissions vs
  LEFT JOIN public.profiles p ON p.id = vs.user_id
  WHERE public.has_admin_scope(vs.university_id, vs.campus_id)
  ORDER BY vs.submitted_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_verification_review_queue() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_verification_review_queue() TO authenticated;

-- Review a verification submission atomically (forbids self-approval, enforces scope, writes audit log)
CREATE OR REPLACE FUNCTION public.review_verification_submission(
  p_submission_id uuid,
  p_new_status public.verification_status,
  p_note text DEFAULT NULL
)
RETURNS public.verification_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_sub public.verification_submissions;
  v_profile_status public.account_status;
  v_updated public.verification_submissions;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  -- Check admin role FIRST to avoid leaking whether an arbitrary submission UUID exists.
  IF NOT public.has_any_admin_role() THEN
    RAISE EXCEPTION 'Not authorised to review verification submissions.' USING ERRCODE = '42501';
  END IF;

  IF p_submission_id IS NULL THEN
    RAISE EXCEPTION 'Verification submission ID is required.' USING ERRCODE = '22023';
  END IF;

  IF p_new_status IS NULL OR p_new_status NOT IN ('approved', 'rejected', 'needs_info') THEN
    RAISE EXCEPTION 'Invalid review decision status.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sub
  FROM public.verification_submissions
  WHERE id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Verification submission not found.' USING ERRCODE = 'P0002';
  END IF;

  -- Self-approval is strictly forbidden even if caller holds an admin role.
  IF v_sub.user_id = v_actor THEN
    RAISE EXCEPTION 'You cannot review or approve your own verification submission.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.has_admin_scope(v_sub.university_id, v_sub.campus_id) THEN
    RAISE EXCEPTION 'Not authorised to review verification submissions for this campus.'
      USING ERRCODE = '42501';
  END IF;

  IF v_sub.status NOT IN ('pending', 'needs_info') THEN
    RAISE EXCEPTION 'Only pending or needs_info submissions can be reviewed.'
      USING ERRCODE = '55000';
  END IF;

  IF v_sub.status = p_new_status THEN
    RAISE EXCEPTION 'Verification submission already has status %.', p_new_status
      USING ERRCODE = '55000';
  END IF;

  -- Lock enrolled university/campus onto profile BEFORE flipping submission status to approved.
  -- Detect missing or non-active target profiles instead of failing silently.
  IF p_new_status = 'approved' THEN
    SELECT p.account_status INTO v_profile_status
    FROM public.profiles p
    WHERE p.id = v_sub.user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target student profile record not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_profile_status <> 'active' THEN
      RAISE EXCEPTION 'Cannot approve verification for a non-active account.'
        USING ERRCODE = '55000';
    END IF;

    PERFORM set_config('tinkerly.in_review_rpc', 'true', true);
    UPDATE public.profiles
    SET university_id = v_sub.university_id,
        campus_id = v_sub.campus_id,
        browsing_campus_id = COALESCE(browsing_campus_id, v_sub.campus_id)
    WHERE id = v_sub.user_id;
    PERFORM set_config('tinkerly.in_review_rpc', 'false', true);
  END IF;

  UPDATE public.verification_submissions
  SET status = p_new_status,
      reviewed_at = now(),
      reviewed_by = v_actor
  WHERE id = p_submission_id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (
    v_actor,
    'verification_reviewed',
    'verification_submission',
    p_submission_id::text,
    jsonb_build_object(
      'decision', p_new_status,
      'previous_status', v_sub.status,
      'university_id', v_sub.university_id,
      'campus_id', v_sub.campus_id,
      'note', left(COALESCE(trim(p_note), ''), 300)
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.review_verification_submission(uuid, public.verification_status, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_verification_submission(uuid, public.verification_status, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. Least-Privilege Grants
-- -----------------------------------------------------------------------------
REVOKE ALL ON public.universities FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.campuses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.user_roles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.verification_submissions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.audit_logs FROM PUBLIC, anon, authenticated;

-- Public directory (active rows only via RLS) for registration dropdowns
GRANT SELECT ON public.universities TO anon, authenticated;
GRANT SELECT ON public.campuses TO anon, authenticated;

-- Authenticated profile access (column-level UPDATE prevents mutating account_status/id/timestamps)
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (
  full_name,
  username,
  avatar_url,
  phone_number,
  university_id,
  campus_id,
  browsing_campus_id
) ON public.profiles TO authenticated;

-- Roles: strictly read-only for clients
GRANT SELECT ON public.user_roles TO authenticated;

-- Verification submissions: students submit pending rows & read own; admins read scoped rows and review via RPC
GRANT SELECT ON public.verification_submissions TO authenticated;
GRANT INSERT (user_id, university_id, campus_id, student_id) ON public.verification_submissions TO authenticated;

-- Audit logs: read-only for authorised admins; NO INSERT/UPDATE/DELETE from client roles
GRANT SELECT ON public.audit_logs TO authenticated;

-- -----------------------------------------------------------------------------
-- 8. Row Level Security (RLS) Policies
-- -----------------------------------------------------------------------------
ALTER TABLE public.universities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- universities (split anon vs authenticated so anon NEVER invokes public.is_super_admin())
DROP POLICY IF EXISTS universities_select_active ON public.universities;
DROP POLICY IF EXISTS universities_select_anon ON public.universities;
CREATE POLICY universities_select_anon
  ON public.universities FOR SELECT
  TO anon
  USING (is_active = true);

DROP POLICY IF EXISTS universities_select_authenticated ON public.universities;
CREATE POLICY universities_select_authenticated
  ON public.universities FOR SELECT
  TO authenticated
  USING (is_active = true OR public.is_super_admin());

DROP POLICY IF EXISTS universities_super_admin_write ON public.universities;
CREATE POLICY universities_super_admin_write
  ON public.universities FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- campuses (split anon vs authenticated so anon NEVER invokes public.is_super_admin())
DROP POLICY IF EXISTS campuses_select_active ON public.campuses;
DROP POLICY IF EXISTS campuses_select_anon ON public.campuses;
CREATE POLICY campuses_select_anon
  ON public.campuses FOR SELECT
  TO anon
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1
      FROM public.universities u
      WHERE u.id = campuses.university_id
        AND u.is_active = true
    )
  );

DROP POLICY IF EXISTS campuses_select_authenticated ON public.campuses;
CREATE POLICY campuses_select_authenticated
  ON public.campuses FOR SELECT
  TO authenticated
  USING (
    (
      is_active = true
      AND EXISTS (
        SELECT 1
        FROM public.universities u
        WHERE u.id = campuses.university_id
          AND u.is_active = true
      )
    )
    OR public.is_super_admin()
  );

DROP POLICY IF EXISTS campuses_super_admin_write ON public.campuses;
CREATE POLICY campuses_super_admin_write
  ON public.campuses FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- profiles
-- Students can read their own profile (including account_status).
-- Campus/university admins CANNOT read student profiles or phone_number simply because
-- a student selected their campus; verification review uses get_verification_review_queue().
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS profiles_select_admin_scoped ON public.profiles;
CREATE POLICY profiles_select_admin_scoped
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid() AND public.is_active_account())
  WITH CHECK (id = auth.uid() AND public.is_active_account());

-- user_roles (students read own roles; scoped admins read scoped admin roles; NO client writes)
DROP POLICY IF EXISTS user_roles_select_own ON public.user_roles;
CREATE POLICY user_roles_select_own
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS user_roles_select_admin_scoped ON public.user_roles;
CREATE POLICY user_roles_select_admin_scoped
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR (university_id IS NOT NULL AND public.is_university_admin(university_id))
    OR (university_id IS NOT NULL AND campus_id IS NOT NULL AND public.is_campus_admin(university_id, campus_id))
  );

-- verification_submissions
DROP POLICY IF EXISTS verification_select_own ON public.verification_submissions;
CREATE POLICY verification_select_own
  ON public.verification_submissions FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS verification_select_admin_scoped ON public.verification_submissions;
CREATE POLICY verification_select_admin_scoped
  ON public.verification_submissions FOR SELECT
  TO authenticated
  USING (public.has_admin_scope(university_id, campus_id));

DROP POLICY IF EXISTS verification_insert_own_pending ON public.verification_submissions;
CREATE POLICY verification_insert_own_pending
  ON public.verification_submissions FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_active_account()
    AND status = 'pending'
    AND reviewed_at IS NULL
    AND reviewed_by IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.campuses c
      JOIN public.universities u ON u.id = c.university_id
      WHERE c.id = verification_submissions.campus_id
        AND c.university_id = verification_submissions.university_id
        AND c.is_active = true
        AND u.is_active = true
    )
  );

-- audit_logs (read-only for authorised admins; super_admin sees all; uni/campus admins use CASE-safe UUID casts)
DROP POLICY IF EXISTS audit_logs_select_super_admin ON public.audit_logs;
CREATE POLICY audit_logs_select_super_admin
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

DROP POLICY IF EXISTS audit_logs_select_scoped_admin ON public.audit_logs;
CREATE POLICY audit_logs_select_scoped_admin
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (
    public.has_any_admin_role()
    AND (
      public.is_university_admin(
        CASE
          WHEN (metadata->>'university_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN (metadata->>'university_id')::uuid
          ELSE NULL
        END
      )
      OR public.is_campus_admin(
        CASE
          WHEN (metadata->>'university_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN (metadata->>'university_id')::uuid
          ELSE NULL
        END,
        CASE
          WHEN (metadata->>'campus_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN (metadata->>'campus_id')::uuid
          ELSE NULL
        END
      )
    )
  );
