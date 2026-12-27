import type { Session, User } from '@supabase/supabase-js';
import { supabase, supabaseConfigStatus } from '../lib/supabase';
import type {
  AuthErrorResult,
  DbAuditLog,
  DbCampus,
  DbProfile,
  DbUniversity,
  DbUniversityWithCampuses,
  DbUserRole,
  DbVerificationStatus,
  DbVerificationSubmission,
} from '../types/auth';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_RE = /^\d{6,8}$/;
const HTTP_URL_RE = /^https?:\/\/.+/i;

function mapAuthError(err: unknown, fallback: string): AuthErrorResult {
  const raw = err as { message?: string; status?: number; code?: string } | null;
  const msg = (raw?.message ?? '').toLowerCase();
  const status = raw?.status;

  if (status === 429 || msg.includes('rate limit') || msg.includes('too many') || msg.includes('seconds')) {
    return {
      code: 'rate_limited',
      message: 'Supabase temporarily rate-limited email sign-in links. Wait a moment (or try Google sign-in below) and retry.',
    };
  }
  if (msg.includes('expired')) {
    return {
      code: 'expired_otp',
      message: 'That verification code has expired. Request a fresh code and try again.',
    };
  }
  if (msg.includes('invalid') && (msg.includes('token') || msg.includes('otp'))) {
    return {
      code: 'invalid_otp',
      message: 'The verification code is incorrect. Check the digits and try again.',
    };
  }
  if (msg.includes('network') || msg.includes('failed to fetch')) {
    return {
      code: 'network',
      message: 'Network connection error. Check your internet connection and retry.',
    };
  }
  if (msg.includes('not authorised') || msg.includes('not authorized') || msg.includes('permission')) {
    return {
      code: 'unauthorized',
      message: 'You do not have permission to perform this action.',
    };
  }
  if (msg.includes('signups not allowed') || msg.includes('user not found')) {
    return {
      code: 'invalid_input',
      message: 'We could not complete this request. Confirm your email address or switch to Create account.',
    };
  }
  return { code: 'unknown', message: fallback };
}

function assertConfigured(): { client: NonNullable<typeof supabase>; error: null } | { client: null; error: AuthErrorResult } {
  if (!supabase || !supabaseConfigStatus.configured) {
    return {
      client: null,
      error: {
        code: 'not_configured',
        message: supabaseConfigStatus.configured
          ? 'Supabase client unavailable.'
          : supabaseConfigStatus.reason,
      },
    };
  }
  return { client: supabase, error: null };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(normalizeEmail(email));
}

export function hasAnyBackendAdminRole(roles: DbUserRole[]): boolean {
  return roles.some(
    (r) => r.role === 'campus_admin' || r.role === 'university_admin' || r.role === 'super_admin'
  );
}

export function isBackendSuperAdmin(roles: DbUserRole[]): boolean {
  return roles.some((r) => r.role === 'super_admin' && !r.university_id && !r.campus_id);
}

export function canBackendReviewScope(
  roles: DbUserRole[],
  universityId: string,
  campusId: string
): boolean {
  return roles.some((r) => {
    if (r.role === 'super_admin') return true;
    if (r.role === 'university_admin' && r.university_id === universityId) return true;
    if (r.role === 'campus_admin' && r.university_id === universityId && r.campus_id === campusId) {
      return true;
    }
    return false;
  });
}

export async function getInitialSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session;
}

export function subscribeToAuthChanges(
  callback: (event: string, session: Session | null) => void
): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => data.subscription.unsubscribe();
}

export interface RequestOtpInput {
  email: string;
  mode: 'login' | 'register';
  fullName?: string;
  phoneNumber?: string;
  universityId?: string;
  campusId?: string;
}

/**
 * Requests a Supabase email OTP.
 * SECURITY: Email OTP confirms ownership of the email address ONLY.
 * It NEVER assigns admin roles or marks a student as enrolment-verified.
 * Never logs the OTP or email token.
 */
export async function requestEmailOtp(
  input: RequestOtpInput
): Promise<{ ok: true } | { ok: false; error: AuthErrorResult }> {
  const check = assertConfigured();
  if (!check.client) return { ok: false, error: check.error };

  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) {
    return {
      ok: false,
      error: { code: 'invalid_input', message: 'Enter a valid email address.' },
    };
  }

  const trimmedName = input.fullName?.trim();
  const trimmedPhone = input.phoneNumber?.trim();

  if (input.mode === 'register' && (!trimmedName || trimmedName.length < 2)) {
    return {
      ok: false,
      error: { code: 'invalid_input', message: 'Enter your full name to create an account.' },
    };
  }

  if (trimmedPhone && (trimmedPhone.length < 7 || trimmedPhone.length > 25)) {
    return {
      ok: false,
      error: { code: 'invalid_input', message: 'Enter a valid phone number (7–25 characters).' },
    };
  }

  try {
    // Pass only benign profile hints during signup; DB trigger ignores any role/verification claims.
    const metadata =
      input.mode === 'register'
        ? {
            full_name: trimmedName?.slice(0, 120),
            ...(trimmedPhone ? { phone_number: trimmedPhone } : {}),
            ...(input.universityId && input.campusId
              ? { university_id: input.universityId, campus_id: input.campusId }
              : {}),
          }
        : undefined;

    // Strictly restrict redirect target to the current origin (no user-controlled redirect URLs).
    const emailRedirectTo =
      typeof window !== 'undefined' &&
      (window.location.protocol === 'https:' ||
        (window.location.protocol === 'http:' &&
          (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')))
        ? `${window.location.origin}/`
        : undefined;

    const { error } = await check.client.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: input.mode === 'register',
        ...(emailRedirectTo ? { emailRedirectTo } : {}),
        ...(metadata ? { data: metadata } : {}),
      },
    });

    if (error) {
      return {
        ok: false,
        error: mapAuthError(error, 'Unable to send sign-in email right now. Please try again.'),
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: mapAuthError(err, 'Unable to send sign-in link right now. Please try again.'),
    };
  }
}

/**
 * Initiates Google OAuth sign-in via Supabase Auth.
 * Google Client ID/Secret live strictly inside Supabase Auth provider settings — never in browser code.
 * Like email sign-in, Google sign-in confirms account/email ownership only, NOT student enrolment.
 */
export async function signInWithGoogle(): Promise<{ ok: true } | { ok: false; error: AuthErrorResult }> {
  const check = assertConfigured();
  if (!check.client) return { ok: false, error: check.error };

  const redirectTo =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'https:' ||
      (window.location.protocol === 'http:' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')))
      ? `${window.location.origin}/`
      : undefined;

  try {
    const { error } = await check.client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        ...(redirectTo ? { redirectTo } : {}),
      },
    });

    if (error) {
      const msg = (error.message ?? '').toLowerCase();
      if (msg.includes('not enabled') || msg.includes('unsupported provider')) {
        return {
          ok: false,
          error: {
            code: 'unknown',
            message: 'Google sign-in is not enabled in Supabase Auth yet. Enable it under Authentication → Sign In / Providers → Google.',
          },
        };
      }
      return {
        ok: false,
        error: mapAuthError(error, 'Unable to start Google sign-in right now. Please try again.'),
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: mapAuthError(err, 'Unable to start Google sign-in right now. Please try again.'),
    };
  }
}

export async function verifyEmailOtp(
  emailInput: string,
  tokenInput: string
): Promise<{ ok: true; session: Session; user: User } | { ok: false; error: AuthErrorResult }> {
  const check = assertConfigured();
  if (!check.client) return { ok: false, error: check.error };

  const email = normalizeEmail(emailInput);
  const token = tokenInput.trim().replace(/\s+/g, '');

  if (!isValidEmail(email)) {
    return { ok: false, error: { code: 'invalid_input', message: 'Enter a valid email address.' } };
  }
  if (!OTP_RE.test(token)) {
    return {
      ok: false,
      error: { code: 'invalid_input', message: 'Enter the 6-digit numeric code sent to your email.' },
    };
  }

  try {
    const { data, error } = await check.client.auth.verifyOtp({
      email,
      token,
      type: 'email',
    });

    if (error || !data.session || !data.user) {
      return {
        ok: false,
        error: mapAuthError(error, 'That code could not be verified. Check the code or request a new one.'),
      };
    }

    return { ok: true, session: data.session, user: data.user };
  } catch (err) {
    return {
      ok: false,
      error: mapAuthError(err, 'That code could not be verified. Please try again.'),
    };
  }
}

export async function signOutAccount(): Promise<{ ok: true } | { ok: false; error: AuthErrorResult }> {
  if (!supabase) return { ok: true };
  try {
    const { error } = await supabase.auth.signOut();
    if (error) return { ok: false, error: mapAuthError(error, 'Could not sign out cleanly.') };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapAuthError(err, 'Could not sign out cleanly.') };
  }
}

export async function fetchUniversitiesWithCampuses(): Promise<DbUniversityWithCampuses[]> {
  if (!supabase) return [];
  const [{ data: unis, error: uniErr }, { data: campuses, error: campErr }] = await Promise.all([
    supabase
      .from('universities')
      .select('id, name, slug, is_active, created_at')
      .eq('is_active', true)
      .order('name', { ascending: true }),
    supabase
      .from('campuses')
      .select('id, university_id, name, location, is_active, created_at')
      .eq('is_active', true)
      .order('name', { ascending: true }),
  ]);

  if (uniErr || campErr || !unis || !campuses) return [];

  return (unis as DbUniversity[]).map((u) => ({
    ...u,
    campuses: (campuses as DbCampus[]).filter((c) => c.university_id === u.id),
  }));
}

export async function fetchOwnProfileAndRoles(userId: string): Promise<{
  profile: DbProfile | null;
  roles: DbUserRole[];
}> {
  if (!supabase) return { profile: null, roles: [] };
  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'id, full_name, username, avatar_url, university_id, campus_id, browsing_campus_id, phone_number, account_status, created_at, updated_at'
      )
      .eq('id', userId)
      .maybeSingle(),
    supabase
      .from('user_roles')
      .select('id, user_id, role, university_id, campus_id, created_at')
      .eq('user_id', userId),
  ]);

  return {
    profile: (profile as DbProfile | null) ?? null,
    roles: (roles as DbUserRole[] | null) ?? [],
  };
}

export interface UpdateProfileInput {
  full_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  phone_number?: string | null;
  browsing_campus_id?: string | null;
  university_id?: string | null;
  campus_id?: string | null;
}

export async function updateOwnProfile(
  userId: string,
  input: UpdateProfileInput
): Promise<{ ok: true; profile: DbProfile } | { ok: false; error: AuthErrorResult }> {
  const check = assertConfigured();
  if (!check.client) return { ok: false, error: check.error };

  // Explicitly allowlist safe profile columns only (never account_status, id, role, or verification status)
  const payload: Record<string, string | null> = {};

  if (input.full_name !== undefined) {
    const v = input.full_name?.trim() || null;
    if (v && v.length > 120) {
      return { ok: false, error: { code: 'invalid_input', message: 'Full name is too long.' } };
    }
    payload.full_name = v;
  }

  if (input.username !== undefined) {
    const v = input.username?.trim().toLowerCase() || null;
    if (v && !/^[a-z0-9_]{3,30}$/.test(v)) {
      return {
        ok: false,
        error: {
          code: 'invalid_input',
          message: 'Username must be 3–30 lowercase letters, numbers, or underscores.',
        },
      };
    }
    payload.username = v;
  }

  if (input.avatar_url !== undefined) {
    const v = input.avatar_url?.trim() || null;
    if (v && !HTTP_URL_RE.test(v)) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: 'Avatar URL must start with https:// or http://.' },
      };
    }
    payload.avatar_url = v;
  }

  if (input.phone_number !== undefined) {
    const v = input.phone_number?.trim() || null;
    if (v && (v.length < 7 || v.length > 25)) {
      return {
        ok: false,
        error: { code: 'invalid_input', message: 'Phone number must be 7–25 characters.' },
      };
    }
    payload.phone_number = v;
  }

  if (input.browsing_campus_id !== undefined) {
    payload.browsing_campus_id = input.browsing_campus_id || null;
  }

  if (input.university_id !== undefined && input.campus_id !== undefined) {
    payload.university_id = input.university_id || null;
    payload.campus_id = input.campus_id || null;
  }

  try {
    const { data, error } = await check.client
      .from('profiles')
      .update(payload)
      .eq('id', userId)
      .select(
        'id, full_name, username, avatar_url, university_id, campus_id, browsing_campus_id, phone_number, account_status, created_at, updated_at'
      )
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: mapAuthError(error, 'Could not update your profile. Verified university details are locked.'),
      };
    }
    return { ok: true, profile: data as DbProfile };
  } catch (err) {
    return { ok: false, error: mapAuthError(err, 'Could not update your profile.') };
  }
}

export async function updateBrowsingCampusOnly(
  userId: string,
  browsingCampusId: string
): Promise<{ ok: true } | { ok: false; error: AuthErrorResult }> {
  const res = await updateOwnProfile(userId, { browsing_campus_id: browsingCampusId });
  if (!res.ok) return res;
  return { ok: true };
}

export async function submitStudentVerification(input: {
  userId: string;
  universityId: string;
  campusId: string;
  studentIdRef: string;
}): Promise<{ ok: true; submission: DbVerificationSubmission } | { ok: false; error: AuthErrorResult }> {
  const check = assertConfigured();
  if (!check.client) return { ok: false, error: check.error };

  const studentId = input.studentIdRef.trim();
  if (studentId.length < 3 || studentId.length > 80) {
    return {
      ok: false,
      error: {
        code: 'invalid_input',
        message: 'Student ID reference must be between 3 and 80 characters.',
      },
    };
  }

  try {
    // RLS forces status = 'pending' and reviewed_by/reviewed_at = NULL.
    const { data, error } = await check.client
      .from('verification_submissions')
      .insert({
        user_id: input.userId,
        university_id: input.universityId,
        campus_id: input.campusId,
        student_id: studentId,
      })
      .select('id, user_id, university_id, campus_id, student_id, status, submitted_at, reviewed_at, reviewed_by')
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: mapAuthError(error, 'Could not submit verification request.'),
      };
    }

    return { ok: true, submission: data as DbVerificationSubmission };
  } catch (err) {
    return { ok: false, error: mapAuthError(err, 'Could not submit verification request.') };
  }
}

export async function fetchOwnVerifications(userId: string): Promise<DbVerificationSubmission[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('verification_submissions')
    .select('id, user_id, university_id, campus_id, student_id, status, submitted_at, reviewed_at, reviewed_by')
    .eq('user_id', userId)
    .order('submitted_at', { ascending: false });
  if (error || !data) return [];
  return data as DbVerificationSubmission[];
}

export async function fetchScopedVerifications(): Promise<DbVerificationSubmission[]> {
  if (!supabase) return [];
  // RLS automatically filters rows to the caller's authorised campus/university/super_admin scope.
  const { data, error } = await supabase
    .from('verification_submissions')
    .select('id, user_id, university_id, campus_id, student_id, status, submitted_at, reviewed_at, reviewed_by')
    .order('submitted_at', { ascending: false });
  if (error || !data) return [];
  return data as DbVerificationSubmission[];
}

export async function reviewDbVerification(input: {
  submissionId: string;
  newStatus: Exclude<DbVerificationStatus, 'pending'>;
  note?: string;
}): Promise<{ ok: true; submission: DbVerificationSubmission } | { ok: false; error: AuthErrorResult }> {
  const check = assertConfigured();
  if (!check.client) return { ok: false, error: check.error };

  try {
    const { data, error } = await check.client.rpc('review_verification_submission', {
      p_submission_id: input.submissionId,
      p_new_status: input.newStatus,
      p_note: input.note?.trim() || null,
    });

    if (error || !data) {
      return {
        ok: false,
        error: mapAuthError(
          error,
          'Review action denied. Check your campus permissions and ensure you are not reviewing your own submission.'
        ),
      };
    }

    return { ok: true, submission: data as DbVerificationSubmission };
  } catch (err) {
    return {
      ok: false,
      error: mapAuthError(err, 'Unable to record verification review.'),
    };
  }
}

export async function fetchScopedAuditLogs(): Promise<DbAuditLog[]> {
  if (!supabase) return [];
  // RLS restricts rows strictly to authorised admin scope.
  const { data, error } = await supabase
    .from('audit_logs')
    .select('id, actor_id, action, target_type, target_id, metadata, created_at')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error || !data) return [];
  return data as DbAuditLog[];
}
