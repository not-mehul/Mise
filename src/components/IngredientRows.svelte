<script lang="ts">
  // The ingredient list as rows of two boxes, amount and ingredient, so a
  // quantity always has its own place. "As text" shows the same list as one
  // box for pasting. Either way the recipe keeps it as lines of text.
  import { reorder } from 'dusk-dawn';
  import { joinAmount, splitAmount } from '../domain/ingredient';
  import { t } from '../i18n/index.svelte';
  import Icon from './ui/Icon.svelte';

  let { value = $bindable(), invalid = false }: { value: string; invalid?: boolean } = $props();

  interface Row {
    key: number;
    amount: string;
    name: string;
    /** A group heading, "For the sauce:". */
    heading: boolean;
    /** The line it came from, kept word for word while the row is untouched. */
    line: string;
  }

  const HEADING = /^(.{1,60}?):\s*$/;
  let next = 0;
  let mode = $state<'rows' | 'text'>('rows');
  let rows = $state<Row[]>([]);
  /** The text the rows were last read from or written to. */
  let synced = '';

  function toRow(line: string): Row {
    const heading = HEADING.exec(line.trim());
    if (heading && !/\d/.test(heading[1]!)) return { key: next++, amount: '', name: heading[1]!.trim(), heading: true, line };
    const { amount, name } = splitAmount(line);
    return { key: next++, amount, name, heading: false, line };
  }

  function rowLine(row: Row): string {
    if (row.heading) return row.name.trim() ? `${row.name.trim()}:` : '';
    const split = splitAmount(row.line);
    if (row.line && split.amount === row.amount && split.name === row.name) return row.line.trim();
    return joinAmount(row.amount, row.name.replace(/\s*\n\s*/g, ' '));
  }

  // Read the rows again whenever the text changes from outside them
  // (an unsorted line sorted in, or the text box).
  $effect.pre(() => {
    if (value === synced) return;
    synced = value;
    rows = value
      .split('\n')
      .filter((l) => l.trim())
      .map(toRow);
  });

  function write() {
    synced = rows
      .map(rowLine)
      .filter(Boolean)
      .join('\n');
    value = synced;
  }

  async function add(heading = false) {
    rows.push({ key: next++, amount: '', name: '', heading, line: '' });
    const key = rows.at(-1)!.key;
    await Promise.resolve();
    document.getElementById(heading ? `ingName${key}` : `ingAmount${key}`)?.focus();
  }

  /** Enter moves on to the next row's amount (or a new row) rather than breaking the line. */
  function nextOnEnter(e: KeyboardEvent, index: number) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const nextRow = rows[index + 1];
    if (nextRow) document.getElementById(nextRow.heading ? `ingName${nextRow.key}` : `ingAmount${nextRow.key}`)?.focus();
    else void add();
  }

  function remove(index: number) {
    rows.splice(index, 1);
    write();
  }

  let moved = $state('');
  const name = (i: number) => (rows[i]?.heading ? rows[i].name || t('editor.groupName') : rows[i]?.name.trim() || t('editor.ingredientN', { n: i + 1 }));

  /** Drag by the grip, or ↑ ↓ on it (style.md §8.26). */
  function move(from: number, to: number) {
    if (to < 0 || to >= rows.length || from === to) return;
    const [row] = rows.splice(from, 1);
    rows.splice(to, 0, row!);
    write();
    moved = t('editor.moved', { what: name(to), n: to + 1, count: rows.length });
  }
</script>

<div class="field ingredients-field">
  <div class="head">
    <span class="t-field-label" id="ingredientsLabel">{t('editor.ingredients')}</span>
    <div class="segmented small" role="radiogroup" aria-label={t('editor.ingredientsView')}>
      <button type="button" role="radio" id="ingModeRows" aria-checked={mode === 'rows'} onclick={() => (mode = 'rows')}>{t('editor.asList')}</button>
      <button type="button" role="radio" id="ingModeText" aria-checked={mode === 'text'} onclick={() => (mode = 'text')}>{t('editor.asText')}</button>
    </div>
  </div>

  {#if mode === 'rows'}
    {#if rows.length}
      <div class="cols t-field-label" aria-hidden="true"><span></span><span>{t('editor.amount')}</span><span>{t('editor.ingredient')}</span></div>
    {/if}
    <ul class="rows" id="ingredientRows" aria-labelledby="ingredientsLabel" use:reorder={{ onmove: move }}>
      {#each rows as row, i (row.key)}
        <li class:heading={row.heading}>
          <button type="button" class="btn-icon dd-grip" aria-label={t('editor.move', { what: name(i) })} title={t('editor.move', { what: name(i) })}><Icon name="grip" size={18} /></button>
          {#if row.heading}
            <input class="input group" id="ingName{row.key}" aria-label={t('editor.groupName')} placeholder={t('editor.groupPlaceholder')} autocomplete="off" bind:value={row.name} oninput={write} />
          {:else}
            <input class="input amount" id="ingAmount{row.key}" aria-label={t('editor.amountOf', { n: i + 1 })} placeholder={row.line ? '' : '200 g'} autocomplete="off" enterkeyhint="next" bind:value={row.amount} oninput={write} />
            <!-- A one-line box that grows, so a long ingredient wraps instead of hiding its end. -->
            <textarea class="input name" id="ingName{row.key}" rows="1" aria-label={t('editor.ingredientN', { n: i + 1 })} placeholder={t('editor.ingredientPlaceholder')} autocomplete="off" enterkeyhint="next" bind:value={row.name} oninput={write} onkeydown={(e) => nextOnEnter(e, i)}></textarea>
          {/if}
          <button type="button" class="btn-icon" aria-label={t('editor.removeIngredient', { n: i + 1 })} onclick={() => remove(i)}><Icon name="close" size={18} /></button>
        </li>
      {/each}
    </ul>
    <p class="visually-hidden" aria-live="polite">{moved}</p>
    <div class="adders">
      <button type="button" class="btn btn-muted" id="btnAddIngredient" onclick={() => add()}><Icon name="plus" size={16} />{t('editor.addIngredient')}</button>
      <button type="button" class="btn btn-muted" id="btnAddGroup" onclick={() => add(true)}><Icon name="plus" size={16} />{t('editor.addGroup')}</button>
    </div>
  {:else}
    <textarea class="textarea" id="editIngredients" rows="8" aria-labelledby="ingredientsLabel" bind:value aria-invalid={invalid}></textarea>
    <p class="field-hint">{t('editor.ingredientsHint')}</p>
  {/if}
</div>

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    flex-wrap: wrap;
  }
  .segmented.small button {
    min-height: 36px;
  }
  .cols {
    display: grid;
    grid-template-columns: 44px minmax(0, 0.45fr) minmax(0, 1fr) 44px;
    gap: var(--space-1);
    font-size: 0.75rem;
  }
  .rows {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .rows li {
    display: grid;
    grid-template-columns: 44px minmax(0, 0.45fr) minmax(0, 1fr) 44px;
    gap: var(--space-1);
    align-items: center;
    border-radius: var(--corner-md);
  }
  .rows li.heading {
    grid-template-columns: 44px 1fr 44px;
    margin-top: var(--space-2);
  }
  /* With large text there isn't room for amount and name side by side: the
     amount goes above its ingredient. (rem here is the reader's text size.) */
  .ingredients-field {
    container-type: inline-size;
  }
  @container (max-width: 20rem) {
    .cols {
      display: none;
    }
    .rows li:not(.heading) {
      grid-template-columns: 44px minmax(0, 1fr) 44px;
      grid-template-areas: 'grip amount remove' 'grip name remove';
    }
    .rows li:not(.heading) > .dd-grip {
      grid-area: grip;
    }
    .rows li:not(.heading) > .amount {
      grid-area: amount;
    }
    .rows li:not(.heading) > .name {
      grid-area: name;
    }
    .rows li:not(.heading) > :last-child {
      grid-area: remove;
    }
  }
  .rows li:global(.is-dragging) {
    background: var(--modal-bg);
  }
  .dd-grip {
    color: var(--text-faint);
  }
  .input.amount {
    font-family: var(--font-mono);
    color: var(--accent-amber);
  }
  .input.group {
    font-family: var(--font-serif);
    font-style: italic;
  }
  .input {
    min-width: 0;
  }
  textarea.name {
    field-sizing: content;
    min-height: 44px;
    resize: none;
    overflow: hidden;
    line-height: 1.4;
    padding-top: 0.6rem;
    padding-bottom: 0.6rem;
  }
  .rows li {
    align-items: start;
  }
  .adders {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);
  }
  .adders .btn {
    padding: 0 var(--space-3);
  }
</style>
