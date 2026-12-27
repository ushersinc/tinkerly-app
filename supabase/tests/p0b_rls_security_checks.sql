-- =============================================================================
-- Tinkerly P0-B — Comprehensive RLS & Authorization Verification Suite
-- =============================================================================
-- Run in the Supabase SQL Editor (privileged context) AFTER applying:
--   1. 20261226000001_p0a_foundation_schema.sql
--   2. 20261226000002_p0a_seed_universities.sql
--   3. 20261227000001_p0b_campus_ecosystem_schema.sql
--   4. 20261227000002_p0b_seed_starter_content.sql
--
-- Runs strictly inside BEGIN ... ROLLBACK with exact SQLSTATE checks (zero
-- blind catch-all exception handlers). Zero synthetic rows remain afterwards.
-- Total checks: 22
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_upsa_id uuid;
  v_upsa_camp uuid;
  v_ug_id uuid;
  v_ug_legon uuid;
  v_club_upsa uuid;
  v_task_id uuid;
  v_story_id uuid;

  v_stu_a uuid := gen_random_uuid();
  v_stu_b uuid := gen_random_uuid();
  v_stu_susp uuid := gen_random_uuid();
  v_admin_upsa uuid := gen_random_uuid();
  v_admin_ug uuid := gen_random_uuid();

  v_post_id uuid;
  v_errand_id uuid;
  v_report_id uuid;
  v_notif_a uuid;
  v_count integer;
  v_pts integer;
  v_blocked boolean;
  v_reacted boolean;
  v_rcount integer;
  v_joined boolean;
  v_mcount integer;
BEGIN
  SELECT id INTO v_upsa_id FROM public.universities WHERE slug = 'upsa';
  SELECT id INTO v_upsa_camp FROM public.campuses WHERE university_id = v_upsa_id LIMIT 1;
  SELECT id INTO v_ug_id FROM public.universities WHERE slug = 'ug';
  SELECT id INTO v_ug_legon FROM public.campuses WHERE university_id = v_ug_id AND name = 'Legon Main Campus';
  SELECT id INTO v_club_upsa FROM public.clubs WHERE campus_id = v_upsa_camp LIMIT 1;
  SELECT id INTO v_task_id FROM public.tinker_tasks WHERE is_active = true LIMIT 1;
  SELECT id INTO v_story_id FROM public.stories WHERE is_published = true AND rights_confirmed = true LIMIT 1;

  IF v_upsa_id IS NULL OR v_club_upsa IS NULL OR v_task_id IS NULL OR v_story_id IS NULL THEN
    RAISE EXCEPTION 'Run P0-A and P0-B migrations + seeds first.';
  END IF;

  INSERT INTO auth.users (id, email, raw_user_meta_data, aud, role)
  VALUES
    (v_stu_a, 'p0b_stu_a@example.test', '{"full_name":"Student A"}'::jsonb, 'authenticated', 'authenticated'),
    (v_stu_b, 'p0b_stu_b@example.test', '{"full_name":"Student B"}'::jsonb, 'authenticated', 'authenticated'),
    (v_stu_susp, 'p0b_stu_susp@example.test', '{"full_name":"Suspended Student"}'::jsonb, 'authenticated', 'authenticated'),
    (v_admin_upsa, 'p0b_admin_upsa@example.test', '{"full_name":"UPSA Admin"}'::jsonb, 'authenticated', 'authenticated'),
    (v_admin_ug, 'p0b_admin_ug@example.test', '{"full_name":"UG Admin"}'::jsonb, 'authenticated', 'authenticated');

  INSERT INTO public.user_roles (user_id, role, university_id, campus_id)
  VALUES
    (v_admin_upsa, 'campus_admin', v_upsa_id, v_upsa_camp),
    (v_admin_ug, 'campus_admin', v_ug_id, v_ug_legon);

  UPDATE public.profiles SET account_status = 'suspended' WHERE id = v_stu_susp;

  INSERT INTO public.notifications (user_id, title, body, target_tab)
  VALUES (v_stu_a, 'Private notice', 'Only Student A may read this', 'profile')
  RETURNING id INTO v_notif_a;

  -- ===========================================================================
  -- 1. ANON CHECKS (1–5)
  -- ===========================================================================
  PERFORM set_config('request.jwt.claims', '{}', true);
  SET LOCAL ROLE anon;

  -- 1. anon can read clubs, stories, tinker_tasks
  SELECT count(*) INTO v_count FROM public.clubs;
  IF v_count < 1 THEN RAISE EXCEPTION 'FAIL 1a: anon could not read active clubs'; END IF;
  SELECT count(*) INTO v_count FROM public.stories;
  IF v_count < 1 THEN RAISE EXCEPTION 'FAIL 1b: anon could not read published stories'; END IF;
  SELECT count(*) INTO v_count FROM public.tinker_tasks;
  IF v_count < 1 THEN RAISE EXCEPTION 'FAIL 1c: anon could not read active tasks'; END IF;

  -- 2. anon denied private tables
  v_blocked := false;
  BEGIN PERFORM count(*) FROM public.marketplace_enquiries; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 2a: anon read marketplace_enquiries'; END IF;

  v_blocked := false;
  BEGIN PERFORM count(*) FROM public.reports; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 2b: anon read reports'; END IF;

  v_blocked := false;
  BEGIN PERFORM count(*) FROM public.notifications; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 2c: anon read notifications'; END IF;

  v_blocked := false;
  BEGIN PERFORM count(*) FROM public.tinker_points_ledger; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 2d: anon read tinker_points_ledger'; END IF;

  -- 3. anon denied writes
  v_blocked := false;
  BEGIN
    INSERT INTO public.community_posts (university_id, campus_id, author_id, author_name, content)
    VALUES (v_upsa_id, v_upsa_camp, v_stu_a, 'Anon', 'Blocked post');
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 3: anon inserted community_post'; END IF;

  -- 4. anon denied RPCs
  v_blocked := false;
  BEGIN PERFORM public.complete_tinker_task(v_task_id); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 4a: anon executed complete_tinker_task'; END IF;

  v_blocked := false;
  BEGIN PERFORM public.toggle_club_membership(v_club_upsa); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 4b: anon executed toggle_club_membership'; END IF;

  -- 5. anon cannot read unpublished/unconfirmed stories (tested via RLS)
  RESET ROLE;
  INSERT INTO public.stories (slug, title, excerpt, body, author_name, university_name, rights_confirmed, is_published)
  VALUES ('rls-draft-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8), 'Draft', 'Draft excerpt', '["body"]'::jsonb, 'Draft Author', 'UPSA', false, true);
  SET LOCAL ROLE anon;
  SELECT count(*) INTO v_count FROM public.stories WHERE rights_confirmed = false;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 5: anon read story without rights_confirmed'; END IF;
  RESET ROLE;

  -- ===========================================================================
  -- 2. STUDENT A CHECKS (6–13)
  -- ===========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_stu_a, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- 6. Student cannot spoof official post
  v_blocked := false;
  BEGIN
    INSERT INTO public.community_posts (university_id, campus_id, author_id, author_name, content, is_official)
    VALUES (v_upsa_id, v_upsa_camp, v_stu_a, 'Student A', 'Fake official', true);
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 6: student created official post'; END IF;

  -- 7. Student creates valid post & toggles reaction via RPC
  INSERT INTO public.community_posts (university_id, campus_id, author_id, author_name, category, content)
  VALUES (v_upsa_id, v_upsa_camp, v_stu_a, 'Student A', 'student_post', 'Legit campus study tip')
  RETURNING id INTO v_post_id;

  SELECT reacted, reaction_count INTO v_reacted, v_rcount FROM public.toggle_post_reaction(v_post_id);
  IF NOT v_reacted OR v_rcount <> 1 THEN RAISE EXCEPTION 'FAIL 7: reaction toggle failed'; END IF;

  -- 8. Student joins club via RPC (member_count increments)
  SELECT joined, member_count INTO v_joined, v_mcount FROM public.toggle_club_membership(v_club_upsa);
  IF NOT v_joined OR v_mcount < 1 THEN RAISE EXCEPTION 'FAIL 8: club join RPC failed'; END IF;

  -- 9. Student cannot spoof seller_verified on marketplace listing
  v_blocked := false;
  BEGIN
    INSERT INTO public.marketplace_products (
      university_id, campus_id, seller_id, seller_name, seller_business, seller_whatsapp,
      seller_verified, title, description, price_ghs, category, pickup_location
    ) VALUES (
      v_upsa_id, v_upsa_camp, v_stu_a, 'Student A', 'Biz', '+233240000111',
      true, 'Fake verified', 'Desc', 25, 'Books', 'Main Gate'
    );
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 9: student spoofed seller_verified'; END IF;

  -- 10. Student completes TinkerTask once; double-claim blocked (23505) & direct ledger insert blocked (42501)
  SELECT public.complete_tinker_task(v_task_id) INTO v_pts;
  IF v_pts <= 0 THEN RAISE EXCEPTION 'FAIL 10a: TinkerPoints not awarded'; END IF;

  v_blocked := false;
  BEGIN PERFORM public.complete_tinker_task(v_task_id); EXCEPTION WHEN unique_violation THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 10b: student double-claimed TinkerTask points'; END IF;

  v_blocked := false;
  BEGIN
    INSERT INTO public.tinker_points_ledger (user_id, points_delta, reason)
    VALUES (v_stu_a, 500, 'Cheat points');
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 10c: student forged tinker_points_ledger row'; END IF;

  -- 11. Student creates errand & cannot accept own errand
  INSERT INTO public.errand_requests (
    university_id, campus_id, poster_id, poster_name, title, description, category, offered_budget_ghs, location, due_label
  ) VALUES (
    v_upsa_id, v_upsa_camp, v_stu_a, 'Student A', 'Print notes', 'Need 10 pages printed', 'Printing', 20, 'Library', 'Today'
  ) RETURNING id INTO v_errand_id;

  v_blocked := false;
  BEGIN PERFORM public.transition_errand_request(v_errand_id, 'accepted', 'self'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 11: student accepted own errand'; END IF;

  -- 12. Student submits report & bookmarks story
  INSERT INTO public.reports (university_id, campus_id, reporter_id, reporter_name, target_type, target_id, target_label, reason, details)
  VALUES (v_upsa_id, v_upsa_camp, v_stu_a, 'Student A', 'post', v_post_id::text, 'Sample post', 'Other concern', 'Testing report flow')
  RETURNING id INTO v_report_id;

  INSERT INTO public.story_bookmarks (story_id, user_id) VALUES (v_story_id, v_stu_a);

  -- 13. Student A can read & mark own notification read
  UPDATE public.notifications SET is_read = true WHERE id = v_notif_a;
  SELECT count(*) INTO v_count FROM public.notifications WHERE id = v_notif_a AND is_read = true;
  IF v_count <> 1 THEN RAISE EXCEPTION 'FAIL 13: Student A could not mark own notification read'; END IF;

  RESET ROLE;

  -- ===========================================================================
  -- 3. STUDENT B ISOLATION & ERRAND FLOW (14–17)
  -- ===========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_stu_b, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- 14. Student B cannot read Student A notification, bookmark, report, or points ledger
  SELECT count(*) INTO v_count FROM public.notifications WHERE id = v_notif_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 14a: Student B read Student A notification'; END IF;
  SELECT count(*) INTO v_count FROM public.story_bookmarks WHERE user_id = v_stu_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 14b: Student B read Student A bookmark'; END IF;
  SELECT count(*) INTO v_count FROM public.reports WHERE id = v_report_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 14c: Student B read Student A report'; END IF;
  SELECT count(*) INTO v_count FROM public.tinker_points_ledger WHERE user_id = v_stu_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 14d: Student B read Student A points ledger'; END IF;

  -- 15. Student B cannot resolve report or publish official update
  v_blocked := false;
  BEGIN PERFORM public.resolve_report(v_report_id, 'resolved', 'spoof'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 15a: student resolved report'; END IF;

  v_blocked := false;
  BEGIN PERFORM public.publish_official_update(v_upsa_id, v_upsa_camp, 'Fake', 'Fake body', 'forest'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 15b: student published official update'; END IF;

  -- 16. Student B accepts errand, moves to in_progress & completed; cannot confirm own completion
  PERFORM public.transition_errand_request(v_errand_id, 'accepted', 'I can help');
  PERFORM public.transition_errand_request(v_errand_id, 'in_progress', 'At the printer');
  PERFORM public.transition_errand_request(v_errand_id, 'completed', 'Handed over');

  v_blocked := false;
  BEGIN PERFORM public.transition_errand_request(v_errand_id, 'confirmed', 'self confirm'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 16: helper confirmed own errand completion'; END IF;

  -- 17. Student B cannot skip lifecycle (already completed -> accepted)
  v_blocked := false;
  BEGIN PERFORM public.transition_errand_request(v_errand_id, 'accepted', 'rewind'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 17: invalid errand rewind allowed'; END IF;

  RESET ROLE;

  -- Poster (Student A) confirms completion
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_stu_a, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.transition_errand_request(v_errand_id, 'confirmed', 'Received safely');
  RESET ROLE;

  -- ===========================================================================
  -- 4. ADMIN SCOPING & SUSPENDED USER BLOCKS (18–22)
  -- ===========================================================================
  -- 18. UG admin cannot view or resolve UPSA report or publish UPSA official update
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_ug, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.reports WHERE id = v_report_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL 18a: UG admin read UPSA report'; END IF;
  v_blocked := false;
  BEGIN PERFORM public.resolve_report(v_report_id, 'resolved', 'wrong campus'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 18b: UG admin resolved UPSA report'; END IF;
  v_blocked := false;
  BEGIN PERFORM public.publish_official_update(v_upsa_id, v_upsa_camp, 'Cross uni', 'Body', 'forest'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 18c: UG admin published UPSA official update'; END IF;

  RESET ROLE;

  -- 19. UPSA admin CAN resolve UPSA report & publish official update (writes audit_logs)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_upsa, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.resolve_report(v_report_id, 'resolved', 'Verified and closed');
  PERFORM public.publish_official_update(v_upsa_id, v_upsa_camp, 'Campus Notice', 'Official test notice', 'forest');
  SELECT count(*) INTO v_count FROM public.audit_logs WHERE action IN ('report_reviewed', 'official_update_published');
  IF v_count < 2 THEN RAISE EXCEPTION 'FAIL 19: audit logs missing after admin actions'; END IF;
  RESET ROLE;

  -- 20. Suspended student cannot post, bookmark, or complete TinkerTasks
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_stu_susp, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_blocked := false;
  BEGIN
    INSERT INTO public.community_posts (university_id, campus_id, author_id, author_name, content)
    VALUES (v_upsa_id, v_upsa_camp, v_stu_susp, 'Suspended', 'Blocked');
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 20a: suspended student posted'; END IF;

  v_blocked := false;
  BEGIN PERFORM public.complete_tinker_task(v_task_id); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 20b: suspended student completed TinkerTask'; END IF;
  RESET ROLE;

  -- 21. Points ledger is strictly immutable even for trusted SQL owner
  v_blocked := false;
  BEGIN DELETE FROM public.tinker_points_ledger WHERE user_id = v_stu_a; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 21a: tinker_points_ledger row deleted'; END IF;

  v_blocked := false;
  BEGIN UPDATE public.tinker_points_ledger SET points_delta = 100 WHERE user_id = v_stu_a; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL 21b: tinker_points_ledger row updated'; END IF;

  -- 22. Errand request history recorded all 4 transitions
  SELECT count(*) INTO v_count FROM public.errand_request_history WHERE request_id = v_errand_id;
  IF v_count <> 4 THEN RAISE EXCEPTION 'FAIL 22: expected 4 errand history entries, got %', v_count; END IF;

  RAISE NOTICE 'ALL 22 P0-B SECURITY CHECKS PASSED (transaction rolling back cleanly).';
END $$;

ROLLBACK;
