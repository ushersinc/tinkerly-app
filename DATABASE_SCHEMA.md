# Tinkerly — P0-A Database Schema

Migration files (apply in exact numerical order):
- `supabase/migrations/20261226000001_p0a_foundation_schema.sql`
- `supabase/migrations/20261226000002_p0a_seed_universities.sql`

Verification suite (run after both migrations in Supabase SQL Editor):
- `supabase/tests/p0a_rls_security_checks.sql` (42 assertions, wrapped in `BEGIN ... ROLLBACK`)

## Enums

Created idempotently with schema-qualified `public` namespace checks:

| Enum | Values |
| --- | --- |
| `public.app_role` | `student`, `campus_admin`, `university_admin`, `super_admin` |
| `public.account_status` | `active`, `deactivated`, `suspended`, `deletion_requested` |
| `public.verification_status` | `pending`, `approved`, `rejected`, `needs_info` |

## Tables

### 1. `public.universities`
Stores participating institutions as structured data (UPSA is seeded as initial launch campus alongside UG, KNUST, UCC, and Ashesi).
- `id` (`uuid`, PK)
- `name` (`text`, 2–160 chars)
- `slug` (`text`, unique, kebab-case)
- `is_active` (`boolean`, default `true`)
- `created_at` (`timestamptz`)

### 2. `public.campuses`
Stores physical campuses linked to a university.
- `id` (`uuid`, PK)
- `university_id` (`uuid`, FK → `universities.id ON DELETE RESTRICT`)
- `name` (`text`, 2–160 chars)
- `location` (`text`, nullable)
- `is_active` (`boolean`, default `true`)
- `created_at` (`timestamptz`)
- **Constraints:** `UNIQUE (id, university_id)` (supports composite foreign keys preventing cross-university campus mismatches), `UNIQUE (university_id, name)`.

### 3. `public.profiles`
Strict 1:1 record per `auth.users` account.
- `id` (`uuid`, PK, FK → `auth.users.id ON DELETE CASCADE`)
- `full_name` (`text`, nullable, 1–120 chars)
- `username` (`text`, unique, nullable, `^[a-z0-9_]{3,30}$`)
- `avatar_url` (`text`, nullable, restricted to `http://` or `https://`)
- `university_id` (`uuid`, nullable, FK → `universities.id ON DELETE RESTRICT`) — **enrolled university preference (unverified until verification approval locks it)**
- `campus_id` (`uuid`, nullable) — **enrolled campus preference (composite FK with `university_id`, locked on verification)**
- `browsing_campus_id` (`uuid`, nullable, FK → `campuses.id ON DELETE SET NULL`) — **campus currently being explored**
- `phone_number` (`text`, nullable, 7–25 chars, **private to the owning user and active `super_admin`**)
- `account_status` (`public.account_status`, default `'active'`) — **protected from direct client edits**
- `created_at`, `updated_at` (`timestamptz`)

**Separation & privacy rules:**
- Changing `browsing_campus_id` never modifies `university_id` or `campus_id`.
- Selecting a campus during signup **never** exposes `phone_number` or other private profile columns to `campus_admin` or `university_admin` users.
- Once a user has an open (`pending` or `needs_info`) or `approved` verification submission, trigger `trg_profiles_guard_privileged` blocks non-super-admins from changing their enrolled `university_id` or `campus_id`.
- `profiles_update_own` requires `public.is_active_account()`, so suspended, deactivated, or deletion-requested accounts cannot mutate profile fields.

### 4. `public.user_roles`
Authoritative RBAC table (read-only to browser clients).
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK → `auth.users.id ON DELETE CASCADE`)
- `role` (`public.app_role`)
- `university_id` (`uuid`, nullable, FK → `universities.id ON DELETE CASCADE`)
- `campus_id` (`uuid`, nullable) — composite FK with `university_id`
- `created_at` (`timestamptz`)
- **Scope constraints:**
  - `super_admin`: `university_id IS NULL AND campus_id IS NULL`
  - `university_admin`: `university_id IS NOT NULL AND campus_id IS NULL`
  - `campus_admin`: `university_id IS NOT NULL AND campus_id IS NOT NULL`
  - `student`: global or scoped institutional assignment
- **Uniqueness:** Three partial unique indexes (`user_roles_unique_global`, `user_roles_unique_university`, `user_roles_unique_campus`) prevent NULL-bypass duplicates.

### 5. `public.verification_submissions`
Private student verification records. Never exposed to unauthenticated visitors or other students.
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK → `auth.users.id ON DELETE CASCADE`)
- `university_id` (`uuid`, FK → `universities.id ON DELETE RESTRICT`)
- `campus_id` (`uuid`) — composite FK with `university_id`
- `student_id` (`text`, 3–80 chars) — student ID reference label only (**never store university portal passwords**)
- `status` (`public.verification_status`, default `'pending'`)
- `submitted_at` (`timestamptz`)
- `reviewed_at` (`timestamptz`, nullable)
- `reviewed_by` (`uuid`, nullable, FK → `auth.users.id ON DELETE SET NULL`)
- **Constraints & Indexes:**
  - `verification_review_metadata_check`: `pending` requires `reviewed_at IS NULL AND reviewed_by IS NULL`; `approved`, `rejected`, and `needs_info` require `reviewed_at IS NOT NULL`. (`reviewed_by` remains nullable solely to stay valid if an admin account is deleted with `ON DELETE SET NULL`.)
  - `verification_one_open_per_user`: at most one submission in `('pending', 'needs_info')` per user.
  - `verification_one_approved_per_user`: at most one `approved` enrolment per user.
- **Insert guard:** `verification_insert_own_pending` requires `user_id = auth.uid()`, `public.is_active_account()`, `status = 'pending'`, `reviewed_at IS NULL`, `reviewed_by IS NULL`, and an active university/campus pair.

### 6. `public.audit_logs`
Append-only immutable audit trail for privileged actions.
- `id` (`uuid`, PK)
- `actor_id` (`uuid`, nullable, FK → `auth.users.id ON DELETE SET NULL`)
- `action` (`text`, 2–120 chars)
- `target_type` (`text`, 2–60 chars)
- `target_id` (`text`, nullable)
- `metadata` (`jsonb`, default `'{}'`)
- `created_at` (`timestamptz`)
- **Safe scoped querying:** `audit_logs_select_scoped_admin` uses `CASE`-guarded regex-to-UUID conversions so missing, non-object, or malformed metadata never triggers cast failures for scoped admins.

## Triggers & Functions

All `SECURITY DEFINER` functions run with `SET search_path = ''`, schema-qualify every object reference, and revoke direct `EXECUTE` from `PUBLIC`. Trigger functions also explicitly revoke direct `EXECUTE` from `PUBLIC`.

- `public.is_active_account()` — returns `true` only when `auth.uid()` has `profiles.account_status = 'active'`.
- `public.is_super_admin()`, `public.is_university_admin(uuid)`, `public.is_campus_admin(uuid, uuid)`, `public.has_admin_scope(uuid, uuid)`, `public.has_any_admin_role()` — active-account-gated RBAC predicates granted only to `authenticated`.
- `public.handle_new_auth_user()` (`AFTER INSERT ON auth.users`): Atomically creates **one** `profiles` row and assigns baseline `'student'` role only. Ignores any role/verification claim in client metadata.
- `public.guard_profile_privileged_fields()` (`BEFORE UPDATE ON public.profiles`): Blocks changes to `id`, `account_status`, and enrolled `university_id` / `campus_id` while a verification is `pending`, `needs_info`, or `approved` (raising SQLSTATE `42501`). Allows atomic profile sync only during `review_verification_submission(...)` for a different user within caller admin scope.
- `public.prevent_audit_log_mutation()` (`BEFORE UPDATE OR DELETE ON public.audit_logs`): Enforces append-only immutability (SQLSTATE `42501`).
- `public.get_verification_review_queue()`: Scoped `SECURITY DEFINER` RPC returning minimal review fields (`submission_id`, `user_id`, `full_name`, `university_id`, `campus_id`, `student_id`, `status`, `submitted_at`, `reviewed_at`, `reviewed_by`). Explicitly omits `phone_number`, `avatar_url`, `username`, `browsing_campus_id`, and `account_status`.
- `public.review_verification_submission(p_submission_id, p_new_status, p_note)`: `SECURITY DEFINER` RPC using `FOR UPDATE` row locking and explicit SQLSTATEs:
  - Enforces active admin role (`42501`), rejects NULL/invalid decision statuses (`22023`), rejects missing submissions (`P0002`), blocks self-approval (`42501`), enforces campus/university scope (`42501`).
  - Blocks invalid lifecycle transitions and duplicate decisions (`55000`).
  - On `'approved'`, locks the target `profiles` row, fails explicitly if missing (`P0002`) or non-active (`55000`), sets `university_id` / `campus_id`, and resets `tinkerly.in_review_rpc` immediately.
  - Always writes `reviewed_at = now()`, `reviewed_by = auth.uid()`, and one immutable `audit_logs` record atomically.

## Commercial & Product Scope Note

- Email OTP confirms ownership of an email address only and **never** grants verified student status.
- TinkerPoints remain non-cash community recognition points. No payment processing, earning activation fee, or cash payouts are part of P0-A.

---

# Tinkerly — P0-B Campus Ecosystem Schema

Migration files (apply in exact numerical order **after** P0-A):
- `supabase/migrations/20261227000001_p0b_campus_ecosystem_schema.sql`
- `supabase/migrations/20261227000002_p0b_seed_starter_content.sql`

Verification suite (run after all 4 migrations in Supabase SQL Editor):
- `supabase/tests/p0b_rls_security_checks.sql` (22 assertions, wrapped in `BEGIN ... ROLLBACK`, exact SQLSTATE checks, zero `WHEN OTHERS` handlers)

## Additional Enums (P0-B)
- `public.post_category` (`campus_update`, `event`, `student_post`)
- `public.art_variant` (`terracotta`, `sand`, `forest`, `clay`)
- `public.product_condition` (`New`, `Lightly Used`, `Handmade`)
- `public.errand_status` (`active`, `accepted`, `in_progress`, `completed`, `confirmed`, `cancelled`, `disputed`)
- `public.story_group` (`real_stories`, `originals`, `student_writers`)
- `public.report_target_type` (`post`, `product`, `request`, `user`, `story`)
- `public.report_status` (`open`, `investigating`, `resolved`, `dismissed`)

## Tables (20 total)
- **Community:** `community_posts`, `community_comments`, `post_reactions`
- **Clubs:** `clubs`, `club_memberships`, `club_posts`, `club_comments`, `club_post_reactions`
- **Marketplace (WhatsApp handoff only — no payments/escrow):** `marketplace_products`, `marketplace_enquiries`
- **Earn & Errands:** `service_listings`, `errand_requests`, `errand_request_history`
- **Stories:** `stories`, `story_bookmarks`
- **Trust & Safety:** `reports`, `notifications`
- **Non-Cash TinkerPoints:** `tinker_tasks`, `tinker_task_completions`, `tinker_points_ledger` (append-only immutable via `trg_tinker_points_ledger_immutable`)

## Trusted Helper & RPCs (`SECURITY DEFINER`, `SET search_path = ''`)
- `public.is_active_campus_pair(p_university_id, p_campus_id)` (granted to `anon`, `authenticated`)
- `public.toggle_post_reaction(p_post_id)`
- `public.toggle_club_post_reaction(p_club_post_id)`
- `public.toggle_club_membership(p_club_id)`
- `public.transition_errand_request(p_request_id, p_next_status, p_note)`
- `public.complete_tinker_task(p_task_id)`
- `public.get_my_tinker_points()`
- `public.resolve_report(p_report_id, p_new_status, p_outcome)` (scoped active admin only + immutable `audit_logs`)
- `public.publish_official_update(p_university_id, p_campus_id, p_title, p_content, p_art_variant)` (scoped active admin only + immutable `audit_logs`)

## Starter Seed (`20261227000002_p0b_seed_starter_content.sql`)
- 4 Ghanaian campus clubs (`ON CONFLICT DO NOTHING`)
- 5 non-cash `tinker_tasks`
- 3 rights-confirmed `stories`
- Zero fake user accounts, passwords, payments, or secrets.

