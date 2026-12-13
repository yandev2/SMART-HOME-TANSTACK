import type { UiThemeStyle } from '@repo/contracts';

export type ThemePreference = 'system' | 'light' | 'dark';
export type { UiThemeStyle };

const STORAGE_KEY = 'color-scheme';
const SURFACE_STYLE_KEY = 'ui-surface-style';

export function readStoredTheme(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

export function applyThemePreference(pref: ThemePreference): void {
  if (typeof document === 'undefined') return;

  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const contentValue = pref === 'system' ? 'light dark' : pref;

  if (meta) {
    meta.content = contentValue;
  }

  try {
    if (pref === 'system') {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, pref);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function readStoredThemeStyle(): UiThemeStyle {
  if (typeof window === 'undefined') return 'solid';
  try {
    const val = window.localStorage.getItem(SURFACE_STYLE_KEY);
    if (val === 'glassmorph' || val === 'solid') return val;
  } catch {
    // Ignore storage access errors
  }
  return 'solid';
}

export function applyThemeStyle(style: UiThemeStyle): void {
  if (typeof document === 'undefined') return;

  document.documentElement.dataset.surfaceStyle = style;

  try {
    window.localStorage.setItem(SURFACE_STYLE_KEY, style);
  } catch {
    // Ignore storage access errors
  }
}

export function applyCosmicSpotlight(el: HTMLElement, clientX: number, clientY: number): void {
  if (
    typeof document === 'undefined' ||
    document.documentElement.dataset.surfaceStyle !== 'glassmorph'
  ) {
    return;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width && rect.height) {
    el.style.setProperty('--mouse-x', `${(clientX - rect.left).toFixed(1)}px`);
    el.style.setProperty('--mouse-y', `${(clientY - rect.top).toFixed(1)}px`);
  }
}

export const THEME_INIT_SCRIPT = `(function(){try{var m=document.querySelector('meta[name="color-scheme"]');if(m){var v=localStorage.getItem('color-scheme');m.content=(v==='light'||v==='dark')?v:'light dark';}var s=localStorage.getItem('ui-surface-style');document.documentElement.dataset.surfaceStyle=(s==='glassmorph')?'glassmorph':'solid';}catch(e){}})();`;
