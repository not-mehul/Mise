// Navigation and transient UI state shared between components.

import type { UnitMode } from '../domain/ingredient';
import type { RecipeDraft } from '../domain/recipe';
import type { MiseLink } from '../platform/incoming';
import type { Incoming } from '../platform/shared';
import { navigate } from 'dusk-dawn';
import { t } from '../i18n/index.svelte';

export type Tab = 'recipes' | 'plan' | 'groceries' | 'settings';

/** What the Recipes tab shows: the list, one recipe, the editor, or cooking mode over everything. */
export type Screen =
  | { kind: 'list' }
  | { kind: 'recipe'; id: string }
  /** `owned`: unsaved photos this editor deletes if it is left without saving. */
  | { kind: 'editor'; draft: RecipeDraft; mode: 'check' | 'edit' | 'write'; owned?: string[] }
  | { kind: 'cook'; id: string; servings: number; units: UnitMode };

/** How deep a screen is: the tabs, then a recipe or Settings, then its editor or cooking mode. */
function depth(tab: Tab, screen: Screen): number {
  if (tab === 'settings') return 1;
  if (tab !== 'recipes') return 0;
  return { list: 0, recipe: 1, editor: 2, cook: 2 }[screen.kind];
}

/** A step cooking mode should turn to, from a timer's alarm. */
export interface CookJump {
  recipeId: string;
  stepId: string;
}
export type ToastKind = 'success' | 'error' | 'info' | 'celebrate';

export interface ToastAction {
  label: string;
  run: () => void;
  /** Called when the toast goes away without the action being taken. */
  dismissed?: () => void;
}

export interface Toast {
  message: string;
  kind: ToastKind;
  key: number;
  action?: ToastAction;
  /** Fading out. */
  leaving?: boolean;
}

/** How long a toast stays (style.md §8.12): longer when it offers an action. */
export const TOAST_MS = 4000;
export const TOAST_ACTION_MS = 6000;
/** --dur-exit */
const TOAST_EXIT_MS = 160;

class UiState {
  tab = $state<Tab>('recipes');
  /** Something to import, from the share sheet or a mise://import link; the New recipe sheet takes it. */
  incoming = $state.raw<Incoming | null>(null);
  /** Something shared while the editor was open: it waits until the editor closes, so no edits are lost. */
  private waiting: Incoming | null = null;
  screen = $state.raw<Screen>({ kind: 'list' });
  /** The "New recipe" sheet. */
  newOpen = $state(false);
  toast = $state.raw<Toast | null>(null);
  /** Overlays (dialogs, popups) register here so the Android back button can close them. */
  private closers: (() => void)[] = [];

  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private toastKey = 0;

  /** Shows one toast, replacing any current one. */
  notify(message: string, kind: ToastKind = 'info', action?: ToastAction): void {
    if (!this.toast?.leaving) this.toast?.action?.dismissed?.();
    this.toast = { message, kind, key: ++this.toastKey, action };
    this.resumeToast();
  }

  /** Holds the toast on screen while it is touched or hovered. */
  pauseToast(): void {
    clearTimeout(this.toastTimer);
  }

  resumeToast(): void {
    clearTimeout(this.toastTimer);
    const toast = this.toast;
    if (!toast) return;
    this.toastTimer = setTimeout(() => this.dismissToast(toast.key), toast.action ? TOAST_ACTION_MS : TOAST_MS);
  }

  dismissToast(key: number): void {
    const toast = this.toast;
    if (toast?.key !== key || toast.leaving) return;
    clearTimeout(this.toastTimer);
    toast.action?.dismissed?.();
    this.toast = { ...toast, action: undefined, leaving: true };
    setTimeout(() => {
      if (this.toast?.key === key) this.toast = null;
    }, TOAST_EXIT_MS);
  }

  /** Runs the toast's action and closes it. */
  actOnToast(): void {
    const toast = this.toast;
    if (!toast?.action) return;
    clearTimeout(this.toastTimer);
    this.toast = null;
    toast.action.run();
  }

  /** Where Settings goes back to: it is a screen of its own, not a tab (style.md §8.17). */
  private returnTo: Exclude<Tab, 'settings'> = 'recipes';

  private slides: (() => void)[] | null = null;
  private sliding = false;

  /**
   * Changes screens with a slide (style.md §11.2): deeper from the right, back
   * from the left. The change lands a frame later, when the old screen has
   * been captured; changes made meanwhile wait with it, in order.
   */
  private slide(direction: 'forward' | 'back' | 'none', update: () => void): void {
    if (this.sliding) return update();
    if (this.slides) {
      this.slides.push(update);
      return;
    }
    this.slides = [update];
    void navigate(direction, () => {
      const all = this.slides ?? [];
      this.slides = null;
      this.sliding = true;
      try {
        for (const run of all) run();
      } finally {
        this.sliding = false;
      }
    });
  }

  /** Runs once any screen change still waiting for its slide has landed. */
  private after(run: () => void): void {
    if (this.slides) this.slides.push(run);
    else run();
  }

  private direction(tab: Tab, screen: Screen): 'forward' | 'back' | 'none' {
    const from = depth(this.tab, this.screen);
    const to = depth(tab, screen);
    return to > from ? 'forward' : to < from ? 'back' : 'none';
  }

  go(tab: Tab): void {
    // Between the tabs themselves the panel slides along the tabs instead (App.svelte).
    const between = tab !== 'settings' && this.tab !== 'settings';
    this.slide(between ? 'none' : this.direction(tab, this.screen), () => {
      if (tab === 'settings' && this.tab !== 'settings') this.returnTo = this.tab;
      this.tab = tab;
      globalThis.scrollTo?.({ top: 0 });
    });
  }

  closeSettings(): void {
    this.go(this.returnTo);
  }

  /** A mise:// link: always lands on Recipes, never changes data (style.md §14.1). */
  openLink(link: MiseLink): void {
    if (link.kind === 'import') return this.importFrom({ kind: 'link', url: link.url, ask: true });
    this.go('recipes');
    if (link.id) this.openRecipe(link.id);
  }

  /** Opens the New recipe sheet on something to import. Nothing is saved until Save recipe. */
  importFrom(incoming: Incoming): void {
    if (this.screen.kind === 'editor') {
      this.waiting = incoming;
      this.go('recipes');
      this.notify(t('editor.shareWaiting'), 'info');
      return;
    }
    if (this.screen.kind === 'cook') this.openRecipe(this.screen.id);
    this.go('recipes');
    this.incoming = incoming;
    this.newOpen = true;
  }

  /** The New recipe sheet, from the icon's shortcut. An open editor is shown instead, so its edits aren't lost. */
  newRecipe(): void {
    this.go('recipes');
    if (this.screen.kind === 'editor') return;
    if (this.screen.kind === 'cook') this.openRecipe(this.screen.id);
    this.newOpen = true;
  }

  /** Set when an alarm asks cooking mode to turn to a step; cooking mode clears it. */
  cookJump = $state.raw<CookJump | null>(null);

  /** Cooking mode for a recipe, at a step: from a timer's alarm. The editor stays open if it is. */
  cookAt(recipeId: string, servings: number, stepId?: string): void {
    if (this.screen.kind === 'editor') return;
    if (stepId) this.cookJump = { recipeId, stepId };
    if (this.tab === 'recipes' && this.screen.kind === 'cook' && this.screen.id === recipeId) return;
    this.newOpen = false;
    this.show({ kind: 'cook', id: recipeId, servings, units: 'original' });
  }

  show(screen: Screen): void {
    this.slide(this.direction('recipes', screen), () => {
      this.screen = screen;
      if (this.tab !== 'recipes') this.tab = 'recipes';
      globalThis.scrollTo?.({ top: 0 });
    });
  }

  openRecipe(id: string): void {
    this.show({ kind: 'recipe', id });
  }

  edit(draft: RecipeDraft, mode: 'check' | 'edit' | 'write', owned?: string[]): void {
    this.show({ kind: 'editor', draft, mode, owned });
  }

  /** Leaves the editor: back to the recipe it was editing, or to the list. */
  closeEditor(savedId?: string): void {
    const s = this.screen;
    const id = savedId ?? (s.kind === 'editor' ? s.draft.id : null);
    this.show(id ? { kind: 'recipe', id } : { kind: 'list' });
    const waiting = this.waiting;
    this.waiting = null;
    if (waiting) this.after(() => this.importFrom(waiting));
  }

  pushOverlay(close: () => void): () => void {
    this.closers.push(close);
    return () => {
      this.closers = this.closers.filter((c) => c !== close);
    };
  }

  /** Handles Android back. Returns false when the app should exit. */
  back(): boolean {
    const close = this.closers.pop();
    if (close) {
      close();
      return true;
    }
    if (this.tab === 'settings') {
      this.closeSettings();
      return true;
    }
    if (this.tab === 'recipes' && this.screen.kind === 'cook') {
      this.openRecipe(this.screen.id);
      return true;
    }
    if (this.tab === 'recipes' && this.screen.kind === 'editor') {
      this.closeEditor();
      return true;
    }
    if (this.tab === 'recipes' && this.screen.kind === 'recipe') {
      this.show({ kind: 'list' });
      return true;
    }
    if (this.tab !== 'recipes') {
      this.go('recipes');
      return true;
    }
    return false;
  }
}

export const ui = new UiState();
