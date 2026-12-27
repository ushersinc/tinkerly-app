import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  addCommunityComment,
  completeTinkerTaskRpc,
  createClubPost,
  createCommunityPost,
  createErrandRequest,
  createMarketplaceProduct,
  createServiceListing,
  deleteCommunityPost,
  deleteMarketplaceProduct,
  fetchCampusSnapshot,
  logMarketplaceEnquiry,
  markAllNotificationsRead,
  markNotificationRead,
  publishOfficialUpdateRpc,
  resolveReportRpc,
  submitReport,
  toggleClubMembershipRpc,
  toggleClubPostReactionRpc,
  togglePostReactionRpc,
  toggleStoryBookmark,
  transitionErrandRequestRpc,
} from '../services/campusService';
import type { CampusSnapshot } from '../types/campus';
import type {
  Club,
  ClubPost,
  CommentItem,
  CommunityPost,
  ErrandRequest,
  MarketplaceProduct,
  NotificationItem,
  ReportRecord,
  ServiceListing,
  StoryItem,
  TinkerTask,
  WhatsAppEnquiry,
} from '../types/tinkerly';
import type { DbUniversityWithCampuses } from '../types/auth';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: string | null | undefined): boolean {
  return !!value && UUID_RE.test(value);
}

export function mapSnapshotToAppCollections(
  snapshot: CampusSnapshot,
  dbUniversities: DbUniversityWithCampuses[]
): {
  posts: CommunityPost[];
  clubs: Club[];
  products: MarketplaceProduct[];
  enquiries: WhatsAppEnquiry[];
  services: ServiceListing[];
  requests: ErrandRequest[];
  stories: StoryItem[];
  reports: ReportRecord[];
  notifications: NotificationItem[];
  tasks: TinkerTask[];
  tinkerPoints: number;
} {
  const uniSlugById = new Map<string, string>();
  const campusNameById = new Map<string, string>();
  for (const u of dbUniversities) {
    uniSlugById.set(u.id, u.slug);
    for (const c of u.campuses) {
      campusNameById.set(c.id, c.name);
    }
  }

  const uniKey = (uuid: string | null) => (uuid ? uniSlugById.get(uuid) ?? uuid : '');

  const postReactionSet = new Set(snapshot.myPostReactionIds);
  const commentsByPost = new Map<string, CommentItem[]>();
  for (const c of snapshot.comments) {
    const arr = commentsByPost.get(c.post_id) ?? [];
    arr.push({
      id: c.id,
      authorId: c.author_id ?? '',
      authorName: c.author_name,
      authorRole: c.author_role,
      content: c.content,
      createdAt: c.created_at,
    });
    commentsByPost.set(c.post_id, arr);
  }

  const posts: CommunityPost[] = snapshot.posts.map((p) => ({
    id: p.id,
    universityId: uniKey(p.university_id),
    campusId: p.campus_id,
    category: p.category,
    authorId: p.author_id ?? '',
    authorName: p.author_name,
    authorRole: p.author_role,
    isOfficial: p.is_official,
    title: p.title ?? undefined,
    content: p.content,
    eventDate: p.event_date ?? undefined,
    eventTime: p.event_time ?? undefined,
    eventVenue: p.event_venue ?? undefined,
    eventOrganiser: p.event_organiser ?? undefined,
    createdAt: p.created_at,
    reactions: p.reaction_count,
    reactedByMe: postReactionSet.has(p.id),
    comments: commentsByPost.get(p.id) ?? [],
    artVariant: p.art_variant,
  }));

  const clubMembershipSet = new Set(snapshot.myClubIds);
  const clubPostReactionSet = new Set(snapshot.myClubPostReactionIds);
  const clubCommentsByPost = new Map<string, CommentItem[]>();
  for (const c of snapshot.clubComments) {
    const arr = clubCommentsByPost.get(c.club_post_id) ?? [];
    arr.push({
      id: c.id,
      authorId: c.author_id ?? '',
      authorName: c.author_name,
      authorRole: c.author_role,
      content: c.content,
      createdAt: c.created_at,
    });
    clubCommentsByPost.set(c.club_post_id, arr);
  }

  const clubPostsByClub = new Map<string, ClubPost[]>();
  for (const cp of snapshot.clubPosts) {
    const arr = clubPostsByClub.get(cp.club_id) ?? [];
    arr.push({
      id: cp.id,
      authorId: cp.author_id ?? '',
      authorName: cp.author_name,
      isPinned: cp.is_pinned,
      isAnnouncement: cp.is_announcement,
      content: cp.content,
      createdAt: cp.created_at,
      reactions: cp.reaction_count,
      reactedByMe: clubPostReactionSet.has(cp.id),
      comments: clubCommentsByPost.get(cp.id) ?? [],
    });
    clubPostsByClub.set(cp.club_id, arr);
  }

  const clubs: Club[] = snapshot.clubs.map((c) => ({
    id: c.id,
    name: c.name,
    tagline: c.tagline,
    description: c.description,
    category: c.category,
    universityId: uniKey(c.university_id),
    campusId: c.campus_id,
    memberCount: c.member_count,
    isJoined: clubMembershipSet.has(c.id),
    meetingSchedule: c.meeting_schedule,
    accent: c.accent,
    posts: clubPostsByClub.get(c.id) ?? [],
  }));

  const products: MarketplaceProduct[] = snapshot.products.map((p) => ({
    id: p.id,
    title: p.title,
    description: p.description,
    priceGhs: p.price_ghs,
    category: p.category,
    condition: p.condition,
    sellerId: p.seller_id ?? '',
    sellerName: p.seller_name,
    sellerBusiness: p.seller_business,
    sellerVerified: p.seller_verified,
    sellerWhatsApp: p.seller_whatsapp,
    universityId: uniKey(p.university_id),
    campusId: p.campus_id,
    pickupLocation: p.pickup_location,
    stockNote: p.stock_note,
    artVariant: p.art_variant,
    createdAt: p.created_at,
  }));

  const enquiries: WhatsAppEnquiry[] = snapshot.enquiries.map((e) => ({
    id: e.id,
    items: e.items,
    note: e.note,
    createdAt: e.created_at,
    status: e.status,
  }));

  const services: ServiceListing[] = snapshot.services.map((s) => ({
    id: s.id,
    title: s.title,
    category: s.category,
    description: s.description,
    rateLabel: s.rate_label,
    providerId: s.provider_id ?? '',
    providerName: s.provider_name,
    providerVerified: s.provider_verified,
    providerWhatsApp: s.provider_whatsapp,
    universityId: uniKey(s.university_id),
    campusId: s.campus_id,
    turnaround: s.turnaround,
    artVariant: s.art_variant,
  }));

  const historyByReq = new Map<string, ErrandRequest['history']>();
  for (const h of snapshot.errandHistory) {
    const arr = historyByReq.get(h.request_id) ?? [];
    arr.push({
      status: h.status,
      actorName: h.actor_name,
      note: h.note,
      at: h.created_at,
    });
    historyByReq.set(h.request_id, arr);
  }

  const requests: ErrandRequest[] = snapshot.errands.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    category: r.category,
    offeredBudgetGhs: r.offered_budget_ghs,
    location: r.location,
    dueLabel: r.due_label,
    universityId: uniKey(r.university_id),
    campusId: r.campus_id,
    posterId: r.poster_id ?? '',
    posterName: r.poster_name,
    helperId: r.helper_id ?? undefined,
    helperName: r.helper_name ?? undefined,
    status: r.status,
    createdAt: r.created_at,
    history: historyByReq.get(r.id) ?? [],
  }));

  const bookmarkSet = new Set(snapshot.myBookmarkedStoryIds);
  const stories: StoryItem[] = snapshot.stories.map((s) => ({
    id: s.id,
    title: s.title,
    excerpt: s.excerpt,
    body: Array.isArray(s.body) ? s.body : [String(s.body)],
    group: s.story_group,
    authorName: s.author_name,
    authorRole: s.author_role,
    universityName: s.university_name,
    readTime: s.read_time,
    publishedAt: s.published_at,
    accessLevel: s.access_level,
    saved: bookmarkSet.has(s.id),
    artVariant: s.art_variant,
    rightsConfirmed: s.rights_confirmed,
  }));

  const reports: ReportRecord[] = snapshot.reports.map((r) => ({
    id: r.id,
    targetType: r.target_type,
    targetId: r.target_id,
    targetLabel: r.target_label,
    reason: r.reason,
    details: r.details,
    reporterId: r.reporter_id,
    reporterName: r.reporter_name,
    status: r.status,
    outcome: r.outcome ?? undefined,
    createdAt: r.created_at,
  }));

  const notifications: NotificationItem[] = snapshot.notifications.map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    createdAt: n.created_at,
    read: n.is_read,
    targetTab: n.target_tab ?? undefined,
  }));

  const completedSet = new Set(snapshot.myCompletedTaskIds);
  const tasks: TinkerTask[] = snapshot.tinkerTasks.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    points: t.points,
    completed: completedSet.has(t.id),
    category: t.category,
  }));

  return {
    posts,
    clubs,
    products,
    enquiries,
    services,
    requests,
    stories,
    reports,
    notifications,
    tasks,
    tinkerPoints: snapshot.myTinkerPoints,
  };
}

export function useCampusData(userId: string | null) {
  const [isLiveReady, setIsLiveReady] = useState(false);
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);
  const [snapshot, setSnapshot] = useState<CampusSnapshot | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setIsLiveReady(false);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const res = await fetchCampusSnapshot(userId);
    if (res.ok) {
      setSnapshot(res.data);
      setIsLiveReady(true);
      setSchemaMissing(false);
    } else if (res.error.code === 'schema_missing') {
      setIsLiveReady(false);
      setSchemaMissing(true);
      setSnapshot(null);
    } else {
      // Keep prior snapshot if transient network issue
      setIsLiveReady((prev) => prev);
    }
    setIsLoading(false);
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return {
    isLiveReady,
    isLoading,
    schemaMissing,
    snapshot,
    refresh,
    actions: {
      createCommunityPost,
      deleteCommunityPost,
      addCommunityComment,
      togglePostReaction: togglePostReactionRpc,
      toggleClubMembership: toggleClubMembershipRpc,
      createClubPost,
      toggleClubPostReaction: toggleClubPostReactionRpc,
      createMarketplaceProduct,
      deleteMarketplaceProduct,
      logMarketplaceEnquiry,
      createServiceListing,
      createErrandRequest,
      transitionErrandRequest: transitionErrandRequestRpc,
      toggleStoryBookmark,
      submitReport,
      resolveReport: resolveReportRpc,
      markNotificationRead,
      markAllNotificationsRead,
      completeTinkerTask: completeTinkerTaskRpc,
      publishOfficialUpdate: publishOfficialUpdateRpc,
    },
  };
}
