import React, { useEffect, useState } from 'react';
import { Mail, ShieldCheck, AlertCircle, RefreshCw, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Modal } from '../Modal';
import { supabaseConfigStatus } from '../../lib/supabase';
import { isValidEmail, normalizeEmail, requestEmailOtp, signInWithGoogle, verifyEmailOtp } from '../../services/authService';
import type { DbUniversityWithCampuses } from '../../types/auth';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  universities: DbUniversityWithCampuses[];
  onClose: () => void;
  onAuthenticated: () => void;
  onNotify: (text: string, kind?: 'success' | 'info' | 'error') => void;
}

const RESEND_COOLDOWN_SECONDS = 45;

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = 'login',
  universities,
  onClose,
  onAuthenticated,
  onNotify,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [universityId, setUniversityId] = useState('');
  const [campusId, setCampusId] = useState('');
  const [otp, setOtp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [showCodeEntry, setShowCodeEntry] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setErrorMsg(null);
      setStep('email');
      setOtp('');
      setShowCodeEntry(false);
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!universityId && universities.length > 0) {
      setUniversityId(universities[0].id);
      setCampusId(universities[0].campuses[0]?.id ?? '');
    }
  }, [universities, universityId]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const selectedUniversity = universities.find((u) => u.id === universityId);
  const availableCampuses = selectedUniversity?.campuses ?? [];

  const handleRequestOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg(null);

    if (!supabaseConfigStatus.configured) {
      setErrorMsg(supabaseConfigStatus.reason);
      return;
    }

    const cleanedEmail = normalizeEmail(email);
    if (!isValidEmail(cleanedEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestEmailOtp({
        email: cleanedEmail,
        mode,
        fullName: mode === 'register' ? fullName : undefined,
        phoneNumber: mode === 'register' ? phoneNumber : undefined,
        universityId: mode === 'register' ? universityId || undefined : undefined,
        campusId: mode === 'register' ? campusId || undefined : undefined,
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      setStep('otp');
      setOtp('');
      setShowCodeEntry(false);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      onNotify('Sign-in link sent. Check your inbox (and spam folder).', 'info');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    setSubmitting(true);
    try {
      const res = await verifyEmailOtp(email, otp);
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      onNotify('Signed in successfully. Email confirmed — student verification remains a separate step.', 'success');
      setStep('email');
      setOtp('');
      onAuthenticated();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    if (!supabaseConfigStatus.configured) {
      setErrorMsg(supabaseConfigStatus.reason);
      return;
    }
    setGoogleSubmitting(true);
    try {
      const res = await signInWithGoogle();
      if (!res.ok) {
        setErrorMsg(res.error.message);
        setGoogleSubmitting(false);
      }
      // On success, browser redirects to Google and returns to the app origin.
    } catch {
      setErrorMsg('Unable to start Google sign-in right now. Please try again.');
      setGoogleSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'register' ? 'Create your Tinkerly account' : 'Sign in to Tinkerly'}
      subtitle="Continue with Google or passwordless email via Supabase"
      size="sm"
    >
      <div className="space-y-4">
        {!supabaseConfigStatus.configured && (
          <div
            role="alert"
            className="rounded-xl border border-[#843216]/35 bg-[#F4E4DD] dark:border-[#D96F4A]/40 dark:bg-[#3A2218] p-3.5 text-xs text-[#6E2810] dark:text-[#F4C4B2] space-y-1.5"
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Supabase setup required
            </div>
            <p className="leading-relaxed">{supabaseConfigStatus.reason}</p>
            <p className="opacity-90">
              See <span className="font-mono font-medium">SUPABASE_SETUP.md</span> for configuration steps. Your local prototype data stays intact.
            </p>
          </div>
        )}

        {/* Mode Tabs */}
        {step === 'email' && (
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#F6EADB] dark:bg-[#131B14] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                mode === 'login'
                  ? 'bg-[#FFFFFF] dark:bg-[#233224] text-[#182319] dark:text-[#FAF8F5]'
                  : 'text-[#5B5248] dark:text-[#BDB5AA]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                mode === 'register'
                  ? 'bg-[#FFFFFF] dark:bg-[#233224] text-[#182319] dark:text-[#FAF8F5]'
                  : 'text-[#5B5248] dark:text-[#BDB5AA]'
              }`}
            >
              Create account
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#843216]/35 bg-[#F4E4DD] dark:border-[#D96F4A]/40 dark:bg-[#3A2218] px-3.5 py-2.5 text-xs text-[#843216] dark:text-[#F4C4B2]"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {step === 'email' ? (
          <div className="space-y-3.5">
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={googleSubmitting || submitting || !supabaseConfigStatus.configured}
              className="flex w-full min-h-[44px] items-center justify-center gap-2.5 rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#1E2B20] px-4 text-sm font-semibold text-[#182319] dark:text-[#FAF8F5] hover:bg-[#F6EADB] dark:hover:bg-[#263628] disabled:opacity-50 transition-colors"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45c-.28 1.48-1.12 2.74-2.38 3.58v2.97h3.85c2.25-2.07 3.57-5.13 3.57-8.58z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.85-2.97c-1.07.72-2.44 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.27v3.08C3.25 21.31 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.25 14.31A7.18 7.18 0 0 1 4.87 12c0-.8.14-1.58.38-2.31V6.61H1.27A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l3.98-3.08z" />
                <path fill="#EA4335" d="M12 4.72c1.76 0 3.34.61 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.69 1.27 6.61l3.98 3.08C6.2 6.84 8.86 4.72 12 4.72z" />
              </svg>
              {googleSubmitting ? 'Redirecting to Google...' : 'Continue with Google'}
            </button>

            <div className="flex items-center gap-3 text-[11px] font-medium text-[#5B5248] dark:text-[#BDB5AA]">
              <span className="h-px flex-1 bg-[#E8D7C1] dark:bg-[#2A3B2C]" />
              <span>or continue with email</span>
              <span className="h-px flex-1 bg-[#E8D7C1] dark:bg-[#2A3B2C]" />
            </div>

            <form onSubmit={handleRequestOtp} className="space-y-3.5">
            {mode === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="tk-auth-name"
                    className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1"
                  >
                    Full name
                  </label>
                  <input
                    id="tk-auth-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Ama Mensah"
                    autoComplete="name"
                    className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
                  />
                </div>

                {universities.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="tk-auth-uni"
                        className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1"
                      >
                        University
                      </label>
                      <select
                        id="tk-auth-uni"
                        value={universityId}
                        onChange={(e) => {
                          const nextUniId = e.target.value;
                          setUniversityId(nextUniId);
                          const nextUni = universities.find((u) => u.id === nextUniId);
                          setCampusId(nextUni?.campuses[0]?.id ?? '');
                        }}
                        className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
                      >
                        {universities.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="tk-auth-campus"
                        className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1"
                      >
                        Enrolled campus
                      </label>
                      <select
                        id="tk-auth-campus"
                        value={campusId}
                        onChange={(e) => setCampusId(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
                      >
                        {availableCampuses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="tk-auth-phone"
                    className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1"
                  >
                    Phone number (optional, private)
                  </label>
                  <input
                    id="tk-auth-phone"
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+233 24 000 0000"
                    autoComplete="tel"
                    className="w-full min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="tk-auth-email"
                className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1"
              >
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5B5248] dark:text-[#BDB5AA]" />
                <input
                  id="tk-auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu.gh"
                  autoComplete="email"
                  className="w-full min-h-[44px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] pl-9 pr-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
                />
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl bg-[#F6EADB] dark:bg-[#223023] p-3 text-xs text-[#4C443B] dark:text-[#CEC6BC] leading-relaxed">
              <ShieldCheck className="h-4 w-4 text-[#843216] dark:text-[#D96F4A] mt-0.5 shrink-0" />
              <span>
                We&apos;ll send a one-time <strong>sign-in link</strong> to your email. Email confirmation proves <strong>email ownership only</strong> — student enrolment verification is a separate admin-reviewed step.
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting || googleSubmitting || !supabaseConfigStatus.configured}
              className="w-full min-h-[44px] rounded-xl bg-[#843216] px-4 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] disabled:opacity-50 dark:bg-[#D96F4A] dark:text-[#182319] dark:hover:bg-[#E4815E] transition-colors"
            >
              {submitting ? 'Sending link...' : 'Send sign-in link'}
            </button>
          </form>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#F6EADB] dark:bg-[#223023] p-3.5 text-xs text-[#4C443B] dark:text-[#CEC6BC] flex items-start gap-2.5 leading-relaxed">
              <CheckCircle2 className="h-4 w-4 text-[#843216] dark:text-[#D96F4A] mt-0.5 shrink-0" />
              <div className="space-y-1.5">
                <p className="font-semibold text-[#182319] dark:text-[#FAF8F5]">
                  Check your email for your sign-in link
                </p>
                <p>
                  We sent a one-time link to <strong className="text-[#182319] dark:text-[#FAF8F5]">{normalizeEmail(email)}</strong>. Click <strong>Sign in</strong> inside that email and open it in this same browser to continue.
                </p>
                <p className="opacity-85">
                  Don&apos;t see it? Check your spam or promotions folder.
                </p>
              </div>
            </div>

            {!showCodeEntry ? (
              <button
                type="button"
                onClick={() => setShowCodeEntry(true)}
                className="w-full min-h-[40px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-xs font-medium text-[#5B5248] dark:text-[#C7BEB3] hover:text-[#182319] dark:hover:text-[#FAF8F5] transition-colors"
              >
                Have a 6-digit code instead?
              </button>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-3 pt-1 border-t border-[#E8D7C1] dark:border-[#2A3B2C]">
                <div>
                  <label
                    htmlFor="tk-auth-otp"
                    className="block text-xs font-semibold text-[#182319] dark:text-[#FAF8F5] mb-1"
                  >
                    6-digit verification code
                  </label>
                  <input
                    id="tk-auth-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    maxLength={8}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="123456"
                    className="w-full min-h-[48px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-4 text-center font-mono text-xl tracking-[0.35em] text-[#182319] dark:text-[#FAF8F5]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || otp.length < 6}
                  className="w-full min-h-[44px] rounded-xl bg-[#843216] px-4 text-sm font-semibold text-[#FAF8F5] hover:bg-[#6E2810] disabled:opacity-50 dark:bg-[#D96F4A] dark:text-[#182319] dark:hover:bg-[#E4815E] transition-colors"
                >
                  {submitting ? 'Verifying...' : 'Verify & continue'}
                </button>
              </form>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setOtp('');
                  setShowCodeEntry(false);
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1 font-medium text-[#5B5248] dark:text-[#C7BEB3] hover:text-[#182319] dark:hover:text-[#FAF8F5]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Change email
              </button>

              <button
                type="button"
                disabled={cooldown > 0 || submitting}
                onClick={() => void handleRequestOtp()}
                className="inline-flex items-center gap-1 font-semibold text-[#843216] dark:text-[#D96F4A] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend link'}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
