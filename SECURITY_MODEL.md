# Tinkerly — P0-A Security Model

## 1. Core Principles

- **Least privilege by default:** All tables start with `REVOKE ALL FROM PUBLIC, anon, authenticated;` and grant only the minimum required operations and columns.
- **Database-enforced authorization:** UI hiding and local preview toggles are **never** treated as security boundaries. Every privileged read and write is enforced by PostgreSQL Row Level Security (RLS), column-level grants, triggers, and `SECURITY DEFINER` RPCs with locked `search_path = ''`.
- **Email OTP ≠ Student Verification:** Supabase Auth OTP confirms ownership of an email address only. University enrolment verification always requires a separate `verification_submissions` record approved by an authorised active administrator.
- **Active-account gating:** Suspended, deactivated, or deletion-requested accounts immediately lose **all** administrative privileges and cannot update their own profile or submit new verification requests.
- **No self-escalation:** Students cannot assign themselves roles, edit `account_status`, spoof `reviewed_by` / `reviewed_at`, approve their own verification submission, or alter/delete `audit_logs`.

## 2. Credential Boundaries

- The frontend uses **only** public client credentials:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`
- Never configure `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `sb_secret_...`, or `service_role` JWTs in frontend environment variables or browser code.
- `src/lib/supabase.ts` explicitly requires the `sb_publishable_...` key prefix and rejects any `sb_secret_...` key or `service_role` JWT.
- OTP codes, access tokens, and refresh tokens are never logged to the console or stored in `tinkerly_state_v1`.
- Verification ID references submitted by authenticated students are written directly to Supabase PostgreSQL and are never written to `localStorage`.

## 3. Row Level Security Matrix

| Table / RPC | Unauthenticated (`anon`) | `student` (`authenticated`, active) | `campus_admin` (active) | `university_admin` (active) | `super_admin` (active) |
| --- | --- | --- | --- | --- | --- |
| `universities` | `SELECT` active only (`universities_select_anon`, no helper call) | `SELECT` active only | `SELECT` active only | `SELECT` active only | Full access (including inactive) |
| `campuses` | `SELECT` active campuses under active universities (`campuses_select_anon`, no helper call) | `SELECT` active campuses under active universities | `SELECT` active campuses under active universities | `SELECT` active campuses under active universities | Full access (including inactive) |
| `profiles` | **Denied** | `SELECT` / `UPDATE` own permitted columns only (updates require active status) | `SELECT` / `UPDATE` **own row only** (cannot read students' `phone_number`) | `SELECT` / `UPDATE` **own row only** (cannot read students' `phone_number`) | `SELECT` all; `UPDATE` own |
| `user_roles` | **Denied** | `SELECT` own roles only (**no writes**) | `SELECT` own + scoped campus admin roles (**no writes**) | `SELECT` own + scoped university admin roles (**no writes**) | `SELECT` all (**provisioning via trusted SQL/service_role**) |
| `verification_submissions` | **Denied** | `SELECT` own; `INSERT` own `'pending'` for active campus only (active account required) | `SELECT` scoped campus; review others via RPC | `SELECT` scoped university; review others via RPC | `SELECT` all; review others via RPC |
| `audit_logs` | **Denied** | **Denied** | `SELECT` scoped campus metadata (`CASE`-safe UUID casts, **no writes**) | `SELECT` scoped university metadata (`CASE`-safe UUID casts, **no writes**) | `SELECT` all (**no writes**) |
| `get_verification_review_queue()` | **Denied** | **Denied** | Minimal review fields for own campus (**no `phone_number`**) | Minimal review fields for own university (**no `phone_number`**) | Minimal review fields for all (**no `phone_number`**) |
| `review_verification_submission()` | **Denied** | **Denied** | Review others in own campus only (writes immutable audit log) | Review others in own university only (writes immutable audit log) | Review others across all campuses (writes immutable audit log) |

*Note: Suspended, deactivated, and deletion-requested users may still `SELECT` their own `profiles`, `user_roles`, and `verification_submissions` rows so the app can display account status clearly, but cannot mutate profiles, submit verifications, or exercise any admin privilege.*

## 4. Private Student Data Protection

- **Why `profiles_select_admin_scoped` excludes campus/university admins:** During signup, users may optionally pick a university/campus preference before verification is completed. Allowing campus/university admins to query `public.profiles` directly would expose `phone_number` and other private fields simply because a student selected that campus.
- **Minimal review surface:** Verification reviewers receive only `submission_id`, `user_id`, `full_name`, `university_id`, `campus_id`, `student_id`, `status`, `submitted_at`, `reviewed_at`, and `reviewed_by` via `verification_submissions` and `public.get_verification_review_queue()`. Private contact information (`phone_number`), `username`, `avatar_url`, `browsing_campus_id`, and `account_status` are intentionally excluded.

## 5. Key Abuse Cases Blocked

1. **Anonymous RPC privilege errors:** Splitting `universities_select_anon` / `campuses_select_anon` from authenticated policies ensures `anon` never invokes `public.is_super_admin()`.
2. **Audit log UUID cast DoS:** `audit_logs_select_scoped_admin` uses `CASE`-guarded regex validation before `::uuid` conversion, so missing, scalar, or malformed metadata rows never break admin audit queries or leak records.
3. **Client role-switcher abuse:** Even if a signed-in student toggles the local UI preview role to `admin`, `AdminView` blocks access unless `user_roles` holds a real backend admin role, and Postgres RLS rejects all admin queries regardless of client UI state.
4. **Self-verification & duplicate review abuse:** `review_verification_submission(...)` enforces `FOR UPDATE` row locks, forbids `user_id = auth.uid()` (even for `super_admin`), blocks invalid/duplicate status transitions, checks target profile existence and active status on approval, and records `reviewed_at` / `reviewed_by` strictly server-side.
5. **Cross-campus & cross-university spoofing:** Composite foreign keys `(campus_id, university_id) REFERENCES campuses(id, university_id)` guarantee a campus from University A cannot be attached to University B, and `campus_admin` scope checks require exact matches on both IDs.
6. **`needs_info` bypass:** `verification_one_open_per_user` covers both `'pending'` and `'needs_info'`, and `trg_profiles_guard_privileged` locks `university_id` / `campus_id` while a submission is `'pending'`, `'needs_info'`, or `'approved'`.
7. **Suspended account activity:** Active-account checks block suspended/deactivated users from all admin access, profile updates, verification submissions, and verification approvals targeting their account.
8. **Audit log tampering:** `REVOKE ALL` + `trg_audit_logs_immutable` guarantee audit records cannot be forged, updated, or deleted by client accounts.
9. **Malicious avatar URLs:** Database `CHECK (avatar_url IS NULL OR avatar_url ~ '^https?://')` and client validation reject `javascript:` and `data:` schemes.
10. **Demo-state contamination:** Existing `localStorage` data (`tinkerly_state_v1`) is preserved locally and never uploaded or trusted as backend authority.

## 6. Known P0-A Limitations (To Address in Later Milestones)

- Community, Clubs, Marketplace, Errands, Stories, Notifications, Reports, and TinkerPoints (non-cash recognition points; no activation fee or payouts) still use `localStorage` (`tinkerly_state_v1`) until P0-B and subsequent milestones migrate those tables to Supabase PostgreSQL with RLS.
- Document/photo file uploads (private Storage bucket with signed URLs for student IDs) are not part of P0-A; only the student ID reference label is collected.
- Automated rate limiting on custom SMTP delivery and CAPTCHA (e.g., Cloudflare Turnstile / hCaptcha) should be enabled in Supabase Auth before public campus launch.
- Real account deactivation/deletion retention workflows and a structured appeal workflow for suspended accounts remain to be connected to backend Edge Functions in a later milestone.
- A self-service resubmission RPC for students updating an existing `'needs_info'` submission is not included in P0-A; admins may mark a submission `'rejected'` so the student can submit a fresh `'pending'` request.
- The frontend `AdminView` currently reads `verification_submissions` directly; switching it to `get_verification_review_queue()` to display applicant `full_name` alongside `student_id` is an optional enhancement for a future iteration.

---

## 7. P0-B Campus Ecosystem Security Controls

- **Deny-by-default & split policies:** All 20 P0-B tables start with `REVOKE ALL FROM PUBLIC, anon, authenticated;`, enable RLS, and split `TO anon` vs `TO authenticated` read policies so `anon` never invokes admin helpers or `is_active_account()`.
- **Active-account gating:** Every authenticated write policy and RPC mutation enforces `public.is_active_account()`.
- **Column-level anti-spoofing:** Direct `INSERT` grants omit privileged columns (`is_official`, `is_hidden`, `author_role`, `reaction_count`, `member_count`, `seller_verified`, `provider_verified`, `reviewed_by`, `reviewed_at`).
- **Server-authoritative counters & lifecycle:** Reactions, club memberships, errand lifecycle transitions (poster cannot accept own errand; helper cannot confirm own completion; full `errand_request_history` audit trail), report resolution, official campus updates, and non-cash TinkerPoints awards run strictly inside `SECURITY DEFINER` RPCs with locked `search_path = ''`.
- **Immutable points ledger:** `tinker_points_ledger` is append-only (enforced by `trg_tinker_points_ledger_immutable` raising `42501` on `UPDATE`/`DELETE`) and never accepts direct client inserts. Double-claiming tasks is prevented by `PRIMARY KEY (task_id, user_id)` on `tinker_task_completions` (`23505`).
- **Commercial guardrail:** TinkerPoints are strictly non-cash recognition points. `marketplace_enquiries` stores only unverified external WhatsApp handoffs (`status = 'handoff_opened'`).

