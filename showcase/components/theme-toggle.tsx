'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { darkThemeQuery, isTheme, themeStorageKey } from './theme';

type Theme = 'dark' | 'light';

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>();
  const override = useRef<Theme | null>(null);

  useEffect(() => {
    const preference = window.matchMedia(darkThemeQuery);

    function syncTheme() {
      let saved: string | null = null;
      try { saved = localStorage.getItem(themeStorageKey); } catch { /* Storage can be unavailable. */ }
      const current = override.current ?? (isTheme(saved) ? saved : preference.matches ? 'dark' : 'light');
      applyTheme(current);
      setTheme(current);
    }

    function syncStorage(event: StorageEvent) {
      if (event.key === themeStorageKey || event.key === null) {
        override.current = null;
        syncTheme();
      }
    }

    syncTheme();
    preference.addEventListener('change', syncTheme);
    window.addEventListener('storage', syncStorage);
    return () => {
      preference.removeEventListener('change', syncTheme);
      window.removeEventListener('storage', syncStorage);
    };
  }, []);

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    override.current = next;
    applyTheme(next);
    setTheme(next);
    try { localStorage.setItem(themeStorageKey, next); } catch { /* Keep the choice for this page. */ }
  }

  return <button type="button" className="theme-toggle" aria-label="Dark theme" aria-pressed={theme === undefined ? undefined : theme === 'dark'} title="Toggle light and dark theme" onClick={toggleTheme}>
    <Sun className="theme-toggle-sun" size={18} aria-hidden />
    <Moon className="theme-toggle-moon" size={18} aria-hidden />
  </button>;
}
