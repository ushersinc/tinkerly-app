import { supabase, supabaseConfigStatus } from '../lib/supabase';
import type {
  CampusResult,
  CampusSnapshot,
  DbArtVariant,
  DbClub,
  DbClubComment,
  DbClubPost,
  DbCommunityComment,
  DbCommunityPost,
  DbErrandRequest,
  DbErrandRequestHistory,
  DbMarketplaceEnquiry,
  DbMarketplaceProduct,
  DbNotification,
  DbProductCondition,
  DbReport,
  DbReportStatus,
  DbReportTargetType,
  DbServiceListing,
  DbStory,
  DbTinkerPointsLedgerEntry,
  DbTinkerTask,
} from '../types/campus';
import type { PostCategory, RequestStatus } from '../types/tinkerly';

const MISSING_TABLE_CODES = new Set(['PGRST205', '42P01']);

function isMissingSchemaError(err: unknown): boolean {
  const raw = err as { code?: string; message?: string; status?: number } | null;
  if (!raw) return false;
  if (raw.code && MISSING_TABLE_CODES.has(raw.code)) return true;
  const msg = (raw.message ?? '').toLowerCase();
  return msg.includes('could not find the table') || msg.includes('does not exist');
}

function mapError(err: unknown, fallback: string): CampusResult<never> {
  if (isMissingSchemaError(err)) {
    return {
      ok: false,
      error: {
        code: 'schema_missing',
        message: 'P0-B campus tables are not deployed on Supabase yet. Using local data.',
      },
    };
  }
  const raw = err as { code?: string; message?: string } | null;
  const code = raw?.code ?? '';
  const msg = (raw?.message ?? '').toLowerCase();
  if (code === '42501' || msg.includes('not authorised') || msg.includes('permission')) {
    return {
      ok: false,
      error: {
        code: 'unauthorized',
        message: raw?.message || 'You are not authorised to perform this action.',
      },
    };
  }
  if (code === '23505' || msg.includes('duplicate') || msg.includes('unique')) {
    return {
      ok: false,
      error: {
        code: 'conflict',
        message: 'This action has already been recorded.',
      },
    };
  }
  if (code === '22023' || code === '23514' || code === '22P02') {
    return {
      ok: false,
      error: {
        code: 'invalid_input',
        message: raw?.message || 'Please check your input and try again.',
      },
    };
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return {
      ok: false,
      error: {
        code: 'network',
        message: 'Network error. Check your connection and try again.',
      },
    };
  }
  return { ok: false, error: { code: 'unknown', message: fallback } };
}

function getClient() {
  if (!supabase || !supabaseConfigStatus.configured) return null;
  return supabase;
}

const NOT_CONFIGURED: CampusResult<never> = {
  ok: false,
  error: {
    code: 'not_configured',
    message: 'Supabase is not configured in this environment.',
  },
};

export async function probeP0bAvailable(): Promise<boolean> {
  const client = getClient();
  if (!client) return false;
  try {
    const { error } = await client.from('tinker_tasks').select('id').limit(1);
    if (error) return false;
    return true;
  } catch {
    return false;
  }
}

export async function fetchCampusSnapshot(userId: string | null): Promise<CampusResult<CampusSnapshot>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;

  try {
    const [
      postsRes,
      commentsRes,
      clubsRes,
      clubPostsRes,
      clubCommentsRes,
      productsRes,
      servicesRes,
      errandsRes,
      storiesRes,
      tasksRes,
    ] = await Promise.all([
      client.from('community_posts').select('*').order('created_at', { ascending: false }).limit(150),
      client.from('community_comments').select('*').order('created_at', { ascending: true }).limit(400),
      client.from('clubs').select('*').order('name', { ascending: true }),
      client.from('club_posts').select('*').order('is_pinned', { ascending: false }).order('created_at', { ascending: false }).limit(200),
      client.from('club_comments').select('*').order('created_at', { ascending: true }).limit(400),
      client.from('marketplace_products').select('*').order('created_at', { ascending: false }).limit(150),
      client.from('service_listings').select('*').order('created_at', { ascending: false }).limit(150),
      client.from('errand_requests').select('*').order('created_at', { ascending: false }).limit(150),
      client.from('stories').select('*').order('published_at', { ascending: false }).limit(100),
      client.from('tinker_tasks').select('*').order('created_at', { ascending: true }),
    ]);

    const firstError =
      postsRes.error ||
      commentsRes.error ||
      clubsRes.error ||
      clubPostsRes.error ||
      clubCommentsRes.error ||
      productsRes.error ||
      servicesRes.error ||
      errandsRes.error ||
      storiesRes.error ||
      tasksRes.error;

    if (firstError) return mapError(firstError, 'Could not load campus data.');

    let myPostReactionIds: string[] = [];
    let myClubIds: string[] = [];
    let myClubPostReactionIds: string[] = [];
    let enquiries: DbMarketplaceEnquiry[] = [];
    let errandHistory: DbErrandRequestHistory[] = [];
    let myBookmarkedStoryIds: string[] = [];
    let reports: DbReport[] = [];
    let notifications: DbNotification[] = [];
    let myCompletedTaskIds: string[] = [];
    let myTinkerPoints = 0;
    let myPointsLedger: DbTinkerPointsLedgerEntry[] = [];

    if (userId) {
      const [
        postRxRes,
        clubMemRes,
        clubPostRxRes,
        enqRes,
        histRes,
        bmRes,
        repRes,
        notifRes,
        compRes,
        ledgerRes,
        ptsRes,
      ] = await Promise.all([
        client.from('post_reactions').select('post_id').eq('user_id', userId),
        client.from('club_memberships').select('club_id').eq('user_id', userId),
        client.from('club_post_reactions').select('club_post_id').eq('user_id', userId),
        client.from('marketplace_enquiries').select('*').order('created_at', { ascending: false }).limit(50),
        client.from('errand_request_history').select('*').order('created_at', { ascending: true }).limit(400),
        client.from('story_bookmarks').select('story_id').eq('user_id', userId),
        client.from('reports').select('*').order('created_at', { ascending: false }).limit(100),
        client.from('notifications').select('*').order('created_at', { ascending: false }).limit(50),
        client.from('tinker_task_completions').select('task_id').eq('user_id', userId),
        client.from('tinker_points_ledger').select('*').order('created_at', { ascending: false }).limit(100),
        client.rpc('get_my_tinker_points'),
      ]);

      myPostReactionIds = (postRxRes.data ?? []).map((r: { post_id: string }) => r.post_id);
      myClubIds = (clubMemRes.data ?? []).map((r: { club_id: string }) => r.club_id);
      myClubPostReactionIds = (clubPostRxRes.data ?? []).map((r: { club_post_id: string }) => r.club_post_id);
      enquiries = (enqRes.data ?? []) as DbMarketplaceEnquiry[];
      errandHistory = (histRes.data ?? []) as DbErrandRequestHistory[];
      myBookmarkedStoryIds = (bmRes.data ?? []).map((r: { story_id: string }) => r.story_id);
      reports = (repRes.data ?? []) as DbReport[];
      notifications = (notifRes.data ?? []) as DbNotification[];
      myCompletedTaskIds = (compRes.data ?? []).map((r: { task_id: string }) => r.task_id);
      myPointsLedger = (ledgerRes.data ?? []) as DbTinkerPointsLedgerEntry[];
      myTinkerPoints = typeof ptsRes.data === 'number' ? ptsRes.data : 0;
    }

    return {
      ok: true,
      data: {
        posts: (postsRes.data ?? []) as DbCommunityPost[],
        comments: (commentsRes.data ?? []) as DbCommunityComment[],
        myPostReactionIds,
        clubs: (clubsRes.data ?? []) as DbClub[],
        myClubIds,
        clubPosts: (clubPostsRes.data ?? []) as DbClubPost[],
        clubComments: (clubCommentsRes.data ?? []) as DbClubComment[],
        myClubPostReactionIds,
        products: (productsRes.data ?? []).map((p) => ({
          ...(p as DbMarketplaceProduct),
          price_ghs: Number((p as { price_ghs: number | string }).price_ghs),
        })),
        enquiries,
        services: (servicesRes.data ?? []) as DbServiceListing[],
        errands: (errandsRes.data ?? []).map((r) => ({
          ...(r as DbErrandRequest),
          offered_budget_ghs: Number((r as { offered_budget_ghs: number | string }).offered_budget_ghs),
        })),
        errandHistory,
        stories: (storiesRes.data ?? []) as DbStory[],
        myBookmarkedStoryIds,
        reports,
        notifications,
        tinkerTasks: (tasksRes.data ?? []) as DbTinkerTask[],
        myCompletedTaskIds,
        myTinkerPoints,
        myPointsLedger,
      },
    };
  } catch (err) {
    return mapError(err, 'Could not load campus data.');
  }
}

export async function createCommunityPost(input: {
  universityId: string;
  campusId: string;
  authorId: string;
  authorName: string;
  category: Exclude<PostCategory, 'campus_update'>;
  title?: string;
  content: string;
  eventDate?: string;
  eventTime?: string;
  eventVenue?: string;
  eventOrganiser?: string;
  artVariant?: DbArtVariant;
}): Promise<CampusResult<DbCommunityPost>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client
      .from('community_posts')
      .insert({
        university_id: input.universityId,
        campus_id: input.campusId,
        author_id: input.authorId,
        author_name: input.authorName.trim().slice(0, 120) || 'Student',
        category: input.category,
        title: input.title?.trim() || null,
        content: input.content.trim(),
        event_date: input.category === 'event' ? input.eventDate?.trim() || null : null,
        event_time: input.category === 'event' ? input.eventTime?.trim() || null : null,
        event_venue: input.category === 'event' ? input.eventVenue?.trim() || null : null,
        event_organiser: input.category === 'event' ? input.eventOrganiser?.trim() || null : null,
        art_variant: input.artVariant ?? (input.category === 'event' ? 'terracotta' : 'sand'),
      })
      .select('*')
      .single();
    if (error) return mapError(error, 'Could not publish post.');
    return { ok: true, data: data as DbCommunityPost };
  } catch (err) {
    return mapError(err, 'Could not publish post.');
  }
}

export async function deleteCommunityPost(postId: string): Promise<CampusResult<null>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { error } = await client.from('community_posts').delete().eq('id', postId);
    if (error) return mapError(error, 'Could not delete post.');
    return { ok: true, data: null };
  } catch (err) {
    return mapError(err, 'Could not delete post.');
  }
}

export async function addCommunityComment(input: {
  postId: string;
  authorId: string;
  authorName: string;
  content: string;
}): Promise<CampusResult<DbCommunityComment>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client
      .from('community_comments')
      .insert({
        post_id: input.postId,
        author_id: input.authorId,
        author_name: input.authorName.trim().slice(0, 120) || 'Student',
        content: input.content.trim(),
      })
      .select('*')
      .single();
    if (error) return mapError(error, 'Could not add comment.');
    return { ok: true, data: data as DbCommunityComment };
  } catch (err) {
    return mapError(err, 'Could not add comment.');
  }
}

export async function togglePostReactionRpc(
  postId: string
): Promise<CampusResult<{ reacted: boolean; reactionCount: number }>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client.rpc('toggle_post_reaction', { p_post_id: postId });
    if (error) return mapError(error, 'Could not update reaction.');
    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      data: {
        reacted: Boolean(row?.reacted),
        reactionCount: Number(row?.reaction_count ?? 0),
      },
    };
  } catch (err) {
    return mapError(err, 'Could not update reaction.');
  }
}

export async function toggleClubMembershipRpc(
  clubId: string
): Promise<CampusResult<{ joined: boolean; memberCount: number }>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client.rpc('toggle_club_membership', { p_club_id: clubId });
    if (error) return mapError(error, 'Could not update club membership.');
    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      data: {
        joined: Boolean(row?.joined),
        memberCount: Number(row?.member_count ?? 0),
      },
    };
  } catch (err) {
    return mapError(err, 'Could not update club membership.');
  }
}

export async function createClubPost(input: {
  clubId: string;
  authorId: string;
  authorName: string;
  content: string;
}): Promise<CampusResult<DbClubPost>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client
      .from('club_posts')
      .insert({
        club_id: input.clubId,
        author_id: input.authorId,
        author_name: input.authorName.trim().slice(0, 120) || 'Member',
        content: input.content.trim(),
      })
      .select('*')
      .single();
    if (error) return mapError(error, 'Could not post to club discussion.');
    return { ok: true, data: data as DbClubPost };
  } catch (err) {
    return mapError(err, 'Could not post to club discussion.');
  }
}

export async function toggleClubPostReactionRpc(
  clubPostId: string
): Promise<CampusResult<{ reacted: boolean; reactionCount: number }>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client.rpc('toggle_club_post_reaction', {
      p_club_post_id: clubPostId,
    });
    if (error) return mapError(error, 'Could not update club reaction.');
    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      data: {
        reacted: Boolean(row?.reacted),
        reactionCount: Number(row?.reaction_count ?? 0),
      },
    };
  } catch (err) {
    return mapError(err, 'Could not update club reaction.');
  }
}

export async function createMarketplaceProduct(input: {
  universityId: string;
  campusId: string;
  sellerId: string;
  sellerName: string;
  sellerBusiness: string;
  sellerWhatsApp: string;
  title: string;
  description: string;
  priceGhs: number;
  category: string;
  condition: DbProductCondition;
  pickupLocation: string;
  stockNote?: string;
  artVariant?: DbArtVariant;
}): Promise<CampusResult<DbMarketplaceProduct>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client
      .from('marketplace_products')
      .insert({
        university_id: input.universityId,
        campus_id: input.campusId,
        seller_id: input.sellerId,
        seller_name: input.sellerName.trim().slice(0, 120) || 'Student Seller',
        seller_business: input.sellerBusiness.trim().slice(0, 140) || 'Campus Seller',
        seller_whatsapp: input.sellerWhatsApp.trim().slice(0, 25),
        title: input.title.trim(),
        description: input.description.trim(),
        price_ghs: input.priceGhs,
        category: input.category.trim(),
        condition: input.condition,
        pickup_location: input.pickupLocation.trim(),
        stock_note: input.stockNote?.trim() || 'Available',
        art_variant: input.artVariant ?? 'terracotta',
      })
      .select('*')
      .single();
    if (error) return mapError(error, 'Could not create listing.');
    return {
      ok: true,
      data: {
        ...(data as DbMarketplaceProduct),
        price_ghs: Number((data as { price_ghs: number | string }).price_ghs),
      },
    };
  } catch (err) {
    return mapError(err, 'Could not create listing.');
  }
}

export async function deleteMarketplaceProduct(productId: string): Promise<CampusResult<null>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { error } = await client.from('marketplace_products').delete().eq('id', productId);
    if (error) return mapError(error, 'Could not delete listing.');
    return { ok: true, data: null };
  } catch (err) {
    return mapError(err, 'Could not delete listing.');
  }
}

export async function logMarketplaceEnquiry(input: {
  buyerId: string;
  items: DbMarketplaceEnquiry['items'];
  note: string;
}): Promise<CampusResult<DbMarketplaceEnquiry>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client
      .from('marketplace_enquiries')
      .insert({
        buyer_id: input.buyerId,
        items: input.items,
        note: input.note.trim().slice(0, 1000),
      })
      .select('*')
      .single();
    if (error) return mapError(error, 'Could not log WhatsApp enquiry.');
    return { ok: true, data: data as DbMarketplaceEnquiry };
  } catch (err) {
    return mapError(err, 'Could not log WhatsApp enquiry.');
  }
}

export async function createServiceListing(input: {
  universityId: string;
  campusId: string;
  providerId: string;
  providerName: string;
  providerWhatsApp: string;
  title: string;
  category: string;
  description: string;
  rateLabel: string;
  turnaround: string;
  artVariant?: DbArtVariant;
}): Promise<CampusResult<DbServiceListing>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client
      .from('service_listings')
      .insert({
        university_id: input.universityId,
        campus_id: input.campusId,
        provider_id: input.providerId,
        provider_name: input.providerName.trim().slice(0, 120) || 'Student',
        provider_whatsapp: input.providerWhatsApp.trim().slice(0, 25),
        title: input.title.trim(),
        category: input.category.trim(),
        description: input.description.trim(),
        rate_label: input.rateLabel.trim(),
        turnaround: input.turnaround.trim(),
        art_variant: input.artVariant ?? 'forest',
      })
      .select('*')
      .single();
    if (error) return mapError(error, 'Could not publish service listing.');
    return { ok: true, data: data as DbServiceListing };
  } catch (err) {
    return mapError(err, 'Could not publish service listing.');
  }
}

export async function createErrandRequest(input: {
  universityId: string;
  campusId: string;
  posterId: string;
  posterName: string;
  title: string;
  description: string;
  category: string;
  offeredBudgetGhs: number;
  location: string;
  dueLabel: string;
}): Promise<CampusResult<DbErrandRequest>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client
      .from('errand_requests')
      .insert({
        university_id: input.universityId,
        campus_id: input.campusId,
        poster_id: input.posterId,
        poster_name: input.posterName.trim().slice(0, 120) || 'Student',
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category.trim(),
        offered_budget_ghs: Math.max(0, input.offeredBudgetGhs),
        location: input.location.trim(),
        due_label: input.dueLabel.trim() || 'Flexible',
      })
      .select('*')
      .single();
    if (error) return mapError(error, 'Could not post campus request.');
    return {
      ok: true,
      data: {
        ...(data as DbErrandRequest),
        offered_budget_ghs: Number((data as { offered_budget_ghs: number | string }).offered_budget_ghs),
      },
    };
  } catch (err) {
    return mapError(err, 'Could not post campus request.');
  }
}

export async function transitionErrandRequestRpc(
  requestId: string,
  nextStatus: Exclude<RequestStatus, 'draft' | 'review'>,
  note: string
): Promise<CampusResult<DbErrandRequest>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client.rpc('transition_errand_request', {
      p_request_id: requestId,
      p_next_status: nextStatus,
      p_note: note.trim().slice(0, 500) || null,
    });
    if (error) return mapError(error, 'Could not update request status.');
    return {
      ok: true,
      data: {
        ...(data as DbErrandRequest),
        offered_budget_ghs: Number((data as { offered_budget_ghs: number | string }).offered_budget_ghs),
      },
    };
  } catch (err) {
    return mapError(err, 'Could not update request status.');
  }
}

export async function toggleStoryBookmark(
  storyId: string,
  userId: string,
  currentlySaved: boolean
): Promise<CampusResult<boolean>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    if (currentlySaved) {
      const { error } = await client
        .from('story_bookmarks')
        .delete()
        .eq('story_id', storyId)
        .eq('user_id', userId);
      if (error) return mapError(error, 'Could not remove bookmark.');
      return { ok: true, data: false };
    }
    const { error } = await client
      .from('story_bookmarks')
      .insert({ story_id: storyId, user_id: userId });
    if (error) return mapError(error, 'Could not save bookmark.');
    return { ok: true, data: true };
  } catch (err) {
    return mapError(err, 'Could not update bookmark.');
  }
}

export async function submitReport(input: {
  universityId?: string | null;
  campusId?: string | null;
  reporterId: string;
  reporterName: string;
  targetType: DbReportTargetType;
  targetId: string;
  targetLabel: string;
  reason: string;
  details: string;
}): Promise<CampusResult<DbReport>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client
      .from('reports')
      .insert({
        university_id: input.universityId ?? null,
        campus_id: input.campusId ?? null,
        reporter_id: input.reporterId,
        reporter_name: input.reporterName.trim().slice(0, 120) || 'Student',
        target_type: input.targetType,
        target_id: input.targetId.slice(0, 120),
        target_label: input.targetLabel.trim().slice(0, 200),
        reason: input.reason.trim().slice(0, 160),
        details: input.details.trim().slice(0, 2000),
      })
      .select('*')
      .single();
    if (error) return mapError(error, 'Could not submit report.');
    return { ok: true, data: data as DbReport };
  } catch (err) {
    return mapError(err, 'Could not submit report.');
  }
}

export async function resolveReportRpc(
  reportId: string,
  newStatus: Exclude<DbReportStatus, 'open'>,
  outcome: string
): Promise<CampusResult<DbReport>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client.rpc('resolve_report', {
      p_report_id: reportId,
      p_new_status: newStatus,
      p_outcome: outcome.trim().slice(0, 500),
    });
    if (error) return mapError(error, 'Could not update report.');
    return { ok: true, data: data as DbReport };
  } catch (err) {
    return mapError(err, 'Could not update report.');
  }
}

export async function markNotificationRead(notificationId: string): Promise<CampusResult<null>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { error } = await client
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId);
    if (error) return mapError(error, 'Could not mark notification read.');
    return { ok: true, data: null };
  } catch (err) {
    return mapError(err, 'Could not mark notification read.');
  }
}

export async function markAllNotificationsRead(userId: string): Promise<CampusResult<null>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { error } = await client
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);
    if (error) return mapError(error, 'Could not mark notifications read.');
    return { ok: true, data: null };
  } catch (err) {
    return mapError(err, 'Could not mark notifications read.');
  }
}

export async function completeTinkerTaskRpc(taskId: string): Promise<CampusResult<number>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client.rpc('complete_tinker_task', { p_task_id: taskId });
    if (error) return mapError(error, 'Could not complete task.');
    return { ok: true, data: typeof data === 'number' ? data : 0 };
  } catch (err) {
    return mapError(err, 'Could not complete task.');
  }
}

export async function publishOfficialUpdateRpc(input: {
  universityId: string;
  campusId: string;
  title: string;
  content: string;
  artVariant?: DbArtVariant;
}): Promise<CampusResult<DbCommunityPost>> {
  const client = getClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const { data, error } = await client.rpc('publish_official_update', {
      p_university_id: input.universityId,
      p_campus_id: input.campusId,
      p_title: input.title.trim(),
      p_content: input.content.trim(),
      p_art_variant: input.artVariant ?? 'forest',
    });
    if (error) return mapError(error, 'Could not publish official update.');
    return { ok: true, data: data as DbCommunityPost };
  } catch (err) {
    return mapError(err, 'Could not publish official update.');
  }
}
