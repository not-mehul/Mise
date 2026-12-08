<script lang="ts">
  // One form for checking an import, writing a recipe and editing one (style.md §1: single forms for editing).
  import { onDestroy, untrack } from 'svelte';
  import { liftToastAbove } from 'dusk-dawn';
  import { MACROS, type RecipeDraft } from '../domain/recipe';
  import { t, type MessageKey } from '../i18n/index.svelte';
  import { processPhoto } from '../platform/images';
  import { library } from '../state/library.svelte';
  import { ui } from '../state/ui.svelte';
  import IngredientRows from './IngredientRows.svelte';
  import Thumb from './Thumb.svelte';
  import Icon from './ui/Icon.svelte';
  import Sheet from './ui/Sheet.svelte';

  let { draft: initial, mode, owned = [] }: { draft: RecipeDraft; mode: 'check' | 'edit' | 'write'; owned?: string[] } = $props();

  // A working copy; the screen's draft stays as it came in.
  const start = untrack(() => structuredClone($state.snapshot(initial) as RecipeDraft));
  // Drafts kept from before macros existed have none.
  start.nutrition ??= { calories: '', protein: '', carbs: '', fat: '' };
  let draft = $state<RecipeDraft>(structuredClone(start));
  let errors = $state<{ title?: string; content?: string }>({});
  let saving = $state(false);
  let original = $state(false);
  const lines = (text: string) => text.split('\n').filter((l) => l.trim() && !/^#{1,3}\s|:\s*$/.test(l.trim())).length;
  const ingredientCount = $derived(lines(draft.ingredients));
  const stepCount = $derived(lines(draft.steps));
  /**
   * Photos picked here, or brought in by an import, and not yet saved. They
   * are deleted again if the editor is left without saving, however it is left.
   */
  const picked: string[] = untrack(() => [...new Set([...owned, ...(mode === 'check' ? initial.photoIds : [])])]);
  let kept = false;
  onDestroy(() => {
    if (kept) return;
    const left = $state.snapshot(draft) as RecipeDraft;
    // An import, or anything typed, can come back: Undo reopens the editor as it was left.
    const worth = mode === 'check' || JSON.stringify(left) !== JSON.stringify(start);
    const photos = [...picked];
    const drop = () => {
      for (const id of photos) void library.dropPhoto(id);
    };
    if (!worth) return drop();
    ui.notify(t('editor.discarded'), 'info', { label: t('action.undo'), run: () => ui.edit(left, mode, photos), dismissed: drop });
  });
  const heading: Record<typeof mode, MessageKey> = { check: 'editor.check', edit: 'editor.edit', write: 'editor.write' };

  function sort(index: number, to: 'ingredients' | 'steps' | 'notes' | null) {
    const line = draft.unsorted[index]!;
    if (to) draft[to] = draft[to] ? `${draft[to].trimEnd()}\n${line}` : line;
    draft.unsorted = draft.unsorted.filter((_, i) => i !== index);
  }

  async function pickPhotos(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = '';
    for (const file of files) {
      try {
        const { full, thumb } = await processPhoto(file);
        const id = await library.addPhoto(full, thumb);
        picked.push(id);
        draft.photoIds = [...draft.photoIds, id];
      } catch (err) {
        console.warn('Reading the photo failed:', err);
        ui.notify(t('editor.photoFailed'), 'error');
      }
    }
  }

  function makeCover(id: string) {
    draft.photoIds = [id, ...draft.photoIds.filter((p) => p !== id)];
  }

  function removePhoto(id: string) {
    draft.photoIds = draft.photoIds.filter((p) => p !== id);
  }

  function cancel() {
    ui.closeEditor();
  }

  async function save() {
    errors = {};
    if (!draft.title.trim()) errors.title = t('editor.needsName');
    if (!draft.ingredients.trim() && !draft.steps.trim()) errors.content = t('editor.needsContent');
    if (errors.title || errors.content) {
      (document.getElementById(errors.title ? 'editTitle' : 'editIngredients') ?? document.getElementById('btnAddIngredient'))?.focus();
      return;
    }
    saving = true;
    try {
      const recipe = await library.save($state.snapshot(draft) as RecipeDraft);
      kept = true;
      for (const id of picked) if (!recipe.photoIds.includes(id)) await library.dropPhoto(id);
      ui.closeEditor(recipe.id);
    } catch (err) {
      console.error('Saving the recipe failed:', err);
      ui.notify(t('editor.saveFailed'), 'error');
    } finally {
      saving = false;
    }
  }
</script>

<form
  class="editor"
  id="recipeEditor"
  novalidate
  onsubmit={(e) => {
    e.preventDefault();
    void save();
  }}
>
  <!-- A secondary screen (style.md §8.8): back leaves without saving. -->
  <header class="screen-header">
    <button type="button" class="btn-icon screen-header-back" id="btnEditorBack" aria-label={t('action.back')} title={t('action.back')} onclick={cancel}><Icon name="back" size={20} /></button>
    <h1 class="screen-header-title">{t(heading[mode])}</h1>
    {#if draft.source.text && mode !== 'write'}
      <div class="screen-header-actions">
        <button type="button" class="btn-icon" id="btnEditorOriginal" aria-label={t('recipe.original')} title={t('recipe.original')} aria-haspopup="dialog" onclick={() => (original = true)}><Icon name="fileText" size={20} /></button>
      </div>
    {/if}
  </header>
  {#if mode === 'check'}<p class="t-hint check-hint">{t('editor.checkHint')}</p>{/if}

  {#if draft.unsorted.length}
    <section class="notice unsorted" aria-labelledby="unsortedHead">
      <p class="notice-title" id="unsortedHead">{t('editor.unsorted')}</p>
      <p class="notice-detail">{t('editor.unsortedHint')}</p>
      <ul>
        {#each draft.unsorted as line, i (i + line)}
          <li>
            <p class="line">{line}</p>
            <div class="chip-row">
              <button type="button" class="chip" onclick={() => sort(i, 'ingredients')}>{t('editor.toIngredients')}</button>
              <button type="button" class="chip" onclick={() => sort(i, 'steps')}>{t('editor.toSteps')}</button>
              <button type="button" class="chip" onclick={() => sort(i, 'notes')}>{t('editor.toNotes')}</button>
              <button type="button" class="chip" onclick={() => sort(i, null)}>{t('editor.drop')}</button>
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <label class="field">
    <span class="t-field-label">{t('editor.name')}</span>
    <input class="input" id="editTitle" enterkeyhint="next" autocomplete="off" maxlength="160" bind:value={draft.title} aria-invalid={!!errors.title} />
    {#if errors.title}<p class="field-error">{errors.title}</p>{/if}
  </label>

  <div class="numbers">
    <label class="field">
      <span class="t-field-label">{t('editor.servings')}</span>
      <input class="input" id="editServings" inputmode="numeric" enterkeyhint="next" bind:value={draft.servings} />
    </label>
    <label class="field">
      <span class="t-field-label">{t('editor.prep')}</span>
      <input class="input" id="editPrep" inputmode="numeric" enterkeyhint="next" bind:value={draft.prepMinutes} />
    </label>
    <label class="field">
      <span class="t-field-label">{t('editor.cook')}</span>
      <input class="input" id="editCook" inputmode="numeric" enterkeyhint="next" bind:value={draft.cookMinutes} />
    </label>
    <label class="field">
      <span class="t-field-label">{t('editor.total')}</span>
      <input class="input" id="editTotal" inputmode="numeric" enterkeyhint="next" bind:value={draft.totalMinutes} />
    </label>
  </div>

  <div class="field">
    <IngredientRows bind:value={draft.ingredients} invalid={!!errors.content} />
    {#if errors.content}<p class="field-error">{errors.content}</p>{/if}
  </div>

  <label class="field">
    <span class="t-field-label">{t('editor.steps')}</span>
    <textarea class="textarea" id="editSteps" rows="8" bind:value={draft.steps}></textarea>
    <p class="field-hint">{t('editor.stepsHint')}</p>
  </label>

  <details class="more-fields" open={Object.values(start.nutrition).some((v) => String(v).trim())}>
    <summary><span>{t('editor.macros')}</span><Icon name="down" size={18} /></summary>
    <fieldset class="field macros">
    <legend class="visually-hidden">{t('editor.macros')}</legend>
    <div class="numbers">
      {#each MACROS as m (m)}
        <label class="field">
          <span class="t-field-label">{t(`macro.${m}`)} <span class="unit">{m === 'calories' ? t('macro.kcal') : t('macro.g')}</span></span>
          <input class="input" id="editMacro-{m}" inputmode="decimal" enterkeyhint="next" autocomplete="off" bind:value={draft.nutrition[m]} />
        </label>
      {/each}
    </div>
    <p class="field-hint">{t('editor.macrosHint')}</p>
    </fieldset>
  </details>

  <label class="field">
    <span class="t-field-label">{t('editor.tags')}</span>
    <input class="input" id="editTags" enterkeyhint="next" autocomplete="off" bind:value={draft.tags} />
    <p class="field-hint">{t('editor.tagsHint')}</p>
  </label>

  <label class="field">
    <span class="t-field-label">{t('editor.notes')}</span>
    <textarea class="textarea" id="editNotes" rows="3" bind:value={draft.notes}></textarea>
  </label>

  <div class="field">
    <span class="t-field-label">{t('editor.photos')}</span>
    {#if draft.photoIds.length}
      <ul class="photo-list" id="editPhotos">
        {#each draft.photoIds as id, i (id)}
          <li class="photo-item">
            <span class="photo"><Thumb photoId={id} /></span>
            {#if i === 0}
              <span class="chip chip-tag">{t('editor.cover')}</span>
            {:else}
              <button type="button" class="btn btn-muted" onclick={() => makeCover(id)}>{t('editor.makeCover')}</button>
            {/if}
            <button type="button" class="btn btn-muted" aria-label={t('editor.removePhotoN', { n: i + 1 })} onclick={() => removePhoto(id)}>{t('editor.removePhoto')}</button>
          </li>
        {/each}
      </ul>
    {/if}
    <div class="photo-row">
      <label class="btn btn-muted file-btn">
        {draft.photoIds.length ? t('editor.morePhotos') : t('editor.addPhoto')}
        <input type="file" class="visually-hidden" id="editPhoto" accept="image/*" multiple onchange={(e) => void pickPhotos(e.currentTarget)} />
      </label>
    </div>
  </div>

  <!-- Save stays one tap away while the form scrolls (style.md §8.22). -->
  <div class="action-bar" use:liftToastAbove>
    <div class="action-bar-summary">
      <p class="t-data-small summary">
        <span>{t('recipe.ingredientCount', { count: ingredientCount })}</span>
        <span>{t('recipe.stepCount', { count: stepCount })}</span>
      </p>
    </div>
    <button type="button" class="btn btn-muted" onclick={cancel}>{t('action.cancel')}</button>
    <button type="submit" class="btn btn-primary" id="btnSaveRecipe" disabled={saving}>{t('editor.save')}</button>
  </div>
</form>

{#if original && draft.source.text}
  <Sheet title={t('recipe.original')} onclose={() => (original = false)}>
    <pre class="original">{draft.source.text}</pre>
  </Sheet>
{/if}

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }
  .editor > .screen-header {
    margin-bottom: calc(-1 * var(--space-2));
  }
  .check-hint {
    margin: 0;
  }
  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-3);
    margin: 0;
    color: var(--text-dim);
  }
  .more-fields {
    border-block: 1px solid var(--border-faint);
  }
  .more-fields summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: 48px;
    color: var(--text-heading);
    cursor: pointer;
    list-style: none;
  }
  .more-fields summary::-webkit-details-marker {
    display: none;
  }
  .more-fields summary :global(svg) {
    color: var(--text-dim);
    transition: transform var(--spring-spatial-fast-dur) var(--spring-spatial-fast);
  }
  .more-fields[open] summary :global(svg) {
    transform: rotate(180deg);
  }
  .more-fields[open] {
    padding-bottom: var(--space-4);
  }
  .numbers {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: var(--space-4);
  }
  @media (min-width: 640px) {
    .numbers {
      grid-template-columns: repeat(4, 1fr);
    }
  }
  .macros {
    border: 0;
    gap: var(--space-3);
  }
  .macros legend {
    margin-bottom: var(--space-3);
  }
  .unit {
    text-transform: none;
    letter-spacing: 0;
    color: var(--text-faint);
  }
  .textarea {
    line-height: 1.55;
    resize: vertical;
  }
  .unsorted {
    flex-direction: column;
  }
  .unsorted ul {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    margin-top: var(--space-4);
  }
  .unsorted .line {
    color: var(--text-strong);
    margin-bottom: var(--space-2);
  }
  .photo-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .photo-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  .photo-item {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  .photo {
    flex-shrink: 0;
    width: 64px;
    height: 64px;
    border-radius: var(--radius);
    overflow: hidden;
  }
  .file-btn {
    position: relative;
    cursor: pointer;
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
