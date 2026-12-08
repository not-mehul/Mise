<script lang="ts">
  import Icon from './ui/Icon.svelte';
  import { matchesSearch, totalTime, type Recipe } from '../domain/recipe';
  import { locale, t } from '../i18n/index.svelte';
  import { cookAgain, cookableWith, haveKeys, sortByLog } from '../domain/pantry';
  import { kitchen } from '../state/kitchen.svelte';
  import { library } from '../state/library.svelte';
  import { settings } from '../state/settings.svelte';
  import { ui } from '../state/ui.svelte';
  import NewRecipe from './NewRecipe.svelte';
  import RecipeCard from './RecipeCard.svelte';
  import RecipeEditor from './RecipeEditor.svelte';
  import RecipePage from './RecipePage.svelte';
  import EmptyState from './ui/EmptyState.svelte';
  import { LoadingIndicator, Select, hold, searchKeys } from 'dusk-dawn';
  import type { Collection } from '../domain/recipe';
  import CollectionMenu from './CollectionMenu.svelte';
  import type { RecipeSort } from '../domain/settings';
  import { hatch } from '../lib/delight';

  type Sort = RecipeSort;
  let query = $state('');
  let collection = $state<string>('');
  // The order is remembered between visits (style.md §14).
  const sort = $derived<Sort>(settings.current.recipeSort);
  const sortOptions = $derived<{ value: Sort; label: string }[]>([
    { value: 'recent', label: t('recipes.sortRecent') },
    { value: 'name', label: t('recipes.sortName') },
    { value: 'time', label: t('recipes.sortTime') },
    { value: 'rating', label: t('recipes.sortRating') },
    { value: 'cooked', label: t('recipes.sortCooked') },
    { value: 'stale', label: t('recipes.sortStale') },
  ]);

  const shown = $derived.by(() => {
    let list = library.recipes.filter((r) => (!collection || r.collectionIds.includes(collection)) && (!query.trim() || matchesSearch(r, query)));
    const collator = new Intl.Collator(locale());
    if (sort === 'name') list = [...list].sort((a, b) => collator.compare(a.title, b.title));
    if (sort === 'time') list = [...list].sort((a, b) => (totalTime(a) ?? 1e9) - (totalTime(b) ?? 1e9));
    if (sort === 'rating' || sort === 'cooked' || sort === 'stale') list = sortByLog(list, sort);
    return list;
  });
  // "What can I cook?": recipes ranked by how few things you'd still need.
  let pantryOpen = $state(false);
  /** The collection whose chip was held: its Rename / Delete menu. */
  let managing = $state<Collection | null>(null);
  // Each hold opens a fresh menu, even over the last one still fading out.
  let held = $state(0);
  let haveText = $state('');
  // What's in the kitchen counts as had, with whatever else you type.
  const have = $derived([...new Set([...kitchen.items.map((k) => k.key), ...haveKeys(haveText)])]);
  const typed = $derived(haveText.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean));

  function keepTyped() {
    kitchen.add(typed);
    haveText = '';
  }

  function clearKitchen() {
    const before = [...kitchen.items];
    kitchen.clear();
    ui.notify(t('kitchen.cleared'), 'info', { label: t('action.undo'), run: () => kitchen.add(before.map((k) => k.item).reverse()) });
  }
  const cookable = $derived(cookableWith(library.recipes, have, settings.current.staples));
  const again = $derived(!query.trim() && !collection && sort === 'recent' && !pantryOpen ? cookAgain(library.recipes) : []);
  const recipe = $derived(ui.screen.kind === 'recipe' ? library.get(ui.screen.id) : undefined);

  // An easter egg: call to the pass, and the kitchen answers.
  let heard = false;
  $effect(() => {
    const said = /^\s*yes,?\s+chef\.?\s*$/i.test(query);
    if (said && !heard) hatch('chef', t('egg.chef'));
    heard = said;
  });

  // A collection that was deleted stops filtering.
  $effect(() => {
    if (collection && !library.collections.some((c) => c.id === collection)) collection = '';
  });

  function open(r: Recipe) {
    ui.openRecipe(r.id);
  }
</script>

<div id="viewRecipes" role="tabpanel" aria-labelledby="tabRecipes">
  {#if ui.screen.kind === 'editor'}
    {#key ui.screen.draft}
      <RecipeEditor draft={ui.screen.draft} mode={ui.screen.mode} owned={ui.screen.owned} />
    {/key}
  {:else if ui.screen.kind === 'recipe' && recipe}
    {#key recipe.id}
      <RecipePage {recipe} />
    {/key}
  {:else if library.status === 'loading'}
    <div class="loading"><LoadingIndicator label={t('status.loading')} /></div>
  {:else if library.status === 'failed'}
    <p class="field-error" role="alert">{t('status.failed')}</p>
  {:else if !library.recipes.length}
    <h2 class="visually-hidden">{t('recipes.label')}</h2>
    <EmptyState title={t('recipes.emptyTitle')} text={t('recipes.emptyBody')}>
      {#snippet icon()}
        <!-- Lucide "chef-hat" -->
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1Z" />
          <path d="M6 17h12" />
        </svg>
      {/snippet}
      <button type="button" class="btn btn-secondary" onclick={() => (ui.newOpen = true)}>{t('recipes.new')}</button>
    </EmptyState>
  {:else}
    <h2 class="visually-hidden">{t('recipes.label')}</h2>

    <div class="list-tools">
      <label class="search-field">
        <Icon name="search" />
        <input
          class="input"
          type="search"
          id="recipeSearch"
          inputmode="search"
          enterkeyhint="search"
          autocomplete="off"
          placeholder={t('recipes.search')}
          aria-label={t('recipes.search')}
          bind:value={query}
          use:searchKeys
        />
      </label>
      <!-- One row of filters: what you can cook now, then the collections (hold one to rename or delete it). -->
      <div class="filters">
        <button type="button" class="chip pantry-chip" id="btnWhatCanICook" aria-pressed={pantryOpen} onclick={() => (pantryOpen = !pantryOpen)}><Icon name="cook" size={16} />{t('pantry.open')}</button>
        {#if library.collections.length}
          <div class="collection-chips" role="radiogroup" aria-label={t('recipes.filter')}>
            <button type="button" class="chip" role="radio" aria-checked={!collection} onclick={() => (collection = '')}>{t('recipes.all')}</button>
            {#each library.collections as c (c.id)}
              <button type="button" class="chip" role="radio" aria-checked={collection === c.id} use:hold={() => ((managing = c), held++)} onclick={() => (collection = c.id)}>{c.name}</button>
            {/each}
          </div>
        {/if}
      </div>
    </div>

    {#if pantryOpen}
      <div class="pantry">
        <section class="kitchen" aria-labelledby="kitchenHead">
          <div class="kitchen-head">
            <h3 class="t-section-label" id="kitchenHead">{t('kitchen.title')}</h3>
            {#if kitchen.items.length}<button type="button" class="btn btn-muted" id="kitchenClear" onclick={clearKitchen}>{t('kitchen.clear')}</button>{/if}
          </div>
          {#if kitchen.items.length}
            <ul class="chip-row" id="kitchenList">
              {#each kitchen.items as k (k.key)}
                <li>
                  <button type="button" class="chip kitchen-chip" aria-label={t('kitchen.remove', { item: k.item })} onclick={() => kitchen.remove([k.key])}>{k.item}<Icon name="close" /></button>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="t-hint">{t('kitchen.empty')}</p>
          {/if}
        </section>
        <label class="field">
          <span class="t-field-label">{kitchen.items.length ? t('pantry.haveMore') : t('pantry.have')}</span>
          <input class="input" id="pantryInput" autocomplete="off" enterkeyhint="search" placeholder={t('pantry.placeholder')} bind:value={haveText} />
          <p class="field-hint">{t('pantry.hint')}</p>
        </label>
        {#if typed.length}
          <button type="button" class="btn btn-secondary" id="kitchenKeep" onclick={keepTyped}>{t('kitchen.keep', { count: typed.length })}</button>
        {/if}
      </div>
    {/if}

    {#if again.length}
      <section class="again" aria-labelledby="againHead">
        <h3 class="t-section-label" id="againHead">{t('recipes.cookAgain')}</h3>
        <div class="chip-row">
          {#each again as r (r.id)}<button type="button" class="chip" onclick={() => open(r)}>{r.title}</button>{/each}
        </div>
      </section>
    {/if}

    {#if !(pantryOpen && have.length)}
      <div class="list-head">
        <!-- What the list holds, or what the search and collection leave of it; the tab carries no count. -->
        <p class="t-hint count" id="recipeCount" aria-live="polite">
          {shown.length === library.recipes.length ? t('recipes.count', { count: library.recipes.length }) : t('recipes.countOf', { shown: shown.length, count: library.recipes.length })}
        </p>
        <div class="sort">
          <span class="t-field-label" id="recipeSortLabel">{t('recipes.sort')}</span>
          <Select id="recipeSort" labelledby="recipeSortLabel" value={sort} options={sortOptions} onchange={(recipeSort) => settings.update({ recipeSort })} />
        </div>
      </div>
    {/if}

    {#if pantryOpen && have.length}
      {#if cookable.length}
        <ul class="recipe-list dd-stagger" id="cookableList">
          {#each cookable as c (c.recipe.id)}
            <li>
              <RecipeCard recipe={c.recipe} onopen={() => open(c.recipe)} />
              <p class="t-hint missing">{c.missing.length ? t('pantry.missing', { count: c.missing.length, items: c.missing.slice(0, 4).join(', ') }) : t('pantry.all')}</p>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="t-hint">{t('pantry.none')}</p>
      {/if}
    {:else if shown.length}
      <ul class="recipe-list dd-stagger" id="recipeList">
        {#each shown as r (r.id)}
          <li><RecipeCard recipe={r} onopen={() => open(r)} /></li>
        {/each}
      </ul>
    {:else}
      <div class="empty-match">
        <p class="empty-title">{t('recipes.noMatch')}</p>
        <p class="empty-text">{t('recipes.noMatchHint')}</p>
        <button type="button" class="btn btn-muted" onclick={() => ((query = ''), (collection = ''))}>{t('recipes.clear')}</button>
      </div>
    {/if}
  {/if}
</div>

<!-- The list's one add (style.md §8.1): the 56px FAB, outside the panel so the tab slide doesn't carry it. -->
{#if ui.screen.kind === 'list' && library.status !== 'loading' && library.status !== 'failed'}
  <button type="button" class="fab" id="btnNewRecipe" aria-label={t('recipes.new')} title={t('recipes.new')} onclick={() => (ui.newOpen = true)}><Icon name="plus" size={22} /></button>
{/if}

{#if ui.newOpen}
  <NewRecipe onclose={() => (ui.newOpen = false)} />
{/if}

{#if managing}
  {#key held}
    <CollectionMenu collection={managing} onclose={() => (managing = null)} />
  {/key}
{/if}

<style>
  .loading {
    display: flex;
    justify-content: center;
    padding: var(--space-6) 0;
  }
  .list-tools {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-bottom: var(--space-5);
  }
  .filters,
  .collection-chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .pantry {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-3);
    margin-bottom: var(--space-5);
  }
  .pantry .field {
    width: 100%;
  }
  .kitchen {
    display: grid;
    gap: var(--space-2);
    width: 100%;
  }
  .kitchen-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .kitchen ul {
    list-style: none;
  }
  .kitchen-chip {
    gap: var(--space-1);
  }
  .kitchen-chip :global(svg) {
    width: 1em;
    height: 1em;
  }
  .again {
    margin-bottom: var(--space-5);
  }
  .again h3 {
    margin-bottom: var(--space-2);
  }
  .missing {
    margin-top: var(--space-1);
  }
  .list-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-4);
    margin-bottom: var(--space-3);
  }
  .count {
    margin: 0;
  }
  .sort {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    max-width: 100%;
  }
  .sort :global(.select) {
    width: auto;
    min-height: 40px;
  }
  .recipe-list {
    list-style: none;
    display: grid;
    gap: var(--space-3);
  }
  @media (min-width: 640px) {
    .recipe-list {
      grid-template-columns: 1fr 1fr;
    }
  }
</style>
