<script lang="ts">
  import { Stepper, liftToastAbove } from 'dusk-dawn';
  import { untrack } from 'svelte';
  import { cookPages, resumePlace } from '../domain/cook';
  import { loadPlace } from '../state/cookPlace';
  import { showIngredient, type UnitMode } from '../domain/ingredient';
  import { groceryKey } from '../domain/groceries';
  import { MACROS, hasNutrition, linkHost, recipeToDraft, totalTime, type Recipe } from '../domain/recipe';
  import { formatDuration, stepParts } from '../domain/steps';
  import type { CookEntry } from '../domain/cook';
  import { locale, relativeTime, t, type MessageKey } from '../i18n/index.svelte';
  import { shareText } from '../platform/share';
  import { library } from '../state/library.svelte';
  import { plan } from '../state/plan.svelte';
  import { recipeMarkdown, shareRecipeFile } from '../state/transfer.svelte';
  import { ui } from '../state/ui.svelte';
  import AddGroceries from './AddGroceries.svelte';
  import PlanDayPicker from './PlanDayPicker.svelte';
  import Thumb from './Thumb.svelte';
  import Icon from './ui/Icon.svelte';
  import MoreMenu from './ui/MoreMenu.svelte';
  import Sheet from './ui/Sheet.svelte';

  let { recipe }: { recipe: Recipe } = $props();

  const base = $derived(recipe.servings ?? 0);
  let servings = $state(0);
  $effect.pre(() => {
    // Cooking it a little while ago: the servings it was cooked for, so Start cooking resumes with them.
    const cooking = base ? untrack(() => resumePlace(loadPlace(), recipe.id, cookPages(recipe).length)) : null;
    if (!servings) servings = cooking?.servings || base || 1;
  });
  const factor = $derived(base ? servings / base : 1);
  let units = $state<UnitMode>('original');
  let have = $state<Record<string, boolean>>({});
  let newCollection = $state('');
  let adding = $state(false);
  let planning = $state(false);
  let viewing = $state<string | null>(null);
  let menu = $state(false);
  let filing = $state(false);
  let original = $state(false);
  const filedIn = $derived(library.collections.filter((c) => recipe.collectionIds.includes(c.id)));
  const total = $derived(totalTime(recipe));

  const UNIT_MODES: { value: UnitMode; key: MessageKey }[] = [
    { value: 'original', key: 'recipe.unitsOriginal' },
    { value: 'metric', key: 'recipe.unitsMetric' },
    { value: 'us', key: 'recipe.unitsUs' },
  ];

  async function share() {
    await shareText(recipe.title, recipeMarkdown(recipe));
  }

  async function remove() {
    // Read before anything is awaited: once it is deleted, this page's recipe is gone.
    const { id, title } = recipe;
    const { undo, forget } = await library.remove(id);
    // Its planned meals go with it now (not when the toast goes, which may never happen), and come back with Undo.
    const replan = await plan.remove(plan.list.filter((e) => e.recipeId === id).map((e) => e.id));
    ui.show({ kind: 'list' });
    ui.notify(t('recipe.deleted', { title }), 'info', { label: t('action.undo'), run: () => void undo().then(replan), dismissed: () => void forget() });
  }

  function cook() {
    ui.show({ kind: 'cook', id: recipe.id, servings: base ? servings : 1, units });
  }

  async function removeEntry(entry: CookEntry) {
    const before = recipe.log;
    await library.setLog(recipe.id, before.filter((e) => e !== entry));
    ui.notify(t('log.deleted'), 'info', { label: t('action.undo'), run: () => void library.setLog(recipe.id, before) });
  }

  /** Another recipe this ingredient names ("Pizza dough"), so it opens from here. */
  function subRecipe(item: string) {
    const key = groceryKey(item);
    return key ? library.recipes.find((r) => r.id !== recipe.id && groceryKey(r.title) === key) : undefined;
  }

  const day = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

  async function addCollection() {
    const c = await library.addCollection(newCollection);
    newCollection = '';
    if (c && !recipe.collectionIds.includes(c.id)) await library.toggleCollection(recipe.id, c.id);
  }
</script>

<article class="recipe-page" id="recipePage">
  <!-- A secondary screen (style.md §8.8): back, the recipe's name, Edit and More. -->
  <header class="screen-header">
    <button type="button" class="btn-icon screen-header-back" id="btnBack" aria-label={t('recipe.back')} title={t('recipe.back')} onclick={() => ui.show({ kind: 'list' })}><Icon name="back" size={20} /></button>
    <h1 class="screen-header-title title" id="recipeTitle">{recipe.title}</h1>
    <div class="screen-header-actions">
      <button type="button" class="btn-icon" id="btnEdit" aria-label={t('recipe.edit')} title={t('recipe.edit')} onclick={() => ui.edit(recipeToDraft(recipe), 'edit')}><Icon name="edit" size={20} /></button>
      <button type="button" class="btn-icon" id="btnMore" aria-label={t('action.more')} title={t('action.more')} aria-haspopup="dialog" onclick={() => (menu = true)}><Icon name="menu" size={20} /></button>
    </div>
  </header>

  {#if recipe.photoId}
    <button type="button" class="hero" aria-label={t('recipe.viewPhoto', { n: 1 })} onclick={() => (viewing = recipe.photoId)}><Thumb photoId={recipe.photoId} alt={recipe.title} full /></button>
  {/if}
  {#if recipe.photoIds.length > 1}
    <ul class="gallery" id="recipeGallery" aria-label={t('recipe.photos')}>
      {#each recipe.photoIds as id, i (id)}
        <li><button type="button" class="gallery-photo" aria-label={t('recipe.viewPhoto', { n: i + 1 })} onclick={() => (viewing = id)}><Thumb photoId={id} /></button></li>
      {/each}
    </ul>
  {/if}

  <div class="recipe-head">
    {#if recipe.prepMinutes || recipe.cookMinutes || recipe.log.length}
      <p class="t-data-small meta">
        {#if recipe.prepMinutes}<span>{t('recipe.prep')} {t('recipe.minutes', { count: recipe.prepMinutes })}</span>{/if}
        {#if recipe.cookMinutes}<span>{t('recipe.cook')} {t('recipe.minutes', { count: recipe.cookMinutes })}</span>{/if}
        {#if total && total !== recipe.cookMinutes}<span>{t('recipe.total')} {t('recipe.minutes', { count: total })}</span>{/if}
        {#if recipe.log.length}<span id="cookedCount">{t('log.count', { count: recipe.log.length })} · {t('log.last', { when: relativeTime(recipe.log[0]!.at) })}</span>{/if}
      </p>
    {/if}
    {#if filedIn.length || recipe.tags.length}
      <div class="chip-row tags">
        {#each filedIn as c (c.id)}<button type="button" class="chip chip-collection" onclick={() => (filing = true)}><Icon name="bookmark" size={14} />{c.name}</button>{/each}
        {#each recipe.tags as tag (tag)}<span class="chip chip-tag">#{tag}</span>{/each}
      </div>
    {/if}
  </div>

  <!-- The recipe's own actions (style.md §8.23); cooking is the docked bar's. -->
  <div class="icon-actions recipe-actions">
    <button type="button" id="btnPlan" aria-haspopup="dialog" onclick={() => (planning = true)}><Icon name="calendarPlus" /><span class="icon-action-word">{t('plan.planIt')}</span></button>
    {#if recipe.groups.length}
      <button type="button" id="btnAddGroceries" aria-haspopup="dialog" aria-label={t('groceries.addFromRecipe')} onclick={() => (adding = true)}><Icon name="basketPlus" /><span class="icon-action-word">{t('tabs.groceries')}</span></button>
    {/if}
    <button type="button" id="btnCollections" aria-haspopup="dialog" aria-pressed={filedIn.length > 0} onclick={() => (filing = true)}><Icon name="bookmark" filled={filedIn.length > 0} /><span class="icon-action-word">{t('recipe.collections')}</span></button>
  </div>

  {#if hasNutrition(recipe.nutrition)}
    <section class="macros" id="recipeMacros" aria-labelledby="macrosHead">
      <h2 class="t-section-label" id="macrosHead">{t('recipe.macros')}</h2>
      <dl>
        {#each MACROS as m (m)}
          <div class="macro">
            <dt>{t(`macro.${m}`)}</dt>
            <dd class="t-data">{#if recipe.nutrition[m] == null}–{:else}{recipe.nutrition[m]}<span class="unit">{m === 'calories' ? '' : t('macro.g')}</span>{/if}</dd>
          </div>
        {/each}
      </dl>
    </section>
  {/if}

  {#if recipe.groups.length}
    <section class="panel" aria-labelledby="ingredientsHead">
      <div class="section-head"><h2 id="ingredientsHead">{t('recipe.ingredients')}</h2></div>
      <div class="controls">
        {#if base}
          <div class="control">
            <span class="t-field-label" aria-hidden="true">{t('recipe.servings')}</span>
            <Stepper id="servingsStepper" value={servings} min={1} max={99} label={t('recipe.servings')} lessLabel={t('recipe.fewer')} moreLabel={t('recipe.more')} onchange={(v) => (servings = v)} />
          </div>
        {/if}
        <div class="control">
          <span class="t-field-label" id="unitsLabel">{t('recipe.units')}</span>
          <div class="segmented" role="radiogroup" aria-labelledby="unitsLabel">
            {#each UNIT_MODES as m (m.value)}
              <button type="button" role="radio" aria-checked={units === m.value} data-units={m.value} onclick={() => (units = m.value)}>{t(m.key)}</button>
            {/each}
          </div>
        </div>
      </div>
      {#each recipe.groups as group, gi (gi)}
        {#if group.name}<h3 class="t-section-label group-name">{group.name}</h3>{/if}
        <ul class="ingredients">
          {#each group.items as ing (ing.id)}
            {@const shown = showIngredient(ing, factor, units, locale())}
            {@const sub = subRecipe(ing.item)}
            <li>
              <label class="ingredient" class:have={have[ing.id]}>
                <input type="checkbox" class="check" bind:checked={have[ing.id]} />
                <span>
                  {#if shown.amount}<span class="amount t-data">{shown.amount}</span>{/if}
                  {#if sub}<button type="button" class="item sub-recipe" onclick={(e) => { e.preventDefault(); ui.openRecipe(sub.id); }}>{shown.item}</button>{:else}<span class="item">{shown.item}</span>{/if}{#if shown.note}<span class="note">, {shown.note}</span>{/if}
                </span>
              </label>
            </li>
          {/each}
        </ul>
      {/each}
    </section>
  {/if}

  {#if recipe.steps.length}
    <section class="panel" aria-labelledby="methodHead">
      <div class="section-head"><h2 id="methodHead">{t('recipe.method')}</h2></div>
      <ol class="steps">
        {#each recipe.steps as step, si (step.id)}
          {#if step.section && step.section !== recipe.steps[si - 1]?.section}<li class="step-section t-section-label" aria-hidden="true">{step.section}</li>{/if}
          <li class="step" value={si + 1}>
            {#each stepParts(step, recipe.groups, factor, units, locale()) as piece, pi (pi)}
              {#if piece.timer !== undefined}<span class="timer" title={t('recipe.timer', { time: formatDuration(step.timers[piece.timer]!.seconds) })}>{piece.text}</span>{:else if piece.amount}<span class="inline-amount">{piece.text}</span>{:else}{piece.text}{/if}
            {/each}
          </li>
        {/each}
      </ol>
    </section>
  {/if}

  {#if recipe.notes}
    <section class="panel" aria-labelledby="notesHead">
      <div class="section-head"><h2 id="notesHead">{t('recipe.notes')}</h2></div>
      <p class="notes">{recipe.notes}</p>
    </section>
  {/if}

  {#if recipe.log.length}
    <section class="panel" aria-labelledby="logHead">
      <div class="section-head"><h2 id="logHead">{t('log.title')}</h2></div>
      <ul class="cook-log" id="cookLog">
        {#each recipe.log as entry (entry.at)}
          <li>
            <div class="log-head">
              <span class="t-data-small">{day(entry.at)}</span>
              {#if entry.servings}<span class="t-data-small dim">{t('log.servings', { count: entry.servings })}</span>{/if}
              {#if entry.rating}<span class="stars" role="img" aria-label={t('cook.ratingValue', { count: entry.rating })}>{'★'.repeat(entry.rating)}<span class="dim">{'★'.repeat(5 - entry.rating)}</span></span>{/if}
              <button type="button" class="btn-icon log-delete" aria-label={t('log.delete', { date: day(entry.at) })} title={t('log.delete', { date: day(entry.at) })} onclick={() => removeEntry(entry)}><Icon name="trash" size={18} /></button>
            </div>
            {#if entry.note}<p class="log-note">{entry.note}</p>{/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <p class="source t-hint">
    {t('recipe.source')}:
    {#if recipe.source.url}
      <a href={recipe.source.url} target="_blank" rel="noopener noreferrer">{recipe.source.author ?? linkHost(recipe.source.url)}</a>
    {:else}
      {recipe.source.author ?? t(`recipe.kind.${recipe.source.kind}` as MessageKey)}
    {/if}
  </p>

  {#if recipe.steps.length}
    <!-- Docked at the bottom while the recipe scrolls (style.md §8.22). -->
    <div class="action-bar" use:liftToastAbove>
      <div class="action-bar-summary">
        <p class="t-data-small summary">
          {#if total}<span>{t('recipe.minutes', { count: total })}</span>{/if}
          <span>{t('recipe.stepCount', { count: recipe.steps.length })}</span>
          {#if base}<span>{t('log.servings', { count: servings })}</span>{/if}
        </p>
      </div>
      <button type="button" class="btn btn-primary" id="btnCook" onclick={cook}><Icon name="cook" />{t('cook.start')}</button>
    </div>
  {/if}
</article>

{#if menu}
  <MoreMenu
    title={recipe.title}
    onclose={() => (menu = false)}
    groups={[
      {
        tiles: [
          { id: 'btnShare', icon: 'share', label: t('recipe.share'), run: () => void share() },
          { id: 'btnShareFile', icon: 'file', label: t('recipe.shareFile'), run: () => void shareRecipeFile(recipe) },
        ],
        rows: [
          ...(recipe.source.text ? [{ id: 'btnOriginal', icon: 'fileText' as const, label: t('recipe.original'), run: () => (original = true) }] : []),
          { id: 'btnDelete', icon: 'trash', label: t('recipe.delete'), danger: true, run: () => void remove() },
        ],
      },
    ]}
  />
{/if}

{#if filing}
  <Sheet title={t('recipe.collections')} onclose={() => (filing = false)}>
    <div class="filing">
      {#if library.collections.length}
        <ul class="collection-list collections">
          {#each library.collections as c (c.id)}
            <li>
              <label class="collection-row">
                <input type="checkbox" class="check" checked={recipe.collectionIds.includes(c.id)} onchange={() => library.toggleCollection(recipe.id, c.id)} />
                <span>{c.name}</span>
              </label>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="t-hint">{t('recipe.collectionsHint')}</p>
      {/if}
      <form
        class="new-collection"
        onsubmit={(e) => {
          e.preventDefault();
          void addCollection();
        }}
      >
        <input class="input" id="newCollection" placeholder={t('recipe.newCollection')} aria-label={t('recipe.collectionName')} enterkeyhint="done" maxlength="60" bind:value={newCollection} />
        <button type="submit" class="btn btn-secondary" disabled={!newCollection.trim()}>{t('recipe.addCollection')}</button>
      </form>
    </div>
  </Sheet>
{/if}

{#if original && recipe.source.text}
  <Sheet title={t('recipe.original')} onclose={() => (original = false)}>
    <pre class="original">{recipe.source.text}</pre>
  </Sheet>
{/if}

{#if viewing}
  <Sheet title={recipe.title} onclose={() => (viewing = null)}>
    <div class="photo-view"><Thumb photoId={viewing} alt={recipe.title} full /></div>
  </Sheet>
{/if}

{#if planning}
  <PlanDayPicker {recipe} servings={base ? servings : null} onclose={() => (planning = false)} />
{/if}

{#if adding}
  <AddGroceries sources={[{ recipe, factor }]} {units} onclose={() => (adding = false)} />
{/if}

<style>
  .recipe-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }
  .recipe-page > .screen-header {
    margin-bottom: calc(-1 * var(--space-2));
  }
  /* A recipe's name is worth reading whole: it wraps rather than trailing off. */
  .title {
    white-space: normal;
    overflow-wrap: anywhere;
    padding-block: var(--space-2);
  }
  /* The photo runs edge to edge on a phone (the container's side padding). */
  .hero {
    display: block;
    width: auto;
    margin-inline: -1.25rem;
    padding: 0;
    border: 0;
    background: none;
    cursor: zoom-in;
    aspect-ratio: 4 / 3;
    max-height: 60dvh;
    overflow: hidden;
  }
  @media (min-width: 640px) {
    .hero {
      margin-inline: 0;
      aspect-ratio: 16 / 10;
      border-radius: var(--corner-lg);
    }
  }
  .gallery {
    list-style: none;
    display: flex;
    gap: var(--space-2);
    overflow-x: auto;
    margin: calc(-1 * var(--space-3)) 0 0;
    padding: 0;
  }
  .gallery-photo {
    display: block;
    width: 72px;
    height: 72px;
    padding: 0;
    border: 1px solid var(--border-faint);
    border-radius: var(--corner-md);
    overflow: hidden;
    background: none;
    cursor: zoom-in;
  }
  .photo-view :global(.thumb) {
    height: auto;
  }
  .photo-view :global(img) {
    height: auto;
    max-height: 75dvh;
    object-fit: contain;
  }
  .recipe-head {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .recipe-head:empty {
    display: none;
  }
  .meta,
  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
    margin: 0;
    color: var(--text-dim);
  }
  .tags {
    gap: var(--space-2);
  }
  .chip-collection {
    color: var(--accent-amber);
  }
  .recipe-actions {
    margin-inline: calc(-1 * var(--space-2));
    padding-block: var(--space-1);
    border-block: 1px solid var(--border-faint);
  }
  .macros {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .macros h2 {
    margin: 0;
  }
  .macros dl {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(4.5rem, 1fr));
    border: 1px solid var(--border-faint);
    border-radius: var(--corner-lg);
    overflow: hidden;
    margin: 0;
  }
  .macro {
    display: flex;
    flex-direction: column-reverse;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-3) var(--space-1);
    min-width: 0;
    box-shadow: -1px 0 0 var(--border-faint);
  }
  .macro dt {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.75rem;
    color: var(--text-dim);
  }
  .macro dd {
    margin: 0;
    color: var(--accent-amber);
    font-size: 1.125rem;
  }
  .macro .unit {
    font-size: 0.75rem;
    color: var(--text-dim);
    margin-left: 1px;
  }
  .panel {
    margin: 0;
  }
  .section-head h2 {
    font-family: var(--font-serif);
    font-size: 1.5rem;
    font-weight: 400;
    font-style: italic;
    color: var(--text-heading);
    margin: 0;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-5);
    margin-bottom: var(--space-5);
  }
  .control {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }
  .group-name {
    margin: var(--space-5) 0 var(--space-3);
  }
  .ingredients {
    list-style: none;
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
  }
  .ingredient {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    min-height: 44px;
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--border-faint);
    color: var(--text-strong);
    line-height: 1.45;
  }
  .ingredient input {
    margin-top: 0.2rem;
    width: 20px;
    height: 20px;
    flex-shrink: 0;
  }
  .ingredient.have {
    color: var(--text-dim);
    text-decoration: line-through;
  }
  .amount {
    color: var(--accent-amber);
    margin-right: 0.4em;
  }
  .note {
    color: var(--text-dim);
  }
  .steps {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    margin: 0;
    padding-left: 1.5rem;
    color: var(--text-strong);
    font-family: var(--font-serif);
    font-size: 1.0625rem;
    line-height: 1.6;
  }
  .steps li::marker {
    font-family: var(--font-mono);
    font-size: 0.875rem;
    color: var(--accent-amber);
  }
  .step-section {
    list-style: none;
    margin: var(--space-2) 0 calc(-1 * var(--space-2)) -1.5rem;
    font-family: var(--font-sans);
  }
  .inline-amount {
    color: var(--text-dim);
    font-family: var(--font-mono);
    font-size: 0.875em;
  }
  .sub-recipe {
    font: inherit;
    color: var(--accent-bright);
    background: none;
    border: 0;
    padding: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .timer {
    color: var(--accent-amber);
    border-bottom: 1px dotted currentColor;
  }
  .notes {
    white-space: pre-line;
    color: var(--text-strong);
    line-height: 1.6;
  }
  .cook-log {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .cook-log li {
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--border-faint);
  }
  .log-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
    color: var(--text-strong);
  }
  .dim {
    color: var(--text-faint);
  }
  .stars {
    color: var(--accent-amber);
    letter-spacing: 0.05em;
  }
  .log-delete {
    margin-left: auto;
    color: var(--text-dim);
  }
  .log-note {
    margin: 0 0 var(--space-2);
    color: var(--text-strong);
    white-space: pre-line;
    line-height: 1.5;
  }
  .source {
    margin: 0;
  }
  .source a {
    color: var(--accent-amber);
  }
  .filing {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .collection-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .collection-list li + li {
    border-top: 1px solid var(--border-faint);
  }
  .collection-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 48px;
    color: var(--text-heading);
    cursor: pointer;
  }
  .collection-row input {
    width: 20px;
    height: 20px;
    flex-shrink: 0;
  }
  .new-collection {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .new-collection .input {
    flex: 1;
    min-width: 0;
  }
  .original {
    margin: 0;
    white-space: pre-wrap;
    font-family: var(--font-mono);
    font-size: 0.8125rem;
    line-height: 1.6;
    color: var(--text-body);
  }
</style>
