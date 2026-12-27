-- =============================================================================
-- Tinkerly P0-A — Comprehensive RLS & Authorization Verification Suite
-- =============================================================================
-- Run in the Supabase SQL Editor (privileged context) AFTER applying BOTH:
--   1. supabase/migrations/20261226000001_p0a_foundation_schema.sql
--   2. supabase/migrations/20261226000002_p0a_seed_universities.sql
--
-- Executes strictly inside BEGIN ... ROLLBACK so zero synthetic records remain.
-- Uses exact expected SQLSTATE codes (NO blind WHEN OTHERS catches) so unrelated
-- SQL errors cannot be mistaken for successful authorization blocks.
--
-- Total checks: 42
--   1–10  : Anonymous access (active/inactive catalog, private tables, RPCs, is_super_admin)
--   11–26 : Authenticated student isolation, profile/role/verification/audit guards
--   27–35 : Campus admin privacy scoping, review queue, needs_info, approval sync, audit logs
--   36–38 : University admin scope, missing/non-active target profile checks
--   39–41 : Suspended account restrictions & active super_admin scope verification
--   42    : Schema constraints (review metadata, duplicate approved, post-verification lock)
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_upsa_id uuid;
  v_upsa_campus_id uuid;
  v_ug_id uuid;
  v_ug_legon_id uuid;
  v_ug_city_id uuid;
  v_inactive_uni_id uuid;
  v_inactive_campus_id uuid;
  v_active_campus_under_inactive_uni_id uuid;

  v_student_upsa uuid := gen_random_uuid();
  v_student_ug_legon uuid := gen_random_uuid();
  v_student_ug_city uuid := gen_random_uuid();
  v_student_ug_needs_info uuid := gen_random_uuid();
  v_student_missing_prof uuid := gen_random_uuid();
  v_student_suspended uuid := gen_random_uuid();
  v_campus_admin_legon uuid := gen_random_uuid();
  v_uni_admin_ug uuid := gen_random_uuid();
  v_active_super_admin uuid := gen_random_uuid();
  v_suspended_super_admin uuid := gen_random_uuid();

  v_sub_upsa uuid;
  v_sub_ug_legon uuid;
  v_sub_ug_city uuid;
  v_sub_ug_needs_info uuid;
  v_sub_admin_own uuid;
  v_sub_missing_prof uuid;
  v_sub_suspended_stu uuid;

  v_log_valid_legon uuid;
  v_log_valid_city uuid;
  v_log_valid_upsa uuid;
  v_log_missing_meta uuid;
  v_log_malformed_meta uuid;
  v_log_non_object_meta uuid;

  v_count integer;
  v_blocked boolean;
  v_prof_uni uuid;
  v_prof_campus uuid;
  v_err_code text;
BEGIN
  -- Pre-flight check: seeded universities and campuses must exist
  SELECT id INTO v_upsa_id FROM public.universities WHERE slug = 'upsa';
  SELECT id INTO v_upsa_campus_id FROM public.campuses WHERE university_id = v_upsa_id LIMIT 1;
  SELECT id INTO v_ug_id FROM public.universities WHERE slug = 'ug';
  SELECT id INTO v_ug_legon_id FROM public.campuses WHERE university_id = v_ug_id AND name = 'Legon Main Campus';
  SELECT id INTO v_ug_city_id FROM public.campuses WHERE university_id = v_ug_id AND name = 'Accra City Campus';

  IF v_upsa_id IS NULL OR v_upsa_campus_id IS NULL OR v_ug_id IS NULL OR v_ug_legon_id IS NULL OR v_ug_city_id IS NULL THEN
    RAISE EXCEPTION 'Run seed migration 20261226000002_p0a_seed_universities.sql first.';
  END IF;

  -- Synthetic inactive university + campuses (rolled back cleanly)
  INSERT INTO public.universities (name, slug, is_active)
  VALUES ('Synthetic Inactive University', 'rls-inactive-uni-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8), false)
  RETURNING id INTO v_inactive_uni_id;

  INSERT INTO public.campuses (university_id, name, location, is_active)
  VALUES (v_ug_id, 'Synthetic Inactive UG Campus', 'Accra', false)
  RETURNING id INTO v_inactive_campus_id;

  INSERT INTO public.campuses (university_id, name, location, is_active)
  VALUES (v_inactive_uni_id, 'Active Campus Under Inactive Uni', 'Accra', true)
  RETURNING id INTO v_active_campus_under_inactive_uni_id;

  -- Synthetic auth users (student_ug_legon intentionally has NULL university_id/campus_id)
  INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role)
  VALUES
    (v_student_upsa, 'rls_stu_upsa@example.test', jsonb_build_object('full_name', 'UPSA Student', 'phone_number', '+233240000001', 'university_id', v_upsa_id, 'campus_id', v_upsa_campus_id), 'authenticated', 'authenticated'),
    (v_student_ug_legon, 'rls_stu_ug_legon@example.test', jsonb_build_object('full_name', 'UG Legon Student', 'phone_number', '+233240000002'), 'authenticated', 'authenticated'),
    (v_student_ug_city, 'rls_stu_ug_city@example.test', jsonb_build_object('full_name', 'UG City Student', 'phone_number', '+233240000003', 'university_id', v_ug_id, 'campus_id', v_ug_city_id), 'authenticated', 'authenticated'),
    (v_student_ug_needs_info, 'rls_stu_ug_info@example.test', jsonb_build_object('full_name', 'UG Info Student', 'phone_number', '+233240000004', 'university_id', v_ug_id, 'campus_id', v_ug_legon_id), 'authenticated', 'authenticated'),
    (v_student_missing_prof, 'rls_stu_noprof@example.test', jsonb_build_object('full_name', 'No Profile Student'), 'authenticated', 'authenticated'),
    (v_student_suspended, 'rls_stu_susp@example.test', jsonb_build_object('full_name', 'Suspended Student', 'phone_number', '+233240000006', 'university_id', v_ug_id, 'campus_id', v_ug_legon_id), 'authenticated', 'authenticated'),
    (v_campus_admin_legon, 'rls_cadmin_legon@example.test', jsonb_build_object('full_name', 'UG Legon Campus Admin', 'university_id', v_ug_id, 'campus_id', v_ug_legon_id), 'authenticated', 'authenticated'),
    (v_uni_admin_ug, 'rls_uadmin_ug@example.test', jsonb_build_object('full_name', 'UG Uni Admin'), 'authenticated', 'authenticated'),
    (v_active_super_admin, 'rls_active_super@example.test', jsonb_build_object('full_name', 'Active Super Admin'), 'authenticated', 'authenticated'),
    (v_suspended_super_admin, 'rls_suspended_super@example.test', jsonb_build_object('full_name', 'Suspended Super Admin'), 'authenticated', 'authenticated');

  -- Provision scoped admin roles as trusted SQL
  INSERT INTO public.user_roles (user_id, role, university_id, campus_id)
  VALUES
    (v_campus_admin_legon, 'campus_admin', v_ug_id, v_ug_legon_id),
    (v_uni_admin_ug, 'university_admin', v_ug_id, NULL),
    (v_active_super_admin, 'super_admin', NULL, NULL),
    (v_suspended_super_admin, 'super_admin', NULL, NULL);

  -- Suspend test accounts and simulate a missing profile record for approval check
  UPDATE public.profiles SET account_status = 'suspended' WHERE id IN (v_suspended_super_admin, v_student_suspended);
  DELETE FROM public.profiles WHERE id = v_student_missing_prof;

  -- Verification submissions
  INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
  VALUES (v_student_upsa, v_upsa_id, v_upsa_campus_id, 'UPSA-T-001') RETURNING id INTO v_sub_upsa;

  INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
  VALUES (v_student_ug_legon, v_ug_id, v_ug_legon_id, 'UG-LEG-001') RETURNING id INTO v_sub_ug_legon;

  INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
  VALUES (v_student_ug_city, v_ug_id, v_ug_city_id, 'UG-CTY-001') RETURNING id INTO v_sub_ug_city;

  INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
  VALUES (v_student_ug_needs_info, v_ug_id, v_ug_legon_id, 'UG-INF-001') RETURNING id INTO v_sub_ug_needs_info;

  INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
  VALUES (v_campus_admin_legon, v_ug_id, v_ug_legon_id, 'UG-ADM-001') RETURNING id INTO v_sub_admin_own;

  INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
  VALUES (v_student_missing_prof, v_ug_id, v_ug_legon_id, 'UG-NOP-001') RETURNING id INTO v_sub_missing_prof;

  INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
  VALUES (v_student_suspended, v_ug_id, v_ug_legon_id, 'UG-SUS-001') RETURNING id INTO v_sub_suspended_stu;

  -- Synthetic audit_logs rows covering valid, missing, malformed, and non-object metadata
  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (v_active_super_admin, 'rls_seed_valid_legon', 'test', 'legon', jsonb_build_object('university_id', v_ug_id::text, 'campus_id', v_ug_legon_id::text))
  RETURNING id INTO v_log_valid_legon;

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (v_active_super_admin, 'rls_seed_valid_city', 'test', 'city', jsonb_build_object('university_id', v_ug_id::text, 'campus_id', v_ug_city_id::text))
  RETURNING id INTO v_log_valid_city;

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (v_active_super_admin, 'rls_seed_valid_upsa', 'test', 'upsa', jsonb_build_object('university_id', v_upsa_id::text, 'campus_id', v_upsa_campus_id::text))
  RETURNING id INTO v_log_valid_upsa;

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (v_active_super_admin, 'rls_seed_missing_meta', 'test', 'missing', '{}'::jsonb)
  RETURNING id INTO v_log_missing_meta;

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (v_active_super_admin, 'rls_seed_malformed_meta', 'test', 'malformed', '{"university_id": "not-a-uuid", "campus_id": "still-not-a-uuid"}'::jsonb)
  RETURNING id INTO v_log_malformed_meta;

  INSERT INTO public.audit_logs (actor_id, action, target_type, target_id, metadata)
  VALUES (v_active_super_admin, 'rls_seed_non_object_meta', 'test', 'scalar', '"scalar-metadata"'::jsonb)
  RETURNING id INTO v_log_non_object_meta;

  -- ===========================================================================
  -- SECTION 1: ANONYMOUS ACCESS (Checks 1–10)
  -- ===========================================================================
  PERFORM set_config('request.jwt.claims', '{}', true);
  SET LOCAL ROLE anon;

  -- Check 1: anon can SELECT active universities without invoking is_super_admin()
  SELECT count(*) INTO v_count FROM public.universities WHERE is_active = true;
  IF v_count < 5 THEN RAISE EXCEPTION 'FAIL 1: anon could not read seeded active universities (got %)', v_count; END IF;

  -- Check 2: anon can SELECT active campuses
  SELECT count(*) INTO v_count FROM public.campuses WHERE is_active = true;
  IF v_count < 6 THEN RAISE EXCEPTION 'FAIL 2: anon could not read seeded active campuses (got %)', v_count; END IF;

  -- Check 3: anon cannot SELECT inactive universities
  SELECT count(*) INTO v_count FROM public.universities WHERE id = v_inactive_uni_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 3: anon read inactive university'; END IF;

  -- Check 4: anon cannot SELECT inactive campuses OR active campus under inactive university
  SELECT count(*) INTO v_count
  FROM public.campuses
  WHERE id IN (v_inactive_campus_id, v_active_campus_under_inactive_uni_id);
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 4: anon read inactive campus or campus under inactive university'; END IF;

  -- Check 5: anon cannot execute is_super_admin()
  v_blocked := false;
  BEGIN
    PERFORM public.is_super_admin();
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 5: anon executed is_super_admin()'; END IF;

  -- Check 6: anon blocked from profiles
  v_blocked := false;
  BEGIN PERFORM count(*) FROM public.profiles; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 6: anon read profiles'; END IF;

  -- Check 7: anon blocked from user_roles
  v_blocked := false;
  BEGIN PERFORM count(*) FROM public.user_roles; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 7: anon read user_roles'; END IF;

  -- Check 8: anon blocked from verification_submissions
  v_blocked := false;
  BEGIN PERFORM count(*) FROM public.verification_submissions; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 8: anon read verification_submissions'; END IF;

  -- Check 9: anon blocked from audit_logs
  v_blocked := false;
  BEGIN PERFORM count(*) FROM public.audit_logs; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 9: anon read audit_logs'; END IF;

  -- Check 10: anon blocked from privileged RPCs
  v_blocked := false;
  BEGIN PERFORM public.review_verification_submission(v_sub_upsa, 'approved', 'anon'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 10a: anon executed review_verification_submission'; END IF;

  v_blocked := false;
  BEGIN PERFORM * FROM public.get_verification_review_queue(); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 10b: anon executed get_verification_review_queue'; END IF;

  RESET ROLE;

  -- ===========================================================================
  -- SECTION 2: AUTHENTICATED STUDENT ISOLATION & GUARDS (Checks 11–26)
  -- ===========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_student_upsa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Check 11: student can read active catalog records and cannot see inactive records
  SELECT count(*) INTO v_count FROM public.universities WHERE is_active = true;
  IF v_count < 5 THEN RAISE EXCEPTION 'FAIL 11a: student could not read active universities'; END IF;
  SELECT count(*) INTO v_count FROM public.universities WHERE id = v_inactive_uni_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 11b: student read inactive university'; END IF;
  SELECT count(*) INTO v_count FROM public.campuses WHERE is_active = true;
  IF v_count < 6 THEN RAISE EXCEPTION 'FAIL 11c: student could not read active campuses'; END IF;
  SELECT count(*) INTO v_count FROM public.campuses WHERE id IN (v_inactive_campus_id, v_active_campus_under_inactive_uni_id);
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 11d: student read inactive campus'; END IF;

  -- Check 12: student cannot SELECT another student's profile
  SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_student_ug_city;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 12: student read another student profile'; END IF;

  -- Check 13: student cannot UPDATE another student's profile
  UPDATE public.profiles SET full_name = 'HACKED' WHERE id = v_student_ug_city;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 13: student updated another student profile'; END IF;

  -- Check 14: student cannot alter own account_status
  v_blocked := false;
  BEGIN
    UPDATE public.profiles SET account_status = 'suspended' WHERE id = v_student_upsa;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 14: student modified own account_status'; END IF;

  -- Check 15: student cannot INSERT admin role
  v_blocked := false;
  BEGIN
    INSERT INTO public.user_roles (user_id, role) VALUES (v_student_upsa, 'super_admin');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 15: student inserted super_admin role'; END IF;

  -- Check 16: student cannot UPDATE own role
  v_blocked := false;
  BEGIN
    UPDATE public.user_roles SET role = 'super_admin' WHERE user_id = v_student_upsa;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 16: student updated own role'; END IF;

  -- Check 17: student cannot spoof approved status on verification insert
  v_blocked := false;
  BEGIN
    INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id, status)
    VALUES (v_student_upsa, v_upsa_id, v_upsa_campus_id, 'SPOOF-STATUS', 'approved');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 17: student inserted pre-approved verification'; END IF;

  -- Check 18: student cannot spoof reviewed_by on verification insert
  v_blocked := false;
  BEGIN
    INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id, reviewed_by)
    VALUES (v_student_upsa, v_upsa_id, v_upsa_campus_id, 'SPOOF-BY', v_active_super_admin);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 18: student spoofed reviewed_by'; END IF;

  -- Check 19: student cannot spoof reviewed_at on verification insert
  v_blocked := false;
  BEGIN
    INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id, reviewed_at)
    VALUES (v_student_upsa, v_upsa_id, v_upsa_campus_id, 'SPOOF-AT', now());
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 19: student spoofed reviewed_at'; END IF;

  -- Check 20: duplicate pending submission is blocked
  v_blocked := false;
  BEGIN
    INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
    VALUES (v_student_upsa, v_upsa_id, v_upsa_campus_id, 'UPSA-DUP-2');
  EXCEPTION WHEN unique_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 20: duplicate pending verification was allowed'; END IF;

  -- Check 21: submission against an inactive campus is blocked
  v_blocked := false;
  BEGIN
    INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
    VALUES (v_student_upsa, v_ug_id, v_inactive_campus_id, 'INACTIVE-C');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 21: student submitted verification for inactive campus'; END IF;

  -- Check 22: student cannot approve own verification via RPC
  v_blocked := false;
  BEGIN
    PERFORM public.review_verification_submission(v_sub_upsa, 'approved', 'self');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 22: student approved own verification'; END IF;

  -- Check 23: student cannot change enrolled university/campus while pending, CAN change browsing_campus_id
  v_blocked := false;
  BEGIN
    UPDATE public.profiles SET university_id = v_ug_id, campus_id = v_ug_legon_id WHERE id = v_student_upsa;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 23a: student changed university_id while verification pending'; END IF;

  UPDATE public.profiles SET browsing_campus_id = v_ug_city_id WHERE id = v_student_upsa;
  SELECT count(*) INTO v_count
  FROM public.profiles
  WHERE id = v_student_upsa AND browsing_campus_id = v_ug_city_id AND campus_id = v_upsa_campus_id;
  IF v_count <> 1 THEN RAISE EXCEPTION 'FAIL 23b: browsing_campus_id update failed or altered enrolled campus'; END IF;

  -- Check 24: student cannot read private audit_logs
  SELECT count(*) INTO v_count FROM public.audit_logs;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 24: student read audit_logs'; END IF;

  -- Check 25: student cannot INSERT, UPDATE, or DELETE audit_logs
  v_blocked := false;
  BEGIN INSERT INTO public.audit_logs (action, target_type) VALUES ('forge', 'test'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 25a: student inserted audit_log'; END IF;

  v_blocked := false;
  BEGIN UPDATE public.audit_logs SET action = 'tamper'; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 25b: student updated audit_log'; END IF;

  v_blocked := false;
  BEGIN DELETE FROM public.audit_logs; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 25c: student deleted audit_log'; END IF;

  -- Check 26: student cannot call get_verification_review_queue()
  v_blocked := false;
  BEGIN
    PERFORM * FROM public.get_verification_review_queue();
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 26: student accessed verification review queue'; END IF;

  RESET ROLE;

  -- ===========================================================================
  -- SECTION 3: CAMPUS ADMIN (UG Legon ONLY) (Checks 27–35)
  -- ===========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_campus_admin_legon, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Check 27: campus_admin cannot read student profiles (including phone_number) for unverified campus selectors
  SELECT count(*) INTO v_count
  FROM public.profiles
  WHERE id IN (v_student_ug_needs_info, v_student_ug_legon, v_student_upsa);
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 27: campus_admin read student profiles directly (privacy leak)'; END IF;

  -- Check 28: get_verification_review_queue() returns strictly UG Legon scope rows
  SELECT count(*) INTO v_count
  FROM public.get_verification_review_queue()
  WHERE university_id <> v_ug_id OR campus_id <> v_ug_legon_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 28a: review queue leaked out-of-scope submissions'; END IF;

  SELECT count(*) INTO v_count
  FROM public.get_verification_review_queue()
  WHERE submission_id = v_sub_ug_legon AND full_name = 'UG Legon Student';
  IF v_count <> 1 THEN RAISE EXCEPTION 'FAIL 28b: review queue missing authorized UG Legon row/full_name'; END IF;

  -- Check 29: campus_admin cannot view or review UG Accra City Campus OR UPSA
  SELECT count(*) INTO v_count FROM public.verification_submissions WHERE id IN (v_sub_ug_city, v_sub_upsa);
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 29a: campus_admin viewed out-of-scope submissions'; END IF;

  v_blocked := false;
  BEGIN PERFORM public.review_verification_submission(v_sub_ug_city, 'approved', 'wrong campus'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 29b: campus_admin reviewed UG Accra City submission'; END IF;

  v_blocked := false;
  BEGIN PERFORM public.review_verification_submission(v_sub_upsa, 'approved', 'wrong uni'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 29c: campus_admin reviewed UPSA submission'; END IF;

  -- Check 30: campus_admin cannot approve own submission
  v_blocked := false;
  BEGIN
    PERFORM public.review_verification_submission(v_sub_admin_own, 'approved', 'self');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 30: campus_admin approved own submission'; END IF;

  -- Check 31: needs_info transition succeeds and keeps student locked against duplicate/campus change
  PERFORM public.review_verification_submission(v_sub_ug_needs_info, 'needs_info', 'Upload clearer ID ref');
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_student_ug_needs_info, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_blocked := false;
  BEGIN
    INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
    VALUES (v_student_ug_needs_info, v_ug_id, v_ug_legon_id, 'UG-INF-DUP');
  EXCEPTION WHEN unique_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 31a: student with needs_info created duplicate open submission'; END IF;

  v_blocked := false;
  BEGIN
    UPDATE public.profiles SET university_id = v_upsa_id, campus_id = v_upsa_campus_id WHERE id = v_student_ug_needs_info;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 31b: student with needs_info altered university_id/campus_id'; END IF;

  RESET ROLE;

  -- Re-assume campus_admin role for checks 32–35
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_campus_admin_legon, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Check 32: valid approval updates NULL profile university/campus AND writes exactly 1 audit_logs entry
  PERFORM public.review_verification_submission(v_sub_ug_legon, 'approved', 'Verified at Legon desk');
  SELECT count(*) INTO v_count
  FROM public.audit_logs
  WHERE action = 'verification_reviewed' AND target_id = v_sub_ug_legon::text;
  IF v_count <> 1 THEN RAISE EXCEPTION 'FAIL 32a: audit log missing after valid approval'; END IF;

  -- Check 33: invalid & duplicate review transitions blocked with explicit SQLSTATEs
  v_blocked := false;
  BEGIN PERFORM public.review_verification_submission(v_sub_ug_legon, 'rejected', 'post-approval'); EXCEPTION WHEN object_not_in_prerequisite_state THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 33a: approved submission transitioned to rejected'; END IF;

  v_blocked := false;
  BEGIN PERFORM public.review_verification_submission(v_sub_ug_needs_info, 'needs_info', 'dup'); EXCEPTION WHEN object_not_in_prerequisite_state THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 33b: duplicate needs_info decision allowed'; END IF;

  v_blocked := false;
  BEGIN PERFORM public.review_verification_submission(v_sub_ug_city, 'pending', 'invalid'); EXCEPTION WHEN invalid_parameter_value THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 33c: invalid decision status pending allowed'; END IF;

  -- Check 34: audit_logs query with valid, missing, malformed, and scalar metadata does NOT error and returns only UG Legon rows
  SELECT count(*) INTO v_count
  FROM public.audit_logs
  WHERE id IN (v_log_valid_legon, v_log_valid_city, v_log_valid_upsa, v_log_missing_meta, v_log_malformed_meta, v_log_non_object_meta);
  IF v_count <> 1 THEN RAISE EXCEPTION 'FAIL 34: campus_admin audit_logs expected 1 valid UG Legon row, got %', v_count; END IF;

  -- Check 35: admin cannot UPDATE or DELETE immutable audit_logs
  v_blocked := false;
  BEGIN UPDATE public.audit_logs SET action = 'edited' WHERE target_id = v_sub_ug_legon::text; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 35a: campus_admin updated audit_log'; END IF;

  v_blocked := false;
  BEGIN DELETE FROM public.audit_logs WHERE target_id = v_sub_ug_legon::text; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 35b: campus_admin deleted audit_log'; END IF;

  RESET ROLE;

  -- Verify check 32b as owner: profile university_id & campus_id actually updated accurately
  SELECT university_id, campus_id INTO v_prof_uni, v_prof_campus
  FROM public.profiles
  WHERE id = v_student_ug_legon;
  IF v_prof_uni IS DISTINCT FROM v_ug_id OR v_prof_campus IS DISTINCT FROM v_ug_legon_id THEN
    RAISE EXCEPTION 'FAIL 32b: approved verification did not update profile university_id/campus_id accurately';
  END IF;

  -- ===========================================================================
  -- SECTION 4: UNIVERSITY ADMIN (UG ONLY) & TARGET PROFILE CHECKS (Checks 36–38)
  -- ===========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uni_admin_ug, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Check 36: uni_admin cannot read student profiles directly, CAN approve UG City, CANNOT view/review UPSA
  SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_student_ug_city;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 36a: university_admin read student profile directly'; END IF;

  PERFORM public.review_verification_submission(v_sub_ug_city, 'approved', 'Verified by UG uni admin');

  SELECT count(*) INTO v_count FROM public.verification_submissions WHERE id = v_sub_upsa;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 36b: UG university_admin viewed UPSA submission'; END IF;

  v_blocked := false;
  BEGIN PERFORM public.review_verification_submission(v_sub_upsa, 'approved', 'wrong uni'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 36c: UG university_admin reviewed UPSA submission'; END IF;

  -- Check 37: uni_admin sees both valid UG audit logs only (not UPSA, missing, malformed, or scalar)
  SELECT count(*) INTO v_count
  FROM public.audit_logs
  WHERE id IN (v_log_valid_legon, v_log_valid_city, v_log_valid_upsa, v_log_missing_meta, v_log_malformed_meta, v_log_non_object_meta);
  IF v_count <> 2 THEN RAISE EXCEPTION 'FAIL 37: UG university_admin expected 2 UG audit rows, got %', v_count; END IF;

  -- Check 38: approving missing or non-active target profile fails explicitly
  v_blocked := false;
  BEGIN
    PERFORM public.review_verification_submission(v_sub_missing_prof, 'approved', 'missing profile');
  EXCEPTION WHEN no_data_found THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 38a: approval succeeded despite missing target profile'; END IF;

  v_blocked := false;
  BEGIN
    PERFORM public.review_verification_submission(v_sub_suspended_stu, 'approved', 'suspended student');
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 38b: approval succeeded for suspended student account'; END IF;

  RESET ROLE;

  -- ===========================================================================
  -- SECTION 5: SUSPENDED ACCOUNTS & SUPER ADMIN SCOPE (Checks 39–41)
  -- ===========================================================================
  -- Check 39: suspended student cannot mutate own profile or submit verification
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_student_suspended, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  UPDATE public.profiles SET full_name = 'SHOULD NOT SAVE' WHERE id = v_student_suspended;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 39a: suspended student updated own profile'; END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id)
    VALUES (v_student_suspended, v_ug_id, v_ug_legon_id, 'SUSP-NEW-1');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 39b: suspended student inserted verification submission'; END IF;

  RESET ROLE;

  -- Check 40: suspended super_admin loses ALL admin privileges immediately
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_suspended_super_admin, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.universities WHERE id = v_inactive_uni_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 40a: suspended super_admin saw inactive university'; END IF;

  SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_student_upsa;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 40b: suspended super_admin read another profile'; END IF;

  SELECT count(*) INTO v_count FROM public.verification_submissions;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 40c: suspended super_admin read verification_submissions'; END IF;

  SELECT count(*) INTO v_count FROM public.audit_logs;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 40d: suspended super_admin read audit_logs'; END IF;

  v_blocked := false;
  BEGIN PERFORM public.review_verification_submission(v_sub_upsa, 'approved', 'suspended'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 40e: suspended super_admin executed review RPC'; END IF;

  v_blocked := false;
  BEGIN PERFORM * FROM public.get_verification_review_queue(); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 40f: suspended super_admin executed review queue RPC'; END IF;

  RESET ROLE;

  -- Check 41: active super_admin retains full intended scope
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_active_super_admin, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.universities WHERE id = v_inactive_uni_id;
  IF v_count <> 1 THEN RAISE EXCEPTION 'FAIL 41a: active super_admin could not see inactive university'; END IF;

  SELECT count(*) INTO v_count FROM public.campuses WHERE id = v_inactive_campus_id;
  IF v_count <> 1 THEN RAISE EXCEPTION 'FAIL 41b: active super_admin could not see inactive campus'; END IF;

  SELECT count(*) INTO v_count
  FROM public.audit_logs
  WHERE id IN (v_log_valid_legon, v_log_valid_city, v_log_valid_upsa, v_log_missing_meta, v_log_malformed_meta, v_log_non_object_meta);
  IF v_count <> 6 THEN RAISE EXCEPTION 'FAIL 41c: active super_admin expected all 6 synthetic audit logs, got %', v_count; END IF;

  SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_student_upsa;
  IF v_count <> 1 THEN RAISE EXCEPTION 'FAIL 41d: active super_admin could not read profiles'; END IF;

  RESET ROLE;

  -- ===========================================================================
  -- SECTION 6: SCHEMA CONSTRAINTS & VERIFIED LOCK (Check 42)
  -- ===========================================================================
  -- Check 42a: approved row without reviewed_at rejected by CHECK constraint (23514)
  v_blocked := false;
  BEGIN
    INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id, status, reviewed_at)
    VALUES (v_student_upsa, v_upsa_id, v_upsa_campus_id, 'BAD-META', 'approved', NULL);
  EXCEPTION WHEN check_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 42a: approved submission without reviewed_at passed CHECK constraint'; END IF;

  -- Check 42b: duplicate approved submission per user rejected by unique index (23505)
  v_blocked := false;
  BEGIN
    INSERT INTO public.verification_submissions (user_id, university_id, campus_id, student_id, status, reviewed_at, reviewed_by)
    VALUES (v_student_ug_legon, v_ug_id, v_ug_legon_id, 'DUP-APPR', 'approved', now(), v_campus_admin_legon);
  EXCEPTION WHEN unique_violation THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 42b: duplicate approved submission was allowed'; END IF;

  -- Check 42c: verified student still locked out of modifying enrolled university_id/campus_id
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_student_ug_legon, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_blocked := false;
  BEGIN
    UPDATE public.profiles SET university_id = v_upsa_id, campus_id = v_upsa_campus_id WHERE id = v_student_ug_legon;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 42c: verified student altered university_id/campus_id'; END IF;

  RESET ROLE;

  RAISE NOTICE 'ALL 42 P0-A SECURITY CHECKS PASSED (transaction rolling back cleanly).';
END $$;

ROLLBACK;
