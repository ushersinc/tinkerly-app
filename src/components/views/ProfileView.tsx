import React, { useRef, useState } from 'react';
import {
  Download,
  Upload,
  RotateCcw,
  ShieldCheck,
  Sun,
  Moon,
  Monitor,
  Compass,
  Lock,
  AlertTriangle,
  LogIn,
  LogOut,
  AlertCircle,
} from 'lucide-react';
import { PWAInstallButton } from '../PWAInstallButton';
import { exportStateJson, formatGhs, formatRelativeTime, makeId, parseImportedState } from '../../lib/storage';
import type {
  DbProfile,
  DbUniversityWithCampuses,
  DbUserRole,
  DbVerificationSubmission,
} from '../../types/auth';
import type {
  AppState,
  Campus,
  NavTab,
  ThemePreference,
  University,
  UserProfile,
  UserRole,
  VerificationSubmission,
} from '../../types/tinkerly';

interface ProfileViewProps {
  state: AppState;
  university: University;
  campus: Campus;
  themePref: ThemePreference;
  isSupabaseConfigured: boolean;
  supabaseConfigReason?: string;
  isSupabaseAuthenticated: boolean;
  authEmail: string | null;
  authProfile: DbProfile | null;
  authRoles: DbUserRole[];
  hasRealAdminAccess: boolean;
  dbUniversities: DbUniversityWithCampuses[];
  dbOwnVerifications: DbVerificationSubmission[];
  studentVerifiedInDb: boolean;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onSignOut: () => Promise<void>;
  onSubmitDbVerification: (
    universityId: string,
    campusId: string,
    studentIdRef: string
  ) => Promise<{ ok: boolean; message?: string }>;
  onSetTheme: (pref: ThemePreference) => void;
  onUpdateUser: (updater: (prev: UserProfile) => UserProfile) => void;
  onAddVerification: (sub: VerificationSubmission) => void;
  onReplaceState: (next: AppState) => void;
  onResetState: () => void;
  onOpenTour: () => void;
  onOpenAdmin: () => void;
  onNavigate: (tab: NavTab) => void;
  onReportIssue: () => void;
  onNotify: (text: string, kind?: 'success' | 'info' | 'error') => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  state,
  university,
  campus,
  themePref,
  isSupabaseConfigured,
  supabaseConfigReason,
  isSupabaseAuthenticated,
  authEmail,
  authProfile,
  authRoles,
  hasRealAdminAccess,
  dbUniversities,
  dbOwnVerifications,
  studentVerifiedInDb,
  onOpenAuth,
  onSignOut,
  onSubmitDbVerification,
  onSetTheme,
  onUpdateUser,
  onAddVerification,
  onReplaceState,
  onResetState,
  onOpenTour,
  onOpenAdmin,
  onReportIssue,
  onNotify,
}) => {
  const [section, setSection] = useState<'profile' | 'verification' | 'earnings' | 'settings'>('profile');
  const [sellerBusiness, setSellerBusiness] = useState(state.user.sellerBusinessName ?? '');
  const [sellerWhatsApp, setSellerWhatsApp] = useState(state.user.sellerWhatsApp ?? '');
  const [idRef, setIdRef] = useState('');
  const [dbUniId, setDbUniId] = useState('');
  const [dbCampusId, setDbCampusId] = useState('');
  const [submittingDbVer, setSubmittingDbVer] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activeDbUniId = dbUniId || authProfile?.university_id || dbUniversities[0]?.id || '';
  const activeDbUni = dbUniversities.find((u) => u.id === activeDbUniId);
  const activeDbCampusId =
    dbCampusId || authProfile?.campus_id || activeDbUni?.campuses[0]?.id || '';

  const joinedClubs = state.clubs.filter((c) => c.isJoined);
  const myProducts = state.products.filter((p) => p.sellerId === state.user.id);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onNotify('Profile preferences saved offline to this device.', 'success');
  };

  const handleSubmitSellerVerification = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellerBusiness.trim()) {
      onNotify('Enter your student business or display brand name.', 'error');
      return;
    }
    const sub: VerificationSubmission = {
      id: makeId('ver'),
      userId: state.user.id,
      userDisplayName: state.user.displayName,
      universityId: university.id,
      campusId: campus.id,
      type: 'seller',
      method: 'seller_profile',
      referenceLabel: `Business: ${sellerBusiness.trim()} · WhatsApp: ${sellerWhatsApp.trim()}`,
      businessName: sellerBusiness.trim(),
      status: 'pending',
      submittedAt: new Date().toISOString(),
    };
    onAddVerification(sub);
    onUpdateUser((prev) => ({
      ...prev,
      sellerBusinessName: sellerBusiness.trim(),
      sellerWhatsApp: sellerWhatsApp.trim(),
      sellerVerificationStatus: 'pending',
    }));
    onNotify('Seller verification submitted for review.', 'success');
  };

  const handleSubmitStudentVerification = (e: React.FormEvent) => {
    e.preventDefault();
    if (!idRef.trim()) {
      onNotify('Provide a student ID reference label (never enter your portal password).', 'error');
      return;
    }
    const sub: VerificationSubmission = {
      id: makeId('ver'),
      userId: state.user.id,
      userDisplayName: state.user.displayName,
      universityId: university.id,
      campusId: campus.id,
      type: 'student',
      method: 'student_id',
      referenceLabel: `ID ref: ${idRef.trim()} (private review only)`,
      status: 'pending',
      submittedAt: new Date().toISOString(),
    };
    onAddVerification(sub);
    onUpdateUser((prev) => ({ ...prev, studentVerificationStatus: 'pending' }));
    setIdRef('');
    onNotify('Student ID reference submitted for private review.', 'success');
  };

  const handleExport = () => {
    const blob = new Blob([exportStateJson(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tinkerly-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Local backup downloaded.', 'success');
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseImportedState(String(reader.result || ''));
      if (!parsed) {
        onNotify('Could not read that backup file.', 'error');
      } else {
        onReplaceState(parsed);
        onNotify('Local data restored from backup.', 'success');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 animate-tk-fade-up">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-5">
        <div>
          <p className="text-xs font-medium text-[#5B5248] dark:text-[#BDB5AA]">
            {isSupabaseAuthenticated
              ? `Supabase account · ${hasRealAdminAccess ? 'Authorised admin role' : 'Student role'}`
              : `Local prototype · ${state.user.role === 'admin' ? 'Admin UI preview' : state.user.role === 'club_admin' ? 'Club admin UI preview' : 'Student UI preview'}`}
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-[#182319] dark:text-[#FAF8F5]">
            {isSupabaseAuthenticated
              ? authProfile?.full_name || authEmail || 'Tinkerly Account'
              : state.user.displayName}
          </h1>
          <p className="mt-1 text-sm text-[#5B5248] dark:text-[#C7BEB3]">
            {university.shortName} · {campus.name}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton />
          {(isSupabaseAuthenticated ? hasRealAdminAccess : state.user.role === 'admin') && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#182319] px-4 text-xs font-semibold text-[#FAF8F5] dark:bg-[#F6EADB] dark:text-[#182319]"
            >
              <Lock className="h-3.5 w-3.5" />
              {isSupabaseAuthenticated ? 'Admin console' : 'Admin preview'}
            </button>
          )}
        </div>
      </div>

      {/* P0-A Supabase Authentication & Session Card */}
      <section className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#F6EADB]/70 dark:bg-[#182319] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#843216] dark:text-[#D96F4A]">
            {isSupabaseAuthenticated ? (
              <>
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Authenticated with Supabase</span>
              </>
            ) : !isSupabaseConfigured ? (
              <>
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>Local prototype mode — Supabase not configured</span>
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4 shrink-0" />
                <span>Not signed in — local prototype mode</span>
              </>
            )}
          </div>

          {isSupabaseAuthenticated ? (
            <div className="space-y-1 text-xs text-[#4C443B] dark:text-[#CEC6BC]">
              <p>
                Signed in as <strong className="text-[#182319] dark:text-[#FAF8F5]">{authEmail}</strong>{' '}
                (email ownership confirmed — student verification is{' '}
                <strong className="text-[#182319] dark:text-[#FAF8F5]">
                  {studentVerifiedInDb ? 'approved' : 'not yet approved'}
                </strong>
                ).
              </p>
              <p>
                Backend roles:{' '}
                <strong className="text-[#182319] dark:text-[#FAF8F5]">
                  {authRoles.length > 0
                    ? authRoles.map((r) => r.role.replace(/_/g, ' ')).join(', ')
                    : 'student'}
                </strong>
                . Local prototype data (<span className="font-mono">tinkerly_state_v1</span>) stays preserved on this device.
              </p>
            </div>
          ) : (
            <p className="text-xs text-[#4C443B] dark:text-[#CEC6BC] leading-relaxed">
              {!isSupabaseConfigured
                ? supabaseConfigReason
                : 'Sign in or register using email OTP to authenticate your account, submit private student verification, and sync your browsing campus securely.'}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isSupabaseAuthenticated ? (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#233224] px-4 text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] hover:bg-[#F4E4DD] dark:hover:bg-[#2D402E]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#843216] px-4 text-xs font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319]"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#233224] px-4 text-xs font-semibold text-[#182319] dark:text-[#FAF8F5]"
              >
                Create account
              </button>
            </>
          )}
        </div>
      </section>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[#F6EADB] dark:bg-[#182319] p-1 border border-[#E8D7C1] dark:border-[#2A3B2C]">
        {(
          [
            ['profile', 'Profile'],
            ['verification', 'Verification'],
            ['earnings', 'Earnings & enquiries'],
            ['settings', 'Settings & offline data'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              section === id
                ? 'bg-[#FFFFFF] dark:bg-[#263628] text-[#182319] dark:text-[#FAF8F5]'
                : 'text-[#5B5248] dark:text-[#BDB5AA] hover:text-[#182319] dark:hover:text-[#FAF8F5]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* PROFILE */}
      {section === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
              Account details
            </h2>
            <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
              Full legal name, email, and phone remain private and are never placed on your public profile.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1">
                  Display name (public)
                </label>
                <input
                  type="text"
                  value={state.user.displayName}
                  onChange={(e) => onUpdateUser((u) => ({ ...u, displayName: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1">
                  Full name (private)
                </label>
                <input
                  type="text"
                  value={state.user.fullName}
                  onChange={(e) => onUpdateUser((u) => ({ ...u, fullName: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1">
                  Programme
                </label>
                <input
                  type="text"
                  value={state.user.programme}
                  onChange={(e) => onUpdateUser((u) => ({ ...u, programme: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1">
                  Level
                </label>
                <input
                  type="text"
                  value={state.user.level}
                  onChange={(e) => onUpdateUser((u) => ({ ...u, level: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1">
                Public bio
              </label>
              <textarea
                rows={3}
                value={state.user.bio}
                onChange={(e) => onUpdateUser((u) => ({ ...u, bio: e.target.value }))}
                className="w-full rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 py-2 text-sm text-[#182319] dark:text-[#FAF8F5]"
              />
            </div>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#843216] px-5 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] dark:bg-[#D96F4A] dark:text-[#182319]"
            >
              Save profile
            </button>
          </form>

          <aside className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl bg-[#F6EADB] dark:bg-[#182319] border border-[#E8D7C1] dark:border-[#2A3B2C] p-5 space-y-2">
              <div className="text-xs font-semibold text-[#843216] dark:text-[#D96F4A]">
                Public profile preview
              </div>
              <h3 className="font-display text-xl font-semibold text-[#182319] dark:text-[#FAF8F5]">
                {state.user.displayName}
              </h3>
              <p className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                {university.shortName} · {campus.name}
                {state.user.privacyPrefs.showProgramme ? ` · ${state.user.level}` : ''}
              </p>
              <p className="text-sm text-[#352F29] dark:text-[#E2DBD2] pt-1 leading-relaxed">
                {state.user.bio}
              </p>
              <div className="pt-2 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                Student status: <strong className="text-[#182319] dark:text-[#FAF8F5]">{state.user.studentVerificationStatus}</strong> · Seller status: <strong className="text-[#182319] dark:text-[#FAF8F5]">{state.user.sellerVerificationStatus}</strong>
              </div>
              {state.user.privacyPrefs.showClubs && joinedClubs.length > 0 && (
                <div className="pt-2 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                  Clubs: {joinedClubs.map((c) => c.name).join(', ')}
                </div>
              )}
              <div className="pt-1 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                Active listings on this account: {myProducts.length}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* VERIFICATION */}
      {section === 'verification' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#843216] dark:text-[#D96F4A]" />
              <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Student verification
              </h2>
            </div>

            {isSupabaseAuthenticated ? (
              <>
                <p className="text-xs text-[#4C443B] dark:text-[#CEC6BC] leading-relaxed">
                  Status in PostgreSQL:{' '}
                  <strong className="capitalize">
                    {studentVerifiedInDb
                      ? 'Approved'
                      : dbOwnVerifications[0]?.status.replace('_', ' ') || 'Not submitted'}
                  </strong>
                  . Submissions are saved directly in Supabase (never in localStorage) and reviewed strictly by authorised campus/university admins. Never enter your university portal password.
                </p>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!activeDbUniId || !activeDbCampusId) {
                      onNotify('Select your university and enrolled campus.', 'error');
                      return;
                    }
                    if (idRef.trim().length < 3) {
                      onNotify('Enter a valid student ID reference (at least 3 characters).', 'error');
                      return;
                    }
                    setSubmittingDbVer(true);
                    try {
                      const res = await onSubmitDbVerification(activeDbUniId, activeDbCampusId, idRef);
                      if (res.ok) {
                        setIdRef('');
                        onNotify('Verification submitted securely to Supabase for admin review.', 'success');
                      } else {
                        onNotify(res.message ?? 'Could not submit verification.', 'error');
                      }
                    } finally {
                      setSubmittingDbVer(false);
                    }
                  }}
                  className="space-y-3"
                >
                  {dbUniversities.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <select
                        aria-label="University for verification"
                        value={activeDbUniId}
                        onChange={(e) => {
                          const nextUni = e.target.value;
                          setDbUniId(nextUni);
                          const match = dbUniversities.find((u) => u.id === nextUni);
                          setDbCampusId(match?.campuses[0]?.id ?? '');
                        }}
                        className="w-full min-h-[40px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-xs text-[#182319] dark:text-[#FAF8F5]"
                      >
                        {dbUniversities.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Enrolled campus for verification"
                        value={activeDbCampusId}
                        onChange={(e) => setDbCampusId(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-xs text-[#182319] dark:text-[#FAF8F5]"
                      >
                        {(activeDbUni?.campuses ?? []).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <input
                    type="text"
                    value={idRef}
                    onChange={(e) => setIdRef(e.target.value)}
                    placeholder="Student ID reference label (never portal password)"
                    className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
                  />
                  <button
                    type="submit"
                    disabled={submittingDbVer}
                    className="min-h-[42px] rounded-xl bg-[#843216] px-4 text-xs font-semibold text-[#FAF8F5] disabled:opacity-50 dark:bg-[#D96F4A] dark:text-[#182319]"
                  >
                    {submittingDbVer ? 'Submitting...' : 'Submit securely for review'}
                  </button>
                </form>

                {dbOwnVerifications.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#E8D7C1] dark:border-[#2A3B2C]">
                    <div className="text-[11px] font-semibold text-[#5B5248] dark:text-[#BDB5AA]">
                      Your Supabase submissions
                    </div>
                    {dbOwnVerifications.map((sub) => (
                      <div
                        key={sub.id}
                        className="rounded-xl bg-[#FAF8F5] dark:bg-[#131B14] border border-[#E8D7C1] dark:border-[#2A3B2C] px-3 py-2 text-xs flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-[#182319] dark:text-[#FAF8F5] truncate">
                          {sub.student_id}
                        </span>
                        <span className="capitalize font-semibold text-[#843216] dark:text-[#D96F4A] shrink-0">
                          {sub.status.replace('_', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="text-xs text-[#4C443B] dark:text-[#CEC6BC] leading-relaxed">
                  Local prototype status: <strong className="capitalize">{state.user.studentVerificationStatus.replace('_', ' ')}</strong>. Sign in with Supabase to submit a real private verification request. Note: email OTP confirms email ownership only—never enter your university portal password here.
                </p>
                <form onSubmit={handleSubmitStudentVerification} className="space-y-3">
                  <input
                    type="text"
                    value={idRef}
                    onChange={(e) => setIdRef(e.target.value)}
                    placeholder="Student ID card or registration reference (local preview)"
                    className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#F6EADB] dark:bg-[#233224] px-4 text-xs font-semibold text-[#182319] dark:text-[#FAF8F5]"
                  >
                    Submit local preview request
                  </button>
                </form>
              </>
            )}
          </div>

          <div className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
              Seller & earner profile
            </h2>
            <p className="text-xs text-[#4C443B] dark:text-[#CEC6BC] leading-relaxed">
              Linked directly to this same student account. Status: <strong className="capitalize">{state.user.sellerVerificationStatus.replace('_', ' ')}</strong>. A verification badge confirms checks were completed, not payment protection.
            </p>
            <form onSubmit={handleSubmitSellerVerification} className="space-y-3">
              <input
                type="text"
                value={sellerBusiness}
                onChange={(e) => setSellerBusiness(e.target.value)}
                placeholder="Business or shop name"
                className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
              />
              <input
                type="text"
                value={sellerWhatsApp}
                onChange={(e) => setSellerWhatsApp(e.target.value)}
                placeholder="WhatsApp contact number"
                className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
              />
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-[#843216] px-4 text-xs font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
              >
                Request seller verification
              </button>
            </form>
          </div>
        </div>
      )}

      {/* HONEST EARNINGS & ENQUIRIES */}
      {section === 'earnings' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-[#F6EADB]/80 dark:bg-[#182319] border border-[#E8D7C1] dark:border-[#2A3B2C] p-5 text-sm text-[#4C443B] dark:text-[#CEC6BC]">
            <strong className="font-semibold text-[#182319] dark:text-[#FAF8F5]">No fabricated balances:</strong>{' '}
            Integrated payments, wallets, and payouts are not active in this local offline build. External WhatsApp enquiries are strictly listed separately and are never counted as verified income.
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              ['Revenue', 'GH₵0'],
              ['Profit', 'GH₵0'],
              ['Pending', 'GH₵0'],
              ['Confirmed', 'GH₵0'],
              ['Withdrawable', 'GH₵0'],
            ].map(([label, val]) => (
              <div
                key={label}
                className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-4"
              >
                <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">{label}</div>
                <div className="mt-1 font-mono text-xl font-medium text-[#182319] dark:text-[#FAF8F5] tabular-nums">
                  {val}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
              External WhatsApp enquiries (unverified)
            </h2>
            {state.enquiries.length === 0 ? (
              <p className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-6 text-sm text-[#5B5248] dark:text-[#C7BEB3]">
                No WhatsApp enquiries logged yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {state.enquiries.map((enq) => (
                  <div
                    key={enq.id}
                    className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-4 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                      <span>Handoff opened · Unverified external contact</span>
                      <span>{formatRelativeTime(enq.createdAt)}</span>
                    </div>
                    <ul className="mt-2 space-y-1 text-[#182319] dark:text-[#FAF8F5]">
                      {enq.items.map((item, idx) => (
                        <li key={idx} className="tabular-nums">
                          {item.quantity}x {item.title} — {formatGhs(item.unitPriceGhs * item.quantity)} ({item.sellerName})
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SETTINGS & OFFLINE DATA */}
      {section === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Appearance
              </h2>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {(
                  [
                    ['light', 'Light', Sun],
                    ['dark', 'Dark', Moon],
                    ['system', 'System', Monitor],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSetTheme(id)}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                      themePref === id
                        ? 'border-[#843216] bg-[#F4E4DD] text-[#843216] dark:border-[#D96F4A] dark:bg-[#3A2218] dark:text-[#F4C4B2]'
                        : 'border-[#E8D7C1] dark:border-[#2A3B2C] text-[#5B5248] dark:text-[#C7BEB3]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-[#E8D7C1] dark:border-[#2A3B2C] pt-4">
              <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Local UI preview role (no backend privileges)
              </h2>
              <p className="mt-1 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                Strictly for offline UI testing. Switching this value never changes your Supabase{' '}
                <span className="font-mono">user_roles</span> or grants real administrative permissions—PostgreSQL Row Level Security enforces all real access.
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {(
                  [
                    ['student', 'Student'],
                    ['club_admin', 'Club Admin'],
                    ['admin', 'Admin UI'],
                  ] as [UserRole, string][]
                ).map(([r, label]) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      onUpdateUser((u) => ({ ...u, role: r }));
                      onNotify(`Switched local UI preview to ${label} (no real backend privileges).`, 'info');
                    }}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold transition-colors ${
                      state.user.role === r
                        ? 'border-[#843216] bg-[#F4E4DD] text-[#843216] dark:border-[#D96F4A] dark:bg-[#3A2218] dark:text-[#F4C4B2]'
                        : 'border-[#E8D7C1] dark:border-[#2A3B2C] text-[#5B5248] dark:text-[#C7BEB3]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-[#E8D7C1] dark:border-[#2A3B2C] pt-4 space-y-2.5">
              <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Notifications & privacy
              </h2>
              {(
                [
                  ['replies', 'Comment and reply alerts'],
                  ['events', 'Campus event reminders'],
                  ['requests', 'Request lifecycle updates'],
                  ['clubUpdates', 'Club announcements'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between text-sm text-[#352F29] dark:text-[#E2DBD2]">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={state.user.notificationPrefs[key]}
                    onChange={(e) =>
                      onUpdateUser((u) => ({
                        ...u,
                        notificationPrefs: { ...u.notificationPrefs, [key]: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#843216] dark:accent-[#D96F4A]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Offline storage & backups
              </h2>
              <p className="mt-1 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                All changes persist locally in this browser. Last saved {formatRelativeTime(state.lastSavedAt)}.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] px-3.5 text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] hover:bg-[#F6EADB] dark:hover:bg-[#233224]"
                >
                  <Download className="h-4 w-4" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] px-3.5 text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] hover:bg-[#F6EADB] dark:hover:bg-[#233224]"
                >
                  <Upload className="h-4 w-4" />
                  Import backup
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImport}
                  className="hidden"
                />
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] px-3.5 text-xs font-semibold text-[#843216] dark:text-[#D96F4A]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Reset sample data
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onResetState();
                      setConfirmReset(false);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#843216] px-3.5 text-xs font-semibold text-[#FAF8F5]"
                  >
                    Confirm reset
                  </button>
                )}
              </div>
            </div>

            <div className="border-t border-[#E8D7C1] dark:border-[#2A3B2C] pt-4 space-y-2.5">
              <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Help & support
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onOpenTour}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F4E4DD] dark:bg-[#3A2218] px-3.5 text-xs font-semibold text-[#843216] dark:text-[#F4C4B2]"
                >
                  <Compass className="h-4 w-4" />
                  Replay onboarding tour
                </button>
                <button
                  type="button"
                  onClick={onReportIssue}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] px-3.5 text-xs font-semibold text-[#182319] dark:text-[#FAF8F5]"
                >
                  <AlertTriangle className="h-4 w-4" />
                  Report issue or user
                </button>
              </div>
            </div>

            <div className="border-t border-[#E8D7C1] dark:border-[#2A3B2C] pt-4 space-y-2">
              <h2 className="font-display text-base font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Account status
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateUser((u) => ({ ...u, deactivated: !u.deactivated }));
                    onNotify(state.user.deactivated ? 'Account reactivated locally.' : 'Account marked deactivated locally.', 'info');
                  }}
                  className="min-h-[38px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] px-3.5 text-xs font-medium text-[#5B5248] dark:text-[#C7BEB3]"
                >
                  {state.user.deactivated ? 'Reactivate account' : 'Deactivate account'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateUser((u) => ({ ...u, deletionRequested: true }));
                    onNotify('Account deletion request recorded locally (audit logs retained).', 'info');
                  }}
                  className="min-h-[38px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] px-3.5 text-xs font-medium text-[#843216] dark:text-[#D96F4A]"
                >
                  {state.user.deletionRequested ? 'Deletion requested' : 'Request deletion'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
