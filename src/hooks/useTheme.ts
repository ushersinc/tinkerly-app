import { useCallback, useEffect, useState } from 'react';
import { loadThemePreference, saveThemePreference } from '../lib/storage';
import type { ThemePreference } from '../types/tinkerly';

function resolveDark(pref: ThemePreference): boolean {
  if (pref === 'dark') return true;
  if (pref === 'light') return false;
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function useTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => loadThemePreference());
  const [isDark, setIsDark] = useState<boolean>(() => resolveDark(loadThemePreference()));

  const applyTheme = useCallback((pref: ThemePreference) => {
    const dark = resolveDark(pref);
    setIsDark(dark);
    document.documentElement.classList.toggle('dark', dark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', dark ? '#182319' : '#843216');
    }
  }, []);

  useEffect(() => {
    applyTheme(preference);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => {
      if (preference === 'system') applyTheme('system');
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [preference, applyTheme]);

  const setTheme = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    saveThemePreference(next);
    applyTheme(next);
  }, [applyTheme]);

  const toggleTheme = useCallback(() => {
    setTheme(isDark ? 'light' : 'dark');
  }, [isDark, setTheme]);

  return { preference, isDark, setTheme, toggleTheme };
}
