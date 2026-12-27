export type AppRole =
  | 'student'
  | 'campus_admin'
  | 'university_admin'
  | 'super_admin';

export type AccountStatus = 'active' | 'deactivated' | 'suspended' | 'deletion_requested';

export type DbVerificationStatus = 'pending' | 'approved' | 'rejected' | 'needs_info';

export interface DbUniversity {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
  created_at: string;
}

export interface DbCampus {
  id: string;
  university_id: string;
  name: string;
  location: string | null;
  is_active: boolean;
  created_at: string;
}

export interface DbUniversityWithCampuses extends DbUniversity {
  campuses: DbCampus[];
}

export interface DbProfile {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  university_id: string | null;
  campus_id: string | null;
  browsing_campus_id: string | null;
  phone_number: string | null;
  account_status: AccountStatus;
  created_at: string;
  updated_at: string;
}

export interface DbUserRole {
  id: string;
  user_id: string;
  role: AppRole;
  university_id: string | null;
  campus_id: string | null;
  created_at: string;
}

export interface DbVerificationSubmission {
  id: string;
  user_id: string;
  university_id: string;
  campus_id: string;
  student_id: string;
  status: DbVerificationStatus;
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

export interface DbAuditLog {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AuthErrorResult {
  message: string;
  code?: 'not_configured' | 'invalid_input' | 'rate_limited' | 'invalid_otp' | 'expired_otp' | 'unauthorized' | 'network' | 'unknown';
}
