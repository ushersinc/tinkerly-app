import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type SupabaseConfigStatus =
  | { configured: true; url: string; keyKind: 'publishable' }
  | { configured: false; reason: string; missingVars: string[] };

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawPublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '';

function isPlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  return (
    !value ||
    lower.includes('your-project') ||
    lower.includes('my_supabase') ||
    lower.includes('example.com') ||
    lower === 'placeholder'
  );
}

function isValidSupabaseUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    // Allow localhost HTTP strictly for local Supabase CLI development
    if (
      parsed.protocol === 'http:' &&
      parsed.hostname !== 'localhost' &&
      parsed.hostname !== '127.0.0.1'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Defensive browser check to prevent accidentally shipping a Supabase secret key
 * (`sb_secret_...`) or `service_role` JWT in frontend Vite environment variables.
 */
function looksLikePrivilegedServerKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payloadJson = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
    const payload = JSON.parse(payloadJson) as { role?: string };
    return payload.role === 'service_role';
  } catch {
    return false;
  }
}

function resolveConfig(): { status: SupabaseConfigStatus; key: string } {
  if (rawPublishableKey && looksLikePrivilegedServerKey(rawPublishableKey)) {
    return {
      status: {
        configured: false,
        missingVars: ['VITE_SUPABASE_PUBLISHABLE_KEY'],
        reason:
          'A privileged secret or service-role key was detected in VITE_SUPABASE_PUBLISHABLE_KEY. Remove it immediately and use only your public sb_publishable_ key.',
      },
      key: '',
    };
  }

  const missingVars: string[] = [];

  if (isPlaceholder(rawUrl)) missingVars.push('VITE_SUPABASE_URL');
  if (isPlaceholder(rawPublishableKey)) missingVars.push('VITE_SUPABASE_PUBLISHABLE_KEY');

  if (missingVars.length > 0) {
    return {
      status: {
        configured: false,
        missingVars,
        reason:
          'Supabase credentials are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your local .env file.',
      },
      key: '',
    };
  }

  if (!isValidSupabaseUrl(rawUrl)) {
    return {
      status: {
        configured: false,
        missingVars: ['VITE_SUPABASE_URL'],
        reason:
          'VITE_SUPABASE_URL must be a valid https:// Supabase project URL (or http://localhost for local CLI development).',
      },
      key: '',
    };
  }

  if (!rawPublishableKey.startsWith('sb_publishable_')) {
    return {
      status: {
        configured: false,
        missingVars: ['VITE_SUPABASE_PUBLISHABLE_KEY'],
        reason:
          'VITE_SUPABASE_PUBLISHABLE_KEY must be a public Supabase publishable key beginning with sb_publishable_.',
      },
      key: '',
    };
  }

  return {
    status: {
      configured: true,
      url: rawUrl,
      keyKind: 'publishable',
    },
    key: rawPublishableKey,
  };
}

const resolved = resolveConfig();

export const supabaseConfigStatus: SupabaseConfigStatus = resolved.status;
export const isSupabaseConfigured = resolved.status.configured;

/**
 * Reusable browser Supabase client.
 * Returns `null` when valid public credentials are not configured so the app never
 * pretends the backend is connected or crashes on boot.
 */
export const supabase: SupabaseClient | null =
  resolved.status.configured
    ? createClient(resolved.status.url, resolved.key, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: 'tinkerly_sb_auth',
        },
      })
    : null;
