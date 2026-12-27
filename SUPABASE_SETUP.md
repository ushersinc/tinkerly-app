# Tinkerly — Supabase Setup Guide (P0-A)

This guide covers connecting Tinkerly's P0-A authentication and PostgreSQL security foundation to a real Supabase project.

> **Important:** The application remains usable in **local prototype mode** (`localStorage` key `tinkerly_state_v1`) whenever Supabase environment variables are absent. Never commit `.env` files or privileged keys.

## 1. Create a Supabase Project

1. Sign in to [https://supabase.com](https://supabase.com) and create a new project.
2. Choose a region closest to your Ghana/West Africa user base (e.g. `eu-west-1` or `eu-west-2` if West Africa is unavailable).
3. Record your **Project URL** and **public publishable key** (`sb_publishable_...`) from **Project Settings → API**.
4. **Never** place `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `sb_secret_...`, or `service_role` JWTs in frontend environment variables or browser code.

## 2. Configure Environment Variables

1. Copy `.env.example` to `.env` (or configure secrets in your hosting environment):
   ```bash
   cp .env.example .env
   ```
2. Fill in **only** the two supported public variables:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
3. Confirm `.env` is ignored by Git (`.gitignore` already excludes `.env*` while keeping `!.env.example`).
4. Restart the dev server after updating environment variables.

## 3. Configure Email Sign-In in Supabase Auth

1. Open **Authentication → Sign In / Providers → Email** and keep **Email** enabled.
2. Open **Authentication → URL Configuration**:
   - Set **Site URL** to your app URL (dev/preview URL during testing, or your custom domain in production).
   - Add your dev/preview/production app URLs to **Redirect URLs** (include trailing slash, e.g. `https://YOUR_APP_URL/`).
3. On Supabase's free plan **without custom SMTP**, Supabase sends the default **Magic Link** email (`Sign in`). Tinkerly supports Magic Link sign-in directly out of the box—just click the link in the email in the same browser.
4. *(Optional — required for 6-digit OTP codes and public launch)* Configure a custom SMTP provider (e.g. Resend, Postmark, Brevo, or SES) to unlock email template editing and raise email rate limits. Once SMTP is enabled, you can switch the **Magic Link** template to send `{{ .Token }}`:
   ```html
   <h2>Your Tinkerly verification code</h2>
   <p>Enter this one-time code in Tinkerly:</p>
   <p style="font-size: 24px; font-weight: bold; letter-spacing: 4px;">{{ .Token }}</p>
   <p>This code confirms ownership of your email address only. It does not prove university enrolment.</p>
   ```
5. Under **Authentication → Rate Limits**, keep email rate limits enabled to prevent abuse.

## 4. Apply SQL Migrations (Exact Order)

Apply migrations **in order** using either the Supabase SQL Editor or the Supabase CLI. Before applying to an existing project, confirm there is no conflicting `on_auth_user_created` trigger on `auth.users`.

### Option A — Supabase SQL Editor
1. Open **SQL Editor → New Query**.
2. Run `supabase/migrations/20261226000001_p0a_foundation_schema.sql`.
3. In a new query, run `supabase/migrations/20261226000002_p0a_seed_universities.sql`.
4. Verify seed counts:
   ```sql
   SELECT count(*) AS universities_count FROM public.universities; -- expect 5
   SELECT count(*) AS campuses_count FROM public.campuses;         -- expect 6
   ```

### Option B — Supabase CLI
```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

Both migrations are idempotent: re-running `20261226000002_p0a_seed_universities.sql` will not create duplicate rows or overwrite existing records (`ON CONFLICT DO NOTHING`).

## 5. Run the 42-Check RLS Security Verification Suite

1. In **Supabase SQL Editor** (privileged context), open a new query and paste `supabase/tests/p0a_rls_security_checks.sql`.
2. Execute the script. Everything runs inside `BEGIN; ... DO $$ ... END $$; ROLLBACK;` so zero synthetic users, universities, campuses, submissions, or audit logs remain afterwards.
3. Confirm the output notice reads:
   `ALL 42 P0-A SECURITY CHECKS PASSED (transaction rolling back cleanly).`
4. Confirm zero synthetic rows remain:
   ```sql
   SELECT count(*) FROM auth.users WHERE email LIKE 'rls_%@example.test'; -- expect 0
   ```

## 6. Post-Migration Public API Check

Using only the app's publishable key (`anon` role):
- Confirm `universities` and `campuses` return active rows cleanly without permission errors.
- Confirm `profiles`, `user_roles`, `verification_submissions`, and `audit_logs` are denied.
- Confirm `review_verification_submission` and `get_verification_review_queue` are denied to `anon`.

## 7. Provision Your First Administrator Securely

Tinkerly intentionally provides **no public frontend UI** to assign `super_admin`, `university_admin`, or `campus_admin` roles.

1. Sign up and confirm your own email via Tinkerly's Email OTP screen first.
2. Locate your Auth user UUID in **Authentication → Users**.
3. Run this SQL in the **Supabase SQL Editor** (trusted privileged context only):
   ```sql
   -- Example: provision initial super_admin
   INSERT INTO public.user_roles (user_id, role, university_id, campus_id)
   VALUES ('YOUR_AUTH_USER_UUID', 'super_admin', NULL, NULL)
   ON CONFLICT DO NOTHING;

   -- Example: provision a campus_admin scoped strictly to UPSA Main Campus
   INSERT INTO public.user_roles (user_id, role, university_id, campus_id)
   SELECT
     'TARGET_USER_UUID',
     'campus_admin',
     u.id,
     c.id
   FROM public.universities u
   JOIN public.campuses c ON c.university_id = u.id
   WHERE u.slug = 'upsa'
     AND c.name = 'Main Campus, East Legon'
   ON CONFLICT DO NOTHING;
   ```
4. Sign out and back in (or refresh Tinkerly) to hydrate your authorised role scope.

## 8. What Uses Supabase vs `localStorage` in P0-A

| Feature / Data | Storage in P0-A |
| --- | --- |
| Email OTP sign-up, login, session, logout | **Supabase Auth** (confirms email ownership only) |
| Ghanaian universities & campuses directory (for auth/verification) | **PostgreSQL** (`universities`, `campuses`; separate `anon` vs `authenticated` policies) |
| Authenticated student profile & `browsing_campus_id` | **PostgreSQL** (`profiles`; private `phone_number` inaccessible to campus/uni admins) |
| Authoritative admin & student roles | **PostgreSQL** (`user_roles`, read-only to clients) |
| Student verification submissions & admin review | **PostgreSQL** (`verification_submissions`, `get_verification_review_queue()`, `review_verification_submission()`) |
| Immutable verification audit logs | **PostgreSQL** (`audit_logs`, append-only, `CASE`-safe scoped UUID casts) |
| Existing prototype feed, clubs, marketplace, errands, stories, TinkerPoints | **`localStorage` (`tinkerly_state_v1`) — preserved intact** (TinkerPoints are non-cash) |
| Theme preference (`light` / `dark` / `system`) | **`localStorage` (`tinkerly_theme`)** |

## 9. Migration & Data Safety Rules

- `tinkerly_state_v1` is **never deleted, reset, or auto-uploaded** when a user signs in or signs out.
- Demo roles, demo verifications, demo audit logs, and demo TinkerPoints in `localStorage` are **never** imported as authoritative Supabase records.
- Do not enable real multi-user Community, Marketplace, Clubs, Stories, or Errands writes until P0-B and subsequent backend milestones migrate those tables behind RLS.

---

## 10. Applying P0-B (Campus Ecosystem Migration)

After P0-A migrations and `p0a_rls_security_checks.sql` have passed:

1. In **Supabase SQL Editor → New Query**, run:
   `supabase/migrations/20261227000001_p0b_campus_ecosystem_schema.sql`
2. In a new query, run:
   `supabase/migrations/20261227000002_p0b_seed_starter_content.sql`
3. In a new query, run:
   `supabase/tests/p0b_rls_security_checks.sql`
   Confirm the output notice reads:
   `ALL 22 P0-B SECURITY CHECKS PASSED (transaction rolling back cleanly).`

### Graceful Frontend Fallback
- The app automatically probes whether P0-B tables exist on Supabase.
- **Before** P0-B SQL is applied (or when offline), Tinkerly stays fully functional on `localStorage` (`tinkerly_state_v1`) without errors or data loss.
- **After** P0-B SQL is applied, Community, Clubs, Marketplace, Earn/Errands, Stories, Reports, Notifications, scoped Admin Official Updates/Report Reviews, and non-cash TinkerPoints automatically switch to live Supabase storage while preserving `tinkerly_state_v1` untouched.

