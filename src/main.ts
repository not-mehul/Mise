// ============================================================
// Mise — app entry point: applies preferences and mounts the UI.
// ============================================================

import { App as CapacitorApp } from '@capacitor/app';
import { dismissOverlay, setFeel, startFeel, startIconMotion } from 'dusk-dawn';
import { mount } from 'svelte';
import App from './App.svelte';
import { detectLocale, setLocale } from './i18n/index.svelte';
import { selectTick, successTick, tick } from './platform/device';
import { listenForLinks } from './platform/incoming';
import { listenForShortcuts } from './platform/launcher';
import { listenForAlarms, listenForPrepReminders } from './platform/notify';
import { listenForShares, readShare, sharedFile } from './platform/shared';
import { applyTheme } from './platform/theme.svelte';
import { groceries } from './state/groceries.svelte';
import { library } from './state/library.svelte';
import { plan } from './state/plan.svelte';
import { tombstones } from './state/tombstones';
import { settings } from './state/settings.svelte';
import { sync } from './state/sync.svelte';
import { timers } from './state/timers.svelte';
import { autoBackupIfDue, importBytes } from './state/transfer.svelte';
import { ui } from './state/ui.svelte';
import { keepWidgetCurrent } from './state/widget.svelte';
import { keepPrepRemindersCurrent } from './state/prep.svelte';
import { phone } from './platform/fake/state';
import './styles/app.css';

// The development and test build's pretend phone (src/platform/fake): there from
// the first moment, so a test can load it before the app asks it anything.
if (import.meta.env.MODE === 'harness') phone();

async function start(): Promise<void> {
  // Apply preferences before the first paint; App.svelte keeps them in sync afterwards.
  const { theme, language } = settings.current;
  applyTheme(theme);
  await setLocale(language === 'system' ? detectLocale() : language).catch(() => undefined);

  // Haptics (style.md §11.4): a tick on choices, a buzz on milestones, both off with the switch.
  setFeel({ driver: { select: selectTick, tick, success: successTick }, enabled: () => settings.current.haptics });
  startFeel(document);
  // Icons move when pressed (style.md §11.5).
  startIconMotion(document);

  mount(App, { target: document.getElementById('app')! });
  await tombstones.init();
  await Promise.all([library.init(), groceries.init(), plan.init()]);
  // Tidy what nothing points to any more (a recipe deleted with the app closed on its undo toast).
  if (library.status === 'ready') {
    await library.sweepPhotos().catch((err) => console.warn('Tidying photos failed:', err));
    await plan.dropOrphans((id) => !!library.get(id)).catch((err) => console.warn('Tidying the plan failed:', err));
  }

  // Android back: close the topmost overlay, then return to Recipes, then exit (style.md §14).
  void CapacitorApp.addListener('backButton', () => {
    if (dismissOverlay()) return;
    if (!ui.back()) void CapacitorApp.exitApp();
  });
  void CapacitorApp.addListener('resume', () => {
    void autoBackupIfDue();
    void sync.now();
  });
  // Leaving Mise writes the sync folder's copy, so another phone sees the change.
  void CapacitorApp.addListener('pause', () => void sync.push());
  void sync.now();
  // The icon's shortcuts and the grocery widget.
  void listenForShortcuts((screen) => {
    if (screen === 'groceries') ui.go('groceries');
    else ui.newRecipe();
  });
  keepWidgetCurrent();
  // A timer's alarm opened from the notification: back to its step.
  void listenForAlarms((alarm) => timers.opened(alarm));
  void timers.rearm();
  // Prep-ahead reminders for planned meals; opening one shows the recipe.
  keepPrepRemindersCurrent();
  void listenForPrepReminders((recipeId) => ui.openRecipe(recipeId));
  // mise:// links from the other apps (style.md §14.1).
  void listenForLinks((link) => ui.openLink(link));
  // "Share to Mise" from other apps: a link, a caption or photos.
  void listenForShares((share) => {
    const file = sharedFile(share);
    if (file) {
      void importBytes(file.bytes, file.name, true).then((r) => r && ui.notify(r.message, r.ok ? 'success' : 'error'));
      return;
    }
    const incoming = readShare(share);
    if (incoming) ui.importFrom(incoming);
  });
  void autoBackupIfDue();
}

void start();
