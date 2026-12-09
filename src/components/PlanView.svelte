<script lang="ts">
  import { hold, searchKeys, showNew } from 'dusk-dawn';
  import { tick, untrack } from 'svelte';
  import Icon from './ui/Icon.svelte';
  // The week planner: what you'll cook on each of the next seven days, and the
  // whole week's ingredients to the grocery list in one go.
  import { PLAN_WEEKS, byDay, dayDate, isoDay, planDays, type PlanEntry } from '../domain/plan';
  import { prepNeeds } from '../domain/prep';
  import { matchesSearch } from '../domain/recipe';
  import { locale, t } from '../i18n/index.svelte';
  import { library } from '../state/library.svelte';
  import { plan } from '../state/plan.svelte';
  import { ui } from '../state/ui.svelte';
  import AddGroceries from './AddGroceries.svelte';
  import EmptyState from './ui/EmptyState.svelte';
  import Sheet from './ui/Sheet.svelte';
  import MoreMenu from './ui/MoreMenu.svelte';
  import PlanDayPicker from './PlanDayPicker.svelte';
  import Thumb from './Thumb.svelte';

  let week = $state(0);
  // The day turns over at midnight with the tab left open, and on coming back to the app.
  let now = $state(new Date());
  $effect(() => {
    const check = () => {
      const d = new Date();
      if (isoDay(d) !== isoDay(now)) now = d;
    };
    const id = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  });
  const start = $derived(new Date(now.getFullYear(), now.getMonth(), now.getDate() + week * 7));
  const days = $derived(planDays(start, 7));
  const today = $derived(isoDay(now));
  const sections = $derived(byDay(plan.list, days));
  const inWeek = $derived(plan.list.filter((e) => days.includes(e.date) && library.get(e.recipeId)));
  const toList = $derived(inWeek.filter((e) => !e.listed && e.date >= today));
  const hasAny = $derived(plan.list.some((e) => library.get(e.recipeId)));

  let pickFor = $state<string | null>(null);
  /** The meal whose actions are open, and the one being moved to another day. */
  let acting = $state<PlanEntry | null>(null);
  let moving = $state<PlanEntry | null>(null);
  let held = $state(0);
  $effect(() => {
    if (acting) untrack(() => held++);
  });
  let query = $state('');
  let adding = $state(false);
  const choices = $derived(library.recipes.filter((r) => !query.trim() || matchesSearch(r, query)).slice(0, 50));
  const sources = $derived(
    toList.map((e) => {
      const recipe = library.get(e.recipeId)!;
      return { recipe, factor: recipe.servings && e.servings ? e.servings / recipe.servings : 1 };
    }),
  );

  const label = (day: string) => {
    if (day === today) return t('plan.today');
    return dayDate(day).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'short' });
  };

  async function pick(recipeId: string) {
    const day = pickFor;
    pickFor = null;
    query = '';
    if (!day) return;
    const entry = await plan.add(recipeId, day, library.get(recipeId)?.servings ?? null);
    // The new meal is scrolled to and glows (style.md §11.2).
    await tick();
    const row = document.querySelector<HTMLElement>(`[data-entry="${entry.id}"]`);
    if (row) showNew(row);
  }

  async function remove(e: PlanEntry) {
    const title = library.get(e.recipeId)?.title ?? '';
    const undo = await plan.remove([e.id]);
    ui.notify(t('plan.removed', { title }), 'info', { label: t('action.undo'), run: () => void undo() });
  }

  async function move(e: PlanEntry, day: string) {
    if (day === e.date) return;
    const was = e.date;
    await plan.move(e.id, day);
    const title = library.get(e.recipeId)?.title ?? '';
    ui.notify(t('plan.moved', { title, day: label(day) }), 'success', { label: t('action.undo'), run: () => void plan.move(e.id, was) });
  }

  function cook(e: PlanEntry) {
    const recipe = library.get(e.recipeId);
    if (!recipe) return;
    ui.show({ kind: 'cook', id: recipe.id, servings: e.servings ?? recipe.servings ?? 1, units: 'original' });
  }
</script>

<div id="viewPlan" role="tabpanel" aria-labelledby="tabPlan">
  <div class="section-head">
    <h2>{t('plan.label')}</h2>
    {#if toList.length}
      <button type="button" class="btn btn-secondary" id="btnPlanToList" onclick={() => (adding = true)}>{t('plan.toList', { count: toList.length })}</button>
    {/if}
  </div>
  <div class="week-nav" role="group" aria-label={t('plan.weeks')}>
    <button type="button" class="btn-icon" id="btnPrevWeek" aria-label={t('plan.prevWeek')} disabled={week <= 0} onclick={() => (week -= 1)}><Icon name="back" /></button>
    <span class="t-data-small">{label(days[0]!)} – {dayDate(days[6]!).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}</span>
    <button type="button" class="btn-icon" id="btnNextWeek" aria-label={t('plan.nextWeek')} disabled={week >= PLAN_WEEKS - 1} onclick={() => (week += 1)}><Icon name="next" /></button>
  </div>

  {#if !library.recipes.length}
    <EmptyState title={t('plan.emptyTitle')} text={t('plan.emptyBody')}>
      {#snippet icon()}
        <!-- Lucide "calendar-days" -->
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v4" /><path d="M16 2v4" /><rect width="18" height="18" x="3" y="4" rx="2" /><path d="M3 10h18" /><path d="M8 14h.01" /><path d="M12 14h.01" /><path d="M16 14h.01" /><path d="M8 18h.01" /><path d="M12 18h.01" /><path d="M16 18h.01" /></svg>
      {/snippet}
      <button type="button" class="btn btn-secondary" onclick={() => { ui.go('recipes'); ui.newOpen = true; }}>{t('recipes.new')}</button>
    </EmptyState>
  {:else}
    {#if !hasAny}<p class="t-hint intro">{t('plan.hint')}</p>{/if}
    <ol class="days" id="planWeek">
      {#each sections as section (section.day)}
        <li class="day" class:past={section.day < today}>
          <div class="day-head">
            <h3 class="t-section-label">{label(section.day)}</h3>
            <button type="button" class="btn-icon add" aria-label={t('plan.addTo', { day: label(section.day) })} title={t('plan.addTo', { day: label(section.day) })} onclick={() => (pickFor = section.day)}><Icon name="plus" size={20} /></button>
          </div>
          {#each section.entries as e (e.id)}
            {@const recipe = library.get(e.recipeId)}
            {#if recipe}
              <!-- A meal: hold it, or its ≡, for its actions (style.md §8.24, §8.25). -->
              <div class="entry" data-entry={e.id} use:hold={() => (acting = e)}>
                <span class="entry-photo"><Thumb photoId={recipe.photoId} /></span>
                <span class="entry-text">
                  <button type="button" class="entry-title" onclick={() => ui.openRecipe(recipe.id)}>{recipe.title}</button>
                  {#if e.listed || e.servings}
                    <span class="t-data-small entry-meta">
                      {#if e.servings}<span>{t('log.servings', { count: e.servings })}</span>{/if}
                      {#if e.listed}<span>{t('plan.listed')}</span>{/if}
                    </span>
                  {/if}
                </span>
                <button type="button" class="btn btn-muted entry-cook" onclick={() => cook(e)}>{t('plan.cook')}</button>
                <button type="button" class="btn-icon" aria-label={t('plan.actionsFor', { title: recipe.title })} title={t('action.more')} aria-haspopup="dialog" onclick={() => (acting = e)}><Icon name="menu" size={20} /></button>
              </div>
              {#if section.day >= today}
                {#each prepNeeds(recipe) as need (need.stepId)}
                  <p class="t-hint prep"><strong>{need.overnight && need.hours <= 24 ? t('prep.dayBefore') : t('prep.hoursAhead', { count: need.hours })}</strong> {need.text}</p>
                {/each}
              {/if}
            {/if}
          {/each}
        </li>
      {/each}
    </ol>
  {/if}
</div>

{#if pickFor}
  <Sheet title={t('plan.pickRecipe', { day: label(pickFor) })} onclose={() => (pickFor = null)}>
    <label class="search-field">
      <Icon name="search" />
      <input class="input" type="search" id="planSearch" autocomplete="off" placeholder={t('recipes.search')} aria-label={t('recipes.search')} bind:value={query} use:searchKeys />
    </label>
    <ul class="choices">
      {#each choices as r (r.id)}
        <li><button type="button" class="choice" onclick={() => pick(r.id)}><span class="choice-photo"><Thumb photoId={r.photoId} /></span><span>{r.title}</span></button></li>
      {:else}
        <li class="t-hint">{t('recipes.noMatch')}</li>
      {/each}
    </ul>
  </Sheet>
{/if}

{#if acting}
  {@const e = acting}
  {@const recipe = library.get(e.recipeId)}
  {#if recipe}
    {#key held}
      <MoreMenu
        title={recipe.title}
        onclose={() => (acting = null)}
        groups={[
          {
            rows: [
              { id: 'btnPlanOpen', icon: 'recipes', label: t('plan.open'), run: () => ui.openRecipe(recipe.id) },
              { id: 'btnPlanMove', icon: 'calendarPlus', label: t('plan.move'), run: () => (moving = e) },
              { id: 'btnPlanRemove', icon: 'trash', label: t('plan.takeOff'), danger: true, run: () => void remove(e) },
            ],
          },
        ]}
      />
    {/key}
  {/if}
{/if}

{#if moving}
  {@const e = moving}
  {@const recipe = library.get(e.recipeId)}
  {#if recipe}
    <PlanDayPicker {recipe} from={e.date} onpick={(day) => void move(e, day)} onclose={() => (moving = null)} />
  {/if}
{/if}

{#if adding}
  <AddGroceries {sources} units="original" onclose={() => (adding = false)} onadded={() => void plan.markListed(toList.map((e) => e.id))} />
{/if}

<style>
  .week-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-5);
  }
  .intro {
    margin-bottom: var(--space-4);
  }
  .days {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .day {
    padding-bottom: var(--space-3);
    border-bottom: 1px solid var(--border-faint);
  }
  .day.past {
    opacity: 0.7;
  }
  .day-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
  }
  .entry {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 64px;
    margin-top: var(--space-2);
    padding: var(--space-2);
    background: var(--panel-bg);
    border: 1px solid var(--border-soft);
    border-radius: var(--corner-lg);
  }
  .entry-photo,
  .choice-photo {
    flex-shrink: 0;
    width: 48px;
    height: 48px;
    border-radius: var(--corner-md);
    overflow: hidden;
  }
  .entry-text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .entry-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-3);
    color: var(--text-dim);
  }
  .entry-cook {
    flex-shrink: 0;
    padding-inline: var(--space-3);
  }
  .prep {
    margin: 0 0 var(--space-2);
    overflow-wrap: anywhere;
  }
  .prep strong {
    color: var(--text-heading);
  }
  .entry-title {
    min-width: 0;
    overflow-wrap: anywhere;
    font: inherit;
    font-family: var(--font-serif);
    font-size: 1.125rem;
    color: var(--text-heading);
    text-align: left;
    background: none;
    border: 0;
    padding: var(--space-1) 0;
    cursor: pointer;
  }
  .choices {
    list-style: none;
    margin-top: var(--space-4);
  }
  .choice {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: 48px;
    padding: var(--space-3) 0;
    font: inherit;
    color: var(--text-strong);
    text-align: left;
    background: none;
    border: 0;
    border-bottom: 1px solid var(--border-faint);
    cursor: pointer;
  }
</style>
