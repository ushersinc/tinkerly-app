import React, { useState } from 'react';
import { Lock, ShieldCheck, AlertTriangle, ClipboardList, Send } from 'lucide-react';
import { formatRelativeTime, makeId } from '../../lib/storage';
import type {
  AppState,
  AuditLogEntry,
  CommunityPost,
  ReportRecord,
  VerificationStatus,
  VerificationSubmission,
} from '../../types/tinkerly';

import type {
  DbAuditLog,
  DbUniversityWithCampuses,
  DbUserRole,
  DbVerificationStatus,
  DbVerificationSubmission,
} from '../../types/auth';

interface AdminViewProps {
  state: AppState;
  isSupabaseAuthenticated: boolean;
  authUserId: string | null;
  hasRealAdminAccess: boolean;
  realAdminRoles: DbUserRole[];
  dbUniversities: DbUniversityWithCampuses[];
  dbVerifications: DbVerificationSubmission[];
  dbAuditLogs: DbAuditLog[];
  onReviewDbVerification: (
    submissionId: string,
    status: Exclude<DbVerificationStatus, 'pending'>,
    note?: string
  ) => Promise<{ ok: boolean; message?: string }>;
  onOpenAuth: () => void;
  onUpdateVerifications: (
    verId: string,
    status: VerificationStatus,
    reason?: string
  ) => void;
  onUpdateReport: (
    reportId: string,
    status: ReportRecord['status'],
    outcome: string
  ) => void;
  onPublishOfficialUpdate: (post: CommunityPost, log: AuditLogEntry) => void;
  onReturnToProfile: () => void;
  onNotify: (text: string, kind?: 'success' | 'info' | 'error') => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  state,
  isSupabaseAuthenticated,
  authUserId,
  hasRealAdminAccess,
  realAdminRoles,
  dbUniversities,
  dbVerifications,
  dbAuditLogs,
  onReviewDbVerification,
  onOpenAuth,
  onUpdateVerifications,
  onUpdateReport,
  onPublishOfficialUpdate,
  onReturnToProfile,
  onNotify,
}) => {
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [outcomeDrafts, setOutcomeDrafts] = useState<Record<string, string>>({});
  const [updateTitle, setUpdateTitle] = useState('');
  const [updateBody, setUpdateBody] = useState('');
  const [targetUniId, setTargetUniId] = useState(state.user.universityId);
  const [busySubId, setBusySubId] = useState<string | null>(null);

  // Security gate:
  // - If authenticated via Supabase, require a real backend role in user_roles (never local preview role).
  // - If NOT authenticated, only allow the clearly labelled local UI preview when toggled in Settings.
  const canAccessConsole = isSupabaseAuthenticated
    ? hasRealAdminAccess
    : state.user.role === 'admin';

  if (!canAccessConsole) {
    return (
      <div className="max-w-lg mx-auto my-12 rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-8 text-center space-y-4">
        <Lock className="mx-auto h-10 w-10 text-[#843216] dark:text-[#D96F4A]" />
        <h1 className="font-display text-2xl font-semibold text-[#182319] dark:text-[#FAF8F5]">
          Restricted area
        </h1>
        <p className="text-sm text-[#5B5248] dark:text-[#C7BEB3] leading-relaxed">
          {isSupabaseAuthenticated
            ? 'Your authenticated Supabase account holds a student role only. Changing the local UI preview role does not grant administrative permissions—roles are enforced by PostgreSQL Row Level Security.'
            : 'The administrative console is separated from ordinary student access. Sign in with an authorised admin account or use the clearly labelled local preview in Settings.'}
        </p>
        <div className="flex flex-wrap justify-center gap-2.5">
          {!isSupabaseAuthenticated && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] px-5 text-sm font-semibold text-[#182319] dark:text-[#FAF8F5]"
            >
              Sign in with Supabase
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToProfile}
            className="min-h-[42px] rounded-xl bg-[#843216] px-5 text-sm font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
          >
            Back to Profile & Settings
          </button>
        </div>
      </div>
    );
  }

  const isRealBackendMode = isSupabaseAuthenticated && hasRealAdminAccess;
  const adminRoleLabels = realAdminRoles
    .filter((r) => r.role !== 'student')
    .map((r) => r.role.replace(/_/g, ' '));

  const resolveUniversityName = (id: string) =>
    dbUniversities.find((u) => u.id === id)?.name ?? id.slice(0, 8);
  const resolveCampusName = (uniId: string, campusId: string) =>
    dbUniversities
      .find((u) => u.id === uniId)
      ?.campuses.find((c) => c.id === campusId)?.name ?? campusId.slice(0, 8);

  const handleDbReview = async (
    submissionId: string,
    decision: Exclude<DbVerificationStatus, 'pending'>
  ) => {
    setBusySubId(submissionId);
    try {
      const res = await onReviewDbVerification(submissionId, decision, reasonDrafts[submissionId]);
      if (res.ok) {
        onNotify(`Verification marked ${decision.replace('_', ' ')} and logged.`, 'success');
      } else {
        onNotify(res.message ?? 'Action denied by database policy.', 'error');
      }
    } finally {
      setBusySubId(null);
    }
  };

  const pendingVerifications = isRealBackendMode
    ? dbVerifications.filter((v) => v.status === 'pending' || v.status === 'needs_info')
    : state.verifications.filter((v) => v.status === 'pending');
  const openReports = state.reports.filter((r) => r.status === 'open' || r.status === 'investigating');

  const handlePublishOfficial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!updateTitle.trim() || !updateBody.trim()) {
      onNotify('Enter both a headline and details for the Campus Update.', 'error');
      return;
    }
    const uni = state.universities.find((u) => u.id === targetUniId) ?? state.universities[0];
    const campus = uni.campuses[0];
    const now = new Date().toISOString();
    const post: CommunityPost = {
      id: makeId('post'),
      universityId: uni.id,
      campusId: campus.id,
      category: 'campus_update',
      authorId: state.user.id,
      authorName: 'Tinkerly Campus Desk',
      authorRole: 'admin',
      isOfficial: true,
      title: updateTitle.trim(),
      content: updateBody.trim(),
      createdAt: now,
      reactions: 0,
      reactedByMe: false,
      comments: [],
      artVariant: 'forest',
    };
    const log: AuditLogEntry = {
      id: makeId('log'),
      actorName: state.user.displayName,
      actorRole: 'admin',
      action: 'Published Campus Update (local)',
      target: updateTitle.trim(),
      outcome: `Visible to ${uni.shortName} · ${campus.name}`,
      at: now,
    };
    onPublishOfficialUpdate(post, log);
    setUpdateTitle('');
    setUpdateBody('');
    onNotify('Official Campus Update published locally (Community backend migration is P0-B+).', 'success');
  };

  return (
    <div className="space-y-8 animate-tk-fade-up">
      <div className="border-b border-[#E8D7C1] dark:border-[#2A3B2C] pb-5 space-y-2">
        <p className="text-xs font-semibold text-[#843216] dark:text-[#D96F4A]">
          {isRealBackendMode
            ? `Authenticated Supabase Admin · ${adminRoleLabels.join(', ')}`
            : 'Local UI preview only — no real backend privileges'}
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#182319] dark:text-[#FAF8F5]">
          Admin Console
        </h1>
        <p className="text-sm text-[#5B5248] dark:text-[#C7BEB3]">
          {isRealBackendMode
            ? 'Verification reviews and audit logs are strictly enforced by PostgreSQL Row Level Security within your authorised scope.'
            : 'You are viewing the offline prototype preview. Changes here affect local browser storage only and grant zero server permissions.'}
        </p>
      </div>

      {/* Live Supabase Scoped Verification & Audit Logs when Authenticated Admin */}
      {isRealBackendMode && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-[#843216]/30 dark:border-[#D96F4A]/35 bg-[#FFFFFF] dark:bg-[#182319] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#843216] dark:text-[#D96F4A]" />
              <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Database verification queue (RLS-scoped)
              </h2>
            </div>

            {dbVerifications.length === 0 ? (
              <p className="text-sm text-[#5B5248] dark:text-[#C7BEB3]">
                No verification submissions within your authorised scope yet.
              </p>
            ) : (
              <div className="space-y-3">
                {dbVerifications.map((sub) => {
                  const isOwnSubmission = authUserId !== null && sub.user_id === authUserId;
                  const canReview =
                    !isOwnSubmission && (sub.status === 'pending' || sub.status === 'needs_info');

                  return (
                    <div
                      key={sub.id}
                      className="rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#182319] dark:text-[#FAF8F5]">
                          {resolveUniversityName(sub.university_id)} · {resolveCampusName(sub.university_id, sub.campus_id)}
                        </span>
                        <span className="capitalize font-medium text-[#843216] dark:text-[#D96F4A]">
                          {sub.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-[#4C443B] dark:text-[#CEC6BC]">
                        Student ID ref: <span className="font-mono">{sub.student_id}</span>
                      </p>
                      <p className="text-[11px] text-[#5B5248] dark:text-[#BDB5AA]">
                        Submitted {formatRelativeTime(sub.submitted_at)}
                        {isOwnSubmission ? ' · Your own submission (self-approval blocked)' : ''}
                      </p>

                      {canReview && (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={reasonDrafts[sub.id] ?? ''}
                            onChange={(e) =>
                              setReasonDrafts((d) => ({ ...d, [sub.id]: e.target.value }))
                            }
                            placeholder="Review note (recorded in audit log)"
                            className="w-full min-h-[38px] rounded-lg border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] px-3 text-xs text-[#182319] dark:text-[#FAF8F5]"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busySubId === sub.id}
                              onClick={() => void handleDbReview(sub.id, 'approved')}
                              className="min-h-[34px] rounded-lg bg-[#182319] px-3 text-xs font-semibold text-[#FAF8F5] disabled:opacity-50 dark:bg-[#F6EADB] dark:text-[#182319]"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busySubId === sub.id}
                              onClick={() => void handleDbReview(sub.id, 'needs_info')}
                              className="min-h-[34px] rounded-lg border border-[#E8D7C1] dark:border-[#2A3B2C] px-3 text-xs font-medium text-[#182319] dark:text-[#FAF8F5] disabled:opacity-50"
                            >
                              Request info
                            </button>
                            <button
                              type="button"
                              disabled={busySubId === sub.id}
                              onClick={() => void handleDbReview(sub.id, 'rejected')}
                              className="min-h-[34px] rounded-lg bg-[#F4E4DD] dark:bg-[#3A2218] px-3 text-xs font-semibold text-[#843216] dark:text-[#F4C4B2] disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#843216]/30 dark:border-[#D96F4A]/35 bg-[#FFFFFF] dark:bg-[#182319] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-[#843216] dark:text-[#D96F4A]" />
              <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
                Immutable database audit log
              </h2>
            </div>

            {dbAuditLogs.length === 0 ? (
              <p className="text-sm text-[#5B5248] dark:text-[#C7BEB3]">
                No database audit entries visible in your authorised scope yet.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {dbAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#182319] dark:text-[#FAF8F5]">
                        {log.action}
                      </span>
                      <span className="text-[11px] text-[#5B5248] dark:text-[#BDB5AA] shrink-0">
                        {formatRelativeTime(log.created_at)}
                      </span>
                    </div>
                    <div className="text-[#4C443B] dark:text-[#CEC6BC]">
                      {log.target_type}
                      {log.target_id ? ` · ${log.target_id.slice(0, 8)}…` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Overview Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          ['Pending verifications', pendingVerifications.length],
          ['Open reports', openReports.length],
          ['Marketplace listings', state.products.length],
          ['Audit entries', state.auditLogs.length],
        ].map(([label, val]) => (
          <div
            key={String(label)}
            className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-4"
          >
            <div className="text-xs text-[#5B5248] dark:text-[#BDB5AA]">{label}</div>
            <div className="mt-1 font-mono text-2xl font-medium text-[#182319] dark:text-[#FAF8F5] tabular-nums">
              {val}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Verification Queue */}
        <section className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#843216] dark:text-[#D96F4A]" />
            <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
              Verification queue
            </h2>
          </div>

          {state.verifications.length === 0 ? (
            <p className="text-sm text-[#5B5248] dark:text-[#C7BEB3]">No submissions recorded.</p>
          ) : (
            <div className="space-y-3">
              {state.verifications.map((ver: VerificationSubmission) => (
                <div
                  key={ver.id}
                  className="rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                    <span className="font-semibold text-[#182319] dark:text-[#FAF8F5]">
                      {ver.userDisplayName} · {ver.type}
                    </span>
                    <span className="capitalize">{ver.status.replace('_', ' ')}</span>
                  </div>
                  <p className="text-xs text-[#4C443B] dark:text-[#CEC6BC]">{ver.referenceLabel}</p>
                  {ver.rejectionReason && (
                    <p className="text-xs text-[#843216] dark:text-[#D96F4A]">
                      Note: {ver.rejectionReason}
                    </p>
                  )}
                  {ver.status === 'pending' && (
                    <div className="space-y-2 pt-1">
                      <input
                        type="text"
                        value={reasonDrafts[ver.id] ?? ''}
                        onChange={(e) =>
                          setReasonDrafts((d) => ({ ...d, [ver.id]: e.target.value }))
                        }
                        placeholder="Decision note or rejection reason"
                        className="w-full min-h-[38px] rounded-lg border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] px-3 text-xs text-[#182319] dark:text-[#FAF8F5]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onUpdateVerifications(ver.id, 'verified', reasonDrafts[ver.id])}
                          className="min-h-[34px] rounded-lg bg-[#182319] px-3 text-xs font-semibold text-[#FAF8F5] dark:bg-[#F6EADB] dark:text-[#182319]"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateVerifications(ver.id, 'needs_info', reasonDrafts[ver.id] || 'Additional document requested.')}
                          className="min-h-[34px] rounded-lg border border-[#E8D7C1] dark:border-[#2A3B2C] px-3 text-xs font-medium text-[#182319] dark:text-[#FAF8F5]"
                        >
                          Request info
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateVerifications(ver.id, 'rejected', reasonDrafts[ver.id] || 'Could not verify details.')}
                          className="min-h-[34px] rounded-lg bg-[#F4E4DD] dark:bg-[#3A2218] px-3 text-xs font-semibold text-[#843216] dark:text-[#F4C4B2]"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Reports Queue */}
        <section className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-[#843216] dark:text-[#D96F4A]" />
            <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
              Reports & disputes
            </h2>
          </div>

          <div className="space-y-3">
            {state.reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B5248] dark:text-[#BDB5AA]">
                  <span className="font-semibold text-[#182319] dark:text-[#FAF8F5]">
                    {rep.targetType}: {rep.targetLabel}
                  </span>
                  <span className="capitalize">{rep.status}</span>
                </div>
                <p className="text-xs font-medium text-[#843216] dark:text-[#D96F4A]">{rep.reason}</p>
                <p className="text-xs text-[#4C443B] dark:text-[#CEC6BC]">{rep.details}</p>
                {rep.outcome && (
                  <p className="text-xs text-[#182319] dark:text-[#FAF8F5]">
                    Outcome: {rep.outcome}
                  </p>
                )}
                {(rep.status === 'open' || rep.status === 'investigating') && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={outcomeDrafts[rep.id] ?? ''}
                      onChange={(e) =>
                        setOutcomeDrafts((d) => ({ ...d, [rep.id]: e.target.value }))
                      }
                      placeholder="Record fair investigation outcome..."
                      className="w-full min-h-[38px] rounded-lg border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] px-3 text-xs text-[#182319] dark:text-[#FAF8F5]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateReport(rep.id, 'investigating', outcomeDrafts[rep.id] || 'Under review')}
                        className="min-h-[34px] rounded-lg border border-[#E8D7C1] dark:border-[#2A3B2C] px-3 text-xs font-medium text-[#182319] dark:text-[#FAF8F5]"
                      >
                        Investigating
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateReport(rep.id, 'resolved', outcomeDrafts[rep.id] || 'Resolved after review')}
                        className="min-h-[34px] rounded-lg bg-[#182319] px-3 text-xs font-semibold text-[#FAF8F5] dark:bg-[#F6EADB] dark:text-[#182319]"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateReport(rep.id, 'dismissed', outcomeDrafts[rep.id] || 'No policy breach found')}
                        className="min-h-[34px] rounded-lg px-3 text-xs font-medium text-[#5B5248] dark:text-[#C7BEB3]"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Publish Official Campus Update */}
      <section className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-5 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
          Publish official Campus Update
        </h2>
        <form onSubmit={handlePublishOfficial} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={updateTitle}
              onChange={(e) => setUpdateTitle(e.target.value)}
              placeholder="Update headline"
              className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
            />
            <select
              value={targetUniId}
              onChange={(e) => setTargetUniId(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3 text-sm text-[#182319] dark:text-[#FAF8F5]"
            >
              {state.universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.shortName}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={3}
            value={updateBody}
            onChange={(e) => setUpdateBody(e.target.value)}
            placeholder="Official message for students..."
            className="w-full rounded-xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FAF8F5] dark:bg-[#131B14] px-3.5 py-2.5 text-sm text-[#182319] dark:text-[#FAF8F5]"
          />
          <button
            type="submit"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#843216] px-5 text-sm font-semibold text-[#FAF8F5] dark:bg-[#D96F4A] dark:text-[#182319]"
          >
            <Send className="h-4 w-4" />
            Publish update
          </button>
        </form>
      </section>

      {/* Audit Log */}
      <section className="rounded-2xl border border-[#E8D7C1] dark:border-[#2A3B2C] bg-[#FFFFFF] dark:bg-[#182319] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5 text-[#843216] dark:text-[#D96F4A]" />
          <h2 className="font-display text-lg font-semibold text-[#182319] dark:text-[#FAF8F5]">
            Administrative audit log
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E8D7C1] dark:border-[#2A3B2C] text-[#5B5248] dark:text-[#BDB5AA]">
              <tr>
                <th className="py-2 pr-4 font-semibold">Action</th>
                <th className="py-2 pr-4 font-semibold">Actor</th>
                <th className="py-2 pr-4 font-semibold">Target</th>
                <th className="py-2 pr-4 font-semibold">Outcome</th>
                <th className="py-2 font-semibold">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8D7C1]/60 dark:divide-[#2A3B2C] text-[#352F29] dark:text-[#E2DBD2]">
              {state.auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 pr-4 font-medium">{log.action}</td>
                  <td className="py-2.5 pr-4">{log.actorName}</td>
                  <td className="py-2.5 pr-4">{log.target}</td>
                  <td className="py-2.5 pr-4">{log.outcome}</td>
                  <td className="py-2.5 whitespace-nowrap tabular-nums text-[#5B5248] dark:text-[#BDB5AA]">
                    {formatRelativeTime(log.at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
