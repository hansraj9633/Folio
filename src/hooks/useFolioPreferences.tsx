import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_PREFERENCES,
  getGlobalPreferences,
  updateGlobalPreferences,
} from '../services/storage/db';
import type { GlobalPreferences, ThemeMode } from '../types/folio';

interface PreferencesContextValue {
  prefs: GlobalPreferences;
  resolvedTheme: 'light' | 'dark';
  loaded: boolean;
  updatePrefs: (patch: Partial<GlobalPreferences>) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
}

const PreferencesContext = createContext<PreferencesContextValue>({
  prefs: DEFAULT_PREFERENCES,
  resolvedTheme: 'light',
  loaded: false,
  updatePrefs: async () => {},
  setTheme: async () => {},
});

function resolveSystemTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs, setPrefs] = useState<GlobalPreferences>(DEFAULT_PREFERENCES);
  const [loaded, setLoaded] = useState(false);
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() =>
    resolveSystemTheme(DEFAULT_PREFERENCES.theme)
  );

  useEffect(() => {
    let active = true;
    getGlobalPreferences().then((loadedPrefs) => {
      if (!active) return;
      setPrefs(loadedPrefs);
      setResolvedTheme(resolveSystemTheme(loadedPrefs.theme));
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const apply = () => {
      const next = resolveSystemTheme(prefs.theme);
      setResolvedTheme(next);
      if (next === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    };
    apply();

    if (prefs.theme === 'system' && window.matchMedia) {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      mql.addEventListener('change', apply);
      return () => mql.removeEventListener('change', apply);
    }
    return undefined;
  }, [prefs.theme]);

  const updatePrefs = useCallback(async (patch: Partial<GlobalPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
    const updated = await updateGlobalPreferences(patch);
    setPrefs(updated);
  }, []);

  const setTheme = useCallback(
    async (theme: ThemeMode) => {
      await updatePrefs({ theme });
    },
    [updatePrefs]
  );

  return (
    <PreferencesContext.Provider value={{ prefs, resolvedTheme, loaded, updatePrefs, setTheme }}>
      {children}
    </PreferencesContext.Provider>
  );
};

export function useFolioPreferences() {
  return useContext(PreferencesContext);
}
