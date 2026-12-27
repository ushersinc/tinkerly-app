import { createSeedState, SCHEMA_VERSION } from '../data/seedData';
import type { AppState, ThemePreference } from '../types/tinkerly';

const STATE_KEY = 'tinkerly_state_v1';
const THEME_KEY = 'tinkerly_theme';

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return createSeedState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed || parsed.schemaVersion !== SCHEMA_VERSION || !parsed.user || !parsed.universities) {
      return createSeedState();
    }
    return {
      ...createSeedState(),
      ...parsed,
    };
  } catch {
    return createSeedState();
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Gracefully handle quota errors in restricted browsing contexts
  }
}

export function resetState(): AppState {
  const fresh = createSeedState();
  saveState(fresh);
  return fresh;
}

export function exportStateJson(state: AppState): string {
  return JSON.stringify(state, null, 2);
}

export function parseImportedState(raw: string): AppState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed || !parsed.user || !Array.isArray(parsed.universities) || !Array.isArray(parsed.posts)) {
      return null;
    }
    return {
      ...createSeedState(),
      ...parsed,
      schemaVersion: SCHEMA_VERSION,
      lastSavedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function loadThemePreference(): ThemePreference {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
    return 'system';
  } catch {
    return 'system';
  }
}

export function saveThemePreference(theme: ThemePreference): void {
  try {
    if (theme === 'system') {
      localStorage.removeItem(THEME_KEY);
    } else {
      localStorage.setItem(THEME_KEY, theme);
    }
  } catch {
    // Ignore storage errors
  }
}

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-GH', { month: 'short', day: 'numeric' });
}

export function formatGhs(amount: number): string {
  return `GH₵${amount.toLocaleString('en-GH', { minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function buildWhatsAppUrl(phoneDigits: string, message: string): string {
  const cleaned = phoneDigits.replace(/[^\d]/g, '');
  return `https://wa.me/${cleaned}?text=${encodeURIComponent(message)}`;
}
