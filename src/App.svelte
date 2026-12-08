<script lang="ts">
  import type { Snippet } from 'svelte';
  import { IconTabs, Toast, axisStage, celebrate, eyebrowDate, konami, markStuck, play, secretTaps } from 'dusk-dawn';
  import CookMode from './components/CookMode.svelte';
  import GroceriesView from './components/GroceriesView.svelte';
  import IdlePot from './components/IdlePot.svelte';
  import IdleDock from './components/ui/IdleDock.svelte';
  import Icon from './components/ui/Icon.svelte';
  import PlanView from './components/PlanView.svelte';
  import RecipesView from './components/RecipesView.svelte';
  import SettingsView from './components/SettingsView.svelte';
  import TimerTray from './components/TimerTray.svelte';
  import { KITCHEN, hatch } from './lib/delight';
  import { detectLocale, locale, setLocale, t, type MessageKey } from './i18n/index.svelte';
  import { applyTheme } from './platform/theme.svelte';
  import { library } from './state/library.svelte';
  import { settings } from './state/settings.svelte';
  import { ui, type Tab } from './state/ui.svelte';

  type MainTab = Exclude<Tab, 'settings'>;
  const TABS: { id: MainTab; dom: string; panel: string; key: MessageKey }[] = [
    { id: 'recipes', dom: 'tabRecipes', panel: 'viewRecipes', key: 'tabs.recipes' },
    { id: 'plan', dom: 'tabPlan', panel: 'viewPlan', key: 'tabs.plan' },
    { id: 'groceries', dom: 'tabGroceries', panel: 'viewGroceries', key: 'tabs.groceries' },
  ];
  const ICONS: Record<MainTab, Snippet> = { recipes: recipesIcon, plan: planIcon, groceries: groceriesIcon };
  const tabs = $derived(
    TABS.map((tab) => ({
      id: tab.id,
      domId: tab.dom,
      controls: tab.panel,
      label: t(tab.key),
      icon: ICONS[tab.id],
    })),
  );
  const TAB_INDEX: Record<MainTab, number> = { recipes: 0, plan: 1, groceries: 2 };
  // The pinned tabs' height, so pinned timers sit under them.
  let tabsHeight = $state(0);
  const cooking = $derived(ui.tab === 'recipes' && ui.screen.kind === 'cook' ? ui.screen : null);
  const cookRecipe = $derived(cooking ? library.get(cooking.id) : undefined);
  // The full header (date, title, tagline) greets you on the recipe list; everywhere
  // else it shrinks to one line so the screen goes to what you opened.
  const compact = $derived(!(ui.tab === 'recipes' && ui.screen.kind === 'list'));
  // A recipe and its editor are secondary screens (style.md §8.8): their own
  // header with back, and no app header or tabs.
  const secondary = $derived(ui.tab === 'settings' || (ui.tab === 'recipes' && (ui.screen.kind === 'recipe' || ui.screen.kind === 'editor')));
  // Ticks each minute, so the date in the header turns over at midnight with the app left open.
  let clock = $state(new Date());
  $effect(() => {
    const id = setInterval(() => {
      const now = new Date();
      if (now.getDate() !== clock.getDate()) clock = now;
    }, 60_000);
    return () => clearInterval(id);
  });
  const today = $derived(eyebrowDate(clock, locale()));

  $effect(() => applyTheme(settings.current.theme));

  // Easter eggs (style.md §11.3). The Konami code bakes a batch of cookies;
  // tapping the title seven times puts everything in its place.
  let title = $state<HTMLElement>();
  $effect(() =>
    konami(() => {
      void celebrate({ ...KITCHEN, shapes: ['cookie-9', 'cookie-12', 'cookie-7'], count: 90, spread: 1.4 });
      hatch('konami', t('egg.konami'));
    }),
  );
  function miseEnPlace() {
    play(title, 'jelly');
    for (const [i, el] of [...document.querySelectorAll('.icon-tabs [role="tab"]')].entries()) setTimeout(() => play(el, 'pop'), 60 * i);
    hatch('title', t('egg.title'));
  }
  $effect(() => {
    const lang = settings.current.language;
    const next = lang === 'system' ? detectLocale() : lang;
    if (next !== locale()) void setLocale(next);
  });
</script>

{#snippet recipesIcon()}<Icon name="recipes" size={22} />{/snippet}
{#snippet planIcon()}<Icon name="plan" size={22} />{/snippet}
{#snippet groceriesIcon()}<Icon name="groceries" size={22} />{/snippet}

<!-- Edge to edge: a strip behind the status bar so text never scrolls under the clock. -->
<div class="status-scrim" aria-hidden="true"></div>

<div class="glow-layer" aria-hidden="true">
  <div class="glow glow-1"></div>
  <div class="glow glow-2"></div>
  <div class="glow glow-3"></div>
</div>

{#if cooking && cookRecipe}
  {#key cookRecipe.id}
    <CookMode recipe={cookRecipe} servings={cooking.servings} units={cooking.units} />
  {/key}
{:else}
  <!-- .dd-screen: what slides when going a screen deeper and back (style.md §11.2). -->
  <div class="container dd-screen" style:--tabs-height="{secondary ? 0 : tabsHeight}px">
    {#if ui.tab === 'settings'}
      <!-- A secondary screen (style.md §8.8): back, title, no tabs. -->
      <header class="screen-header">
        <button type="button" class="btn-icon screen-header-back" id="settingsBack" aria-label={t('action.back')} onclick={() => ui.closeSettings()}><Icon name="back" size={20} /></button>
        <h1 class="screen-header-title">{t('tabs.settings')}</h1>
      </header>
    {:else if !secondary}
      <header class="site-header" class:compact>
        <div class="site-title">
          {#if !compact}<p class="eyebrow">{today}</p>{/if}
          <h1 class="t-page-title" bind:this={title} use:secretTaps={{ count: 7, onunlock: miseEnPlace }}><em>Mise</em></h1>
        </div>
        <button type="button" class="btn-icon" id="tabSettings" aria-label={t('tabs.settings')} title={t('tabs.settings')} onclick={() => ui.go('settings')}><Icon name="settings" size={20} /></button>
        <!-- The tagline introduces Mise to a new kitchen; once it has recipes they speak for it. -->
        {#if !compact && library.status === 'ready' && !library.recipes.length}<p class="t-tagline">{t('app.tagline')}</p>{/if}
      </header>

      <!-- Pinned under the status bar as the page scrolls (style.md §8.5). -->
      <nav class="app-tabs tab-bar-sticky" use:markStuck bind:clientHeight={tabsHeight}>
        <IconTabs {tabs} value={ui.tab} label={t('tabs.sections')} onselect={(id) => (id === 'recipes' && ui.tab === 'recipes' ? ui.show({ kind: 'list' }) : ui.go(id))} />
      </nav>
    {/if}

    <main>
      <div class="timers-pinned"><TimerTray showRecipe /></div>
      {#if ui.tab === 'settings'}
        <SettingsView />
      {:else}
        <!-- Tabs slide in from the side they are on (style.md §11.2). -->
        <div use:axisStage={TAB_INDEX[ui.tab]}>
          {#if ui.tab === 'recipes'}
            <RecipesView />
          {:else if ui.tab === 'plan'}
            <PlanView />
          {:else}
            <GroceriesView />
          {/if}
        </div>
      {/if}
    </main>
  </div>
{/if}

<IdleDock label={t('idle.label')} disabled={!!cooking}><IdlePot /></IdleDock>

<Toast toast={ui.toast} onpause={() => ui.pauseToast()} onresume={() => ui.resumeToast()} onaction={() => ui.actOnToast()} />

<style>
  .timers-pinned:not(:empty) {
    position: sticky;
    top: calc(var(--inset-top) + var(--tabs-height, 0px));
    z-index: 2;
    margin-bottom: var(--space-5);
  }
</style>
