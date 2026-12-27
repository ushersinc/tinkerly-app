export type NavTab =
  | 'home'
  | 'community'
  | 'earn'
  | 'marketplace'
  | 'stories'
  | 'clubs'
  | 'profile'
  | 'admin';

export type UserRole = 'student' | 'club_admin' | 'admin';

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected' | 'needs_info';

export type PostCategory = 'campus_update' | 'event' | 'student_post';

export type RequestStatus =
  | 'draft'
  | 'review'
  | 'active'
  | 'accepted'
  | 'in_progress'
  | 'completed'
  | 'confirmed'
  | 'cancelled'
  | 'disputed';

export type StoryGroup = 'real_stories' | 'originals' | 'student_writers';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface Campus {
  id: string;
  name: string;
  city: string;
}

export interface University {
  id: string;
  name: string;
  shortName: string;
  emailDomain: string;
  campuses: Campus[];
}

export interface UserProfile {
  id: string;
  fullName: string;
  displayName: string;
  email: string;
  emailVerified: boolean; // OTP confirms email ownership only, NOT enrolment
  phone: string;
  universityId: string;
  campusId: string;
  programme: string;
  level: string;
  bio: string;
  interests: string[];
  role: UserRole;
  studentVerificationStatus: VerificationStatus;
  studentVerificationNote?: string;
  sellerVerificationStatus: VerificationStatus;
  sellerBusinessName?: string;
  sellerWhatsApp?: string;
  tinkerPoints: number; // Reward points only, NOT cash
  notificationPrefs: {
    replies: boolean;
    events: boolean;
    requests: boolean;
    clubUpdates: boolean;
    announcements: boolean;
  };
  privacyPrefs: {
    showProgramme: boolean;
    showClubs: boolean;
    allowServiceEnquiries: boolean;
  };
  deactivated?: boolean;
  deletionRequested?: boolean;
}

export interface VerificationSubmission {
  id: string;
  userId: string;
  userDisplayName: string;
  universityId: string;
  campusId: string;
  type: 'student' | 'seller';
  method: 'university_email' | 'student_id' | 'registration_proof' | 'seller_profile';
  referenceLabel: string; // Never exposed publicly; never stores portal passwords
  businessName?: string;
  status: VerificationStatus;
  submittedAt: string;
  reviewedAt?: string;
  rejectionReason?: string;
}

export interface CommentItem {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  content: string;
  createdAt: string;
}

export interface CommunityPost {
  id: string;
  universityId: string;
  campusId: string;
  category: PostCategory;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  isOfficial?: boolean;
  title?: string;
  content: string;
  eventDate?: string;
  eventTime?: string;
  eventVenue?: string;
  eventOrganiser?: string;
  createdAt: string;
  reactions: number;
  reactedByMe: boolean;
  comments: CommentItem[];
  artVariant: 'terracotta' | 'sand' | 'forest' | 'clay';
}

export interface ClubPost {
  id: string;
  authorId: string;
  authorName: string;
  isPinned?: boolean;
  isAnnouncement?: boolean;
  content: string;
  createdAt: string;
  reactions: number;
  reactedByMe: boolean;
  comments: CommentItem[];
}

export interface Club {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: string;
  universityId: string;
  campusId: string;
  memberCount: number;
  isJoined: boolean;
  meetingSchedule: string;
  accent: 'terracotta' | 'sand' | 'forest' | 'clay';
  posts: ClubPost[];
}

export interface MarketplaceProduct {
  id: string;
  title: string;
  description: string;
  priceGhs: number;
  category: string;
  condition: 'New' | 'Lightly Used' | 'Handmade';
  sellerId: string;
  sellerName: string;
  sellerBusiness: string;
  sellerVerified: boolean;
  sellerWhatsApp: string;
  universityId: string;
  campusId: string;
  pickupLocation: string;
  stockNote: string;
  artVariant: 'terracotta' | 'sand' | 'forest' | 'clay';
  createdAt: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface WhatsAppEnquiry {
  id: string;
  items: { productId: string; title: string; quantity: number; unitPriceGhs: number; sellerName: string }[];
  note: string;
  createdAt: string;
  status: 'handoff_opened'; // Strictly unverified external enquiry
}

export interface RequestAuditEntry {
  status: RequestStatus;
  actorName: string;
  note: string;
  at: string;
}

export interface ErrandRequest {
  id: string;
  title: string;
  description: string;
  category: string;
  offeredBudgetGhs: number;
  location: string;
  dueLabel: string;
  universityId: string;
  campusId: string;
  posterId: string;
  posterName: string;
  helperId?: string;
  helperName?: string;
  status: RequestStatus;
  createdAt: string;
  history: RequestAuditEntry[];
}

export interface ServiceListing {
  id: string;
  title: string;
  category: string;
  description: string;
  rateLabel: string;
  providerId: string;
  providerName: string;
  providerVerified: boolean;
  providerWhatsApp: string;
  universityId: string;
  campusId: string;
  turnaround: string;
  artVariant: 'terracotta' | 'sand' | 'forest' | 'clay';
}

export interface BusinessIdea {
  id: string;
  title: string;
  summary: string;
  targetCustomers: string;
  startupRequirements: string;
  skillsRequired: string;
  materialsNeeded: string;
  pricingConsiderations: string;
  challenges: string;
  firstSteps: string[];
  accessLevel: 'free' | 'planned_guide';
  category: string;
}

export interface LearningResource {
  id: string;
  title: string;
  format: string;
  duration: string;
  description: string;
  accessLevel: 'free' | 'planned_guide';
}

export interface StoryItem {
  id: string;
  title: string;
  excerpt: string;
  body: string[];
  group: StoryGroup;
  authorName: string;
  authorRole: string;
  universityName: string;
  readTime: string;
  publishedAt: string;
  accessLevel: 'free' | 'preview'; // No invented prices or writer revenue shares
  saved: boolean;
  artVariant: 'terracotta' | 'sand' | 'forest' | 'clay';
  rightsConfirmed: boolean;
}

export interface ReportRecord {
  id: string;
  targetType: 'post' | 'product' | 'request' | 'user' | 'story';
  targetId: string;
  targetLabel: string;
  reason: string;
  details: string;
  reporterId: string;
  reporterName: string;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  outcome?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  outcome: string;
  at: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  targetTab?: NavTab;
}

export interface TinkerTask {
  id: string;
  title: string;
  description: string;
  points: number;
  completed: boolean;
  category: string;
}

export interface AppState {
  schemaVersion: number;
  user: UserProfile;
  universities: University[];
  posts: CommunityPost[];
  clubs: Club[];
  products: MarketplaceProduct[];
  cart: CartItem[];
  enquiries: WhatsAppEnquiry[];
  requests: ErrandRequest[];
  services: ServiceListing[];
  businessIdeas: BusinessIdea[];
  learningResources: LearningResource[];
  stories: StoryItem[];
  verifications: VerificationSubmission[];
  reports: ReportRecord[];
  auditLogs: AuditLogEntry[];
  notifications: NotificationItem[];
  tasks: TinkerTask[];
  onboardingDismissed: boolean;
  browsingUniversityId?: string;
  browsingCampusId?: string;
  lastSavedAt: string;
}
