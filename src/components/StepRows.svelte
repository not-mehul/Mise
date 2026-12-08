<script lang="ts">
  // The method as numbered rows, one box per step, in the order they're cooked:
  // drag a step by its grip, or ↑ ↓ on the grip, to move it (style.md §8.26).
  // "Text" shows the same steps as one box for pasting. Either way the recipe
  // keeps them as lines of text, with "Section:" lines between.
  import { reorder } from 'dusk-dawn';
  import { t } from '../i18n/index.svelte';
  import Icon from './ui/Icon.svelte';

  let { value = $bindable() }: { value: string } = $props();

  interface Row {
    key: number;
    text: string;
    /** A section of the method, "For the sauce:". */
    heading: boolean;
  }

  const HEADING = /^(.{1,60}?):\s*$/;
  let next = 0;
  let mode = $state<'rows' | 'text'>('rows');
  let rows = $state<Row[]>([]);
  let moved = $state('');
  /** The text the rows were last read from or written to. */
  let synced = '';

  function toRow(line: string): Row {
    const heading = HEADING.exec(line.trim());
    if (heading && !/\d/.test(heading[1]!) && heading[1]!.trim().split(/\s+/).length <= 6) return { key: next++, text: heading[1]!.trim(), heading: true };
    return { key: next++, text: line.trim(), heading: false };
  }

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
      .map((r) => (r.heading ? (r.text.trim() ? `${r.text.trim()}:` : '') : r.text.replace(/\s*\n\s*/g, ' ').trim()))
      .filter(Boolean)
      .join('\n');
    value = synced;
  }

  /** Step numbers, counting steps only (sections aren't numbered). */
  const numbers = $derived.by(() => {
    let n = 0;
    return rows.map((r) => (r.heading ? 0 : ++n));
  });
  const name = (i: number) => (rows[i]?.heading ? rows[i].text || t('editor.sectionName') : t('editor.stepN', { n: numbers[i]! }));

  async function add(heading = false) {
    rows.push({ key: next++, text: '', heading });
    const key = rows.at(-1)!.key;
    await Promise.resolve();
    document.getElementById(`step${key}`)?.focus();
  }

  function remove(index: number) {
    rows.splice(index, 1);
    write();
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= rows.length || from === to) return;
    const [row] = rows.splice(from, 1);
    rows.splice(to, 0, row!);
    write();
    moved = t('editor.moved', { what: name(to), n: to + 1, count: rows.length });
  }

  /** Enter starts the next step rather than breaking the line. */
  function nextOnEnter(e: KeyboardEvent, index: number) {
    if (e.key !== 'Enter' || e.shiftKey) return;
    e.preventDefault();
    const nextRow = rows[index + 1];
    if (nextRow) document.getElementById(`step${nextRow.key}`)?.focus();
    else void add();
  }
</script>

<div class="field steps-field">
  <div class="head">
    <span class="t-field-label" id="stepsLabel">{t('editor.steps')}</span>
    <div class="segmented small" role="radiogroup" aria-label={t('editor.stepsView')}>
      <button type="button" role="radio" id="stepModeRows" aria-checked={mode === 'rows'} onclick={() => (mode = 'rows')}>{t('editor.asList')}</button>
      <button type="button" role="radio" id="stepModeText" aria-checked={mode === 'text'} onclick={() => (mode = 'text')}>{t('editor.asText')}</button>
    </div>
  </div>

  {#if mode === 'rows'}
    <ol class="rows" id="stepRows" aria-labelledby="stepsLabel" use:reorder={{ onmove: move }}>
      {#each rows as row, i (row.key)}
        <li class:heading={row.heading}>
          <button type="button" class="btn-icon dd-grip" aria-label={t('editor.move', { what: name(i) })} title={t('editor.move', { what: name(i) })}><Icon name="grip" size={18} /></button>
          {#if row.heading}
            <input class="input section" id="step{row.key}" aria-label={t('editor.sectionName')} placeholder={t('editor.sectionPlaceholder')} autocomplete="off" bind:value={row.text} oninput={write} />
          {:else}
            <span class="number t-data" aria-hidden="true">{numbers[i]}</span>
            <!-- A box that grows with the step, so nothing hides past its end. -->
            <textarea class="input text" id="step{row.key}" rows="1" aria-label={t('editor.stepN', { n: numbers[i]! })} placeholder={t('editor.stepPlaceholder')} enterkeyhint="next" bind:value={row.text} oninput={write} onkeydown={(e) => nextOnEnter(e, i)}></textarea>
          {/if}
          <button type="button" class="btn-icon" aria-label={t('editor.removeStep', { what: name(i) })} onclick={() => remove(i)}><Icon name="close" size={18} /></button>
        </li>
      {/each}
    </ol>
    <p class="visually-hidden" aria-live="polite">{moved}</p>
    <div class="adders">
      <button type="button" class="btn btn-muted" id="btnAddStep" onclick={() => add()}><Icon name="plus" size={16} />{t('editor.addStep')}</button>
      <button type="button" class="btn btn-muted" id="btnAddSection" onclick={() => add(true)}><Icon name="plus" size={16} />{t('editor.addSection')}</button>
    </div>
    <p class="field-hint">{t('editor.stepsRowsHint')}</p>
  {:else}
    <textarea class="textarea" id="editSteps" rows="8" aria-labelledby="stepsLabel" bind:value></textarea>
    <p class="field-hint">{t('editor.stepsHint')}</p>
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
  .rows {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
  }
  .rows li {
    display: grid;
    grid-template-columns: 44px 1.25rem minmax(0, 1fr) 44px;
    gap: var(--space-1);
    align-items: start;
    border-radius: var(--corner-md);
  }
  /* Lifted under the finger, it covers the rows it passes. */
  .rows li:global(.is-dragging) {
    background: var(--modal-bg);
  }
  .rows li.heading {
    grid-template-columns: 44px minmax(0, 1fr) 44px;
    margin-top: var(--space-2);
  }
  /* With large text the box gets the room; the number stays in its name. */
  .steps-field {
    container-type: inline-size;
  }
  @container (max-width: 20rem) {
    .rows li:not(.heading) {
      grid-template-columns: 44px minmax(0, 1fr) 44px;
    }
    .number {
      display: none;
    }
  }
  .dd-grip {
    color: var(--text-faint);
  }
  .number {
    padding-top: 0.7rem;
    color: var(--accent-amber);
    font-size: 0.875rem;
    text-align: right;
  }
  .input {
    min-width: 0;
  }
  .input.section {
    font-family: var(--font-serif);
    font-style: italic;
  }
  textarea.text {
    field-sizing: content;
    min-height: 44px;
    resize: none;
    overflow: hidden;
    line-height: 1.45;
    padding-top: 0.6rem;
    padding-bottom: 0.6rem;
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
