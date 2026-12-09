import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import type { ThemeSetting } from '../domain/settings';

/** Read by the inline script in index.html, so the first paint has the right theme. */
const STORAGE_KEY = 'mise.theme';

const media = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
let current: ThemeSetting = 'system';

function resolved(setting: ThemeSetting): 'light' | 'dark' {
  if (setting !== 'system') return setting;
  return media?.matches === false ? 'light' : 'dark';
}

function paint(): void {
  const theme = resolved(current);
  document.documentElement.dataset.theme = theme;
  // DARK = light icons for dark backgrounds.
  void SystemBars.setStyle({ style: theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
}

media?.addEventListener('change', () => {
  if (current === 'system') paint();
});

export function applyTheme(setting: ThemeSetting): void {
  current = setting;
  try {
    localStorage.setItem(STORAGE_KEY, setting);
  } catch {
    // Private mode: the first paint falls back to the system theme.
  }
  paint();
}

