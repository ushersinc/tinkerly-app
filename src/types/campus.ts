import type { PostCategory, RequestStatus, StoryGroup, UserRole } from './tinkerly';

export type DbArtVariant = 'terracotta' | 'sand' | 'forest' | 'clay';
export type DbProductCondition = 'New' | 'Lightly Used' | 'Handmade';
export type DbReportTargetType = 'post' | 'product' | 'request' | 'user' | 'story';
export type DbReportStatus = 'open' | 'investigating' | 'resolved' | 'dismissed';

export interface DbCommunityPost {
  id: string;
  university_id: string;
  campus_id: string;
  author_id: string | null;
  author_name: string;
  author_role: UserRole;
  category: PostCategory;
  is_official: boolean;
  is_hidden: boolean;
  title: string | null;
  content: string;
  event_date: string | null;
  event_time: string | null;
  event_venue: string | null;
  event_organiser: string | null;
  art_variant: DbArtVariant;
  reaction_count: number;
  created_at: string;
  updated_at: string;
}

export interface DbCommunityComment {
  id: string;
  post_id: string;
  author_id: string | null;
  author_name: string;
  author_role: UserRole;
  content: string;
  is_hidden: boolean;
  created_at: string;
}

export interface DbClub {
  id: string;
  university_id: string;
  campus_id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  category: string;
  meeting_schedule: string;
  accent: DbArtVariant;
  member_count: number;
  is_active: boolean;
  created_at: string;
}

export interface DbClubPost {
  id: string;
  club_id: string;
  author_id: string | null;
  author_name: string;
  is_pinned: boolean;
  is_announcement: boolean;
  is_hidden: boolean;
  content: string;
  reaction_count: number;
  created_at: string;
}

export interface DbClubComment {
  id: string;
  club_post_id: string;
  author_id: string | null;
  author_name: string;
  author_role: UserRole;
  content: string;
  is_hidden: boolean;
  created_at: string;
}

export interface DbMarketplaceProduct {
  id: string;
  university_id: string;
  campus_id: string;
  seller_id: string | null;
  seller_name: string;
  seller_business: string;
  seller_whatsapp: string;
  seller_verified: boolean;
  title: string;
  description: string;
  price_ghs: number;
  category: string;
  condition: DbProductCondition;
  pickup_location: string;
  stock_note: string;
  art_variant: DbArtVariant;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbMarketplaceEnquiry {
  id: string;
  buyer_id: string;
  items: {
    productId: string;
    title: string;
    quantity: number;
    unitPriceGhs: number;
    sellerName: string;
  }[];
  note: string;
  status: 'handoff_opened';
  created_at: string;
}

export interface DbServiceListing {
  id: string;
  university_id: string;
  campus_id: string;
  provider_id: string | null;
  provider_name: string;
  provider_whatsapp: string;
  provider_verified: boolean;
  title: string;
  category: string;
  description: string;
  rate_label: string;
  turnaround: string;
  art_variant: DbArtVariant;
  is_active: boolean;
  created_at: string;
}

export interface DbErrandRequest {
  id: string;
  university_id: string;
  campus_id: string;
  poster_id: string | null;
  poster_name: string;
  helper_id: string | null;
  helper_name: string | null;
  title: string;
  description: string;
  category: string;
  offered_budget_ghs: number;
  location: string;
  due_label: string;
  status: Exclude<RequestStatus, 'draft' | 'review'>;
  created_at: string;
  updated_at: string;
}

export interface DbErrandRequestHistory {
  id: string;
  request_id: string;
  actor_id: string | null;
  actor_name: string;
  status: Exclude<RequestStatus, 'draft' | 'review'>;
  note: string;
  created_at: string;
}

export interface DbStory {
  id: string;
  university_id: string | null;
  slug: string;
  title: string;
  excerpt: string;
  body: string[];
  story_group: StoryGroup;
  author_id: string | null;
  author_name: string;
  author_role: string;
  university_name: string;
  read_time: string;
  access_level: 'free' | 'preview';
  art_variant: DbArtVariant;
  rights_confirmed: boolean;
  is_published: boolean;
  published_at: string;
}

export interface DbReport {
  id: string;
  university_id: string | null;
  campus_id: string | null;
  reporter_id: string;
  reporter_name: string;
  target_type: DbReportTargetType;
  target_id: string;
  target_label: string;
  reason: string;
  details: string;
  status: DbReportStatus;
  outcome: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface DbNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  target_tab:
    | 'home'
    | 'community'
    | 'earn'
    | 'marketplace'
    | 'stories'
    | 'clubs'
    | 'profile'
    | 'admin'
    | null;
  is_read: boolean;
  created_at: string;
}

export interface DbTinkerTask {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  points: number;
  is_active: boolean;
  created_at: string;
}

export interface DbTinkerPointsLedgerEntry {
  id: string;
  user_id: string;
  task_id: string | null;
  points_delta: number;
  reason: string;
  created_at: string;
}

export interface CampusServiceError {
  code: 'not_configured' | 'schema_missing' | 'unauthorized' | 'conflict' | 'invalid_input' | 'network' | 'unknown';
  message: string;
}

export type CampusResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: CampusServiceError };

export interface CampusSnapshot {
  posts: DbCommunityPost[];
  comments: DbCommunityComment[];
  myPostReactionIds: string[];
  clubs: DbClub[];
  myClubIds: string[];
  clubPosts: DbClubPost[];
  clubComments: DbClubComment[];
  myClubPostReactionIds: string[];
  products: DbMarketplaceProduct[];
  enquiries: DbMarketplaceEnquiry[];
  services: DbServiceListing[];
  errands: DbErrandRequest[];
  errandHistory: DbErrandRequestHistory[];
  stories: DbStory[];
  myBookmarkedStoryIds: string[];
  reports: DbReport[];
  notifications: DbNotification[];
  tinkerTasks: DbTinkerTask[];
  myCompletedTaskIds: string[];
  myTinkerPoints: number;
  myPointsLedger: DbTinkerPointsLedgerEntry[];
}
