import { useCallback, useEffect, useState } from 'react';

export type UiTheme = 'classic' | 'clay' | 'ocean-glass';

const STORAGE_KEY = 'ui-theme';
const listeners = new Set<(theme: UiTheme) => void>();

function normalizeTheme(value: string | null): UiTheme {
  if (value === 'clay') return 'clay';
  if (value === 'ocean-glass') return 'ocean-glass';
  return 'classic';
}

function readStored(): UiTheme {
  if (typeof window === 'undefined') return 'classic';
  try {
    return normalizeTheme(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'classic';
  }
}

/*
- `data-ui-theme` drives the in-app styling (index.css).
- `data-theme` is the attribute classic-theme-v2.css keys off, so both are
- written together on every theme change and on load.
 */
function applyTheme(theme: UiTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-ui-theme', theme);
  root.setAttribute('data-theme', theme === 'classic' ? 'classic' : theme === 'clay' ? 'clay' : 'ocean-glass');
}

function setUiTheme(theme: UiTheme) {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* storage unavailable — the theme still applies for this session */
  }
  applyTheme(theme);
  listeners.forEach((listener) => listener(theme));
}

export function useUiTheme() {
  const [uiTheme, setState] = useState<UiTheme>(readStored);

  useEffect(() => {
    const listener = (theme: UiTheme) => setState(theme);
    listeners.add(listener);
    applyTheme(readStored());
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const change = useCallback((theme: UiTheme) => setUiTheme(theme), []);

  return { uiTheme, setUiTheme: change };
}