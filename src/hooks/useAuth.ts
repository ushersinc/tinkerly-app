import { useCallback, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabaseConfigStatus } from '../lib/supabase';
import {
  fetchOwnProfileAndRoles,
  fetchOwnVerifications,
  fetchScopedAuditLogs,
  fetchScopedVerifications,
  fetchUniversitiesWithCampuses,
  getInitialSession,
  hasAnyBackendAdminRole,
  isBackendSuperAdmin,
  reviewDbVerification,
  signOutAccount,
  subscribeToAuthChanges,
  submitStudentVerification,
  updateBrowsingCampusOnly,
  updateOwnProfile,
  type UpdateProfileInput,
} from '../services/authService';
import type {
  DbAuditLog,
  DbProfile,
  DbUniversityWithCampuses,
  DbUserRole,
  DbVerificationStatus,
  DbVerificationSubmission,
} from '../types/auth';

export function useAuth() {
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<DbProfile | null>(null);
  const [roles, setRoles] = useState<DbUserRole[]>([]);
  const [universities, setUniversities] = useState<DbUniversityWithCampuses[]>([]);
  const [ownVerifications, setOwnVerifications] = useState<DbVerificationSubmission[]>([]);
  const [scopedVerifications, setScopedVerifications] = useState<DbVerificationSubmission[]>([]);
  const [auditLogs, setAuditLogs] = useState<DbAuditLog[]>([]);
  const [authRedirectError, setAuthRedirectError] = useState<string | null>(null);

  const hydrateUserData = useCallback(async (activeUser: User | null) => {
    if (!activeUser) {
      setProfile(null);
      setRoles([]);
      setOwnVerifications([]);
      setScopedVerifications([]);
      setAuditLogs([]);
      return;
    }

    const [{ profile: nextProfile, roles: nextRoles }, myVers] = await Promise.all([
      fetchOwnProfileAndRoles(activeUser.id),
      fetchOwnVerifications(activeUser.id),
    ]);

    setProfile(nextProfile);
    setRoles(nextRoles);
    setOwnVerifications(myVers);

    if (hasAnyBackendAdminRole(nextRoles)) {
      const [allVers, logs] = await Promise.all([
        fetchScopedVerifications(),
        fetchScopedAuditLogs(),
      ]);
      setScopedVerifications(allVers);
      setAuditLogs(logs);
    } else {
      setScopedVerifications([]);
      setAuditLogs([]);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }

    let mounted = true;

    (async () => {
      try {
        // Capture any OAuth/Magic Link error parameters safely before clearing them.
        if (typeof window !== 'undefined') {
          const searchParams = new URLSearchParams(window.location.search);
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          const errCode = searchParams.get('error_code') || hashParams.get('error_code') || '';
          const errFlag = searchParams.get('error') || hashParams.get('error') || '';
          if (errCode || errFlag) {
            const friendly =
              errCode === 'otp_expired'
                ? 'That sign-in link has expired. Request a fresh link and open it in this same browser.'
                : 'That sign-in link could not be verified. Request a fresh link and try again.';
            setAuthRedirectError(friendly);
            searchParams.delete('error');
            searchParams.delete('error_code');
            searchParams.delete('error_description');
            hashParams.delete('error');
            hashParams.delete('error_code');
            hashParams.delete('error_description');
            const nextQuery = searchParams.toString();
            const nextHash = hashParams.toString();
            const cleanUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${nextHash ? `#${nextHash}` : ''}`;
            window.history.replaceState({}, document.title, cleanUrl);
          }
        }

        const [initialSession, dbUnis] = await Promise.all([
          getInitialSession(),
          fetchUniversitiesWithCampuses(),
        ]);
        if (!mounted) return;
        setUniversities(dbUnis);
        setSession(initialSession);
        setUser(initialSession?.user ?? null);
        await hydrateUserData(initialSession?.user ?? null);
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();

    const unsubscribe = subscribeToAuthChanges((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      void hydrateUserData(nextSession?.user ?? null);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [hydrateUserData]);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const dbUnis = await fetchUniversitiesWithCampuses();
    setUniversities(dbUnis);
    await hydrateUserData(user);
  }, [hydrateUserData, user]);

  const signOut = useCallback(async () => {
    const res = await signOutAccount();
    if (res.ok) {
      setSession(null);
      setUser(null);
      setProfile(null);
      setRoles([]);
      setOwnVerifications([]);
      setScopedVerifications([]);
      setAuditLogs([]);
    }
    return res;
  }, []);

  const saveProfile = useCallback(
    async (input: UpdateProfileInput) => {
      if (!user) return { ok: false as const, error: { message: 'Sign in required.', code: 'unauthorized' as const } };
      const res = await updateOwnProfile(user.id, input);
      if (res.ok) setProfile(res.profile);
      return res;
    },
    [user]
  );

  const setBrowsingCampus = useCallback(
    async (campusId: string) => {
      if (!user) return { ok: false as const, error: { message: 'Sign in required.', code: 'unauthorized' as const } };
      const res = await updateBrowsingCampusOnly(user.id, campusId);
      if (res.ok) {
        setProfile((prev) => (prev ? { ...prev, browsing_campus_id: campusId } : prev));
      }
      return res;
    },
    [user]
  );

  const submitVerification = useCallback(
    async (universityId: string, campusId: string, studentIdRef: string) => {
      if (!user) return { ok: false as const, error: { message: 'Sign in required.', code: 'unauthorized' as const } };
      const res = await submitStudentVerification({
        userId: user.id,
        universityId,
        campusId,
        studentIdRef,
      });
      if (res.ok) {
        setOwnVerifications((prev) => [res.submission, ...prev]);
      }
      return res;
    },
    [user]
  );

  const reviewVerification = useCallback(
    async (submissionId: string, newStatus: Exclude<DbVerificationStatus, 'pending'>, note?: string) => {
      const res = await reviewDbVerification({ submissionId, newStatus, note });
      if (res.ok) {
        await hydrateUserData(user);
      }
      return res;
    },
    [hydrateUserData, user]
  );

  const latestOwnVerification = ownVerifications[0] ?? null;
  const studentVerifiedInDb = ownVerifications.some((v) => v.status === 'approved');
  const hasRealAdminAccess = hasAnyBackendAdminRole(roles);
  const superAdmin = isBackendSuperAdmin(roles);

  return {
    isConfigured: isSupabaseConfigured,
    configStatus: supabaseConfigStatus,
    isLoading,
    session,
    user,
    isAuthenticated: !!user && !!session,
    profile,
    roles,
    universities,
    ownVerifications,
    latestOwnVerification,
    studentVerifiedInDb,
    scopedVerifications,
    auditLogs,
    hasRealAdminAccess,
    isSuperAdmin: superAdmin,
    authRedirectError,
    clearAuthRedirectError: () => setAuthRedirectError(null),
    refresh,
    signOut,
    saveProfile,
    setBrowsingCampus,
    submitVerification,
    reviewVerification,
  };
}
