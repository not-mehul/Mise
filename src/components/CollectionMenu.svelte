<script lang="ts">
  // A collection's actions, from holding its chip (style.md §8.25): rename it,
  // or delete it with Undo (its recipes stay).
  import { untrack } from 'svelte';
  import type { Collection } from '../domain/recipe';
  import { t } from '../i18n/index.svelte';
  import { library } from '../state/library.svelte';
  import { ui } from '../state/ui.svelte';
  import Modal from './ui/Modal.svelte';
  import MoreMenu from './ui/MoreMenu.svelte';

  let { collection, onclose }: { collection: Collection; onclose: () => void } = $props();
  // Held from the start: a menu row acts after the menu (and this) has gone.
  const { id, name: was } = untrack(() => collection);

  let renaming = $state(false);
  let name = $state('');
  let taken = $state(false);
  let input = $state<HTMLInputElement>();

  function startRename() {
    name = was;
    taken = false;
    renaming = true;
  }

  $effect(() => {
    if (renaming) input?.select();
  });

  async function rename() {
    if (!name.trim()) return;
    if (await library.renameCollection(id, name)) onclose();
    else taken = true;
  }

  async function remove() {
    const undo = await library.removeCollection(id);
    ui.notify(t('data.collectionDeleted', { name: was }), 'info', { label: t('action.undo'), run: () => void undo() });
  }
</script>

{#if renaming}
  <Modal title={t('collection.renameTitle')} {onclose}>
    <form
      class="rename"
      onsubmit={(e) => {
        e.preventDefault();
        void rename();
      }}
    >
      <label class="field">
        <span class="t-field-label">{t('recipe.collectionName')}</span>
        <input class="input" id="collectionName" bind:this={input} bind:value={name} maxlength="60" enterkeyhint="done" autocomplete="off" aria-invalid={taken} oninput={() => (taken = false)} />
        {#if taken}<p class="field-error">{t('collection.taken')}</p>{/if}
      </label>
      <div class="btn-row">
        <button type="button" class="btn btn-muted" onclick={onclose}>{t('action.cancel')}</button>
        <button type="submit" class="btn btn-primary" id="btnRenameCollection" disabled={!name.trim()}>{t('collection.rename')}</button>
      </div>
    </form>
  </Modal>
{:else}
  <MoreMenu
    title={was}
    {onclose}
    groups={[
      {
        rows: [
          { id: 'btnCollectionRename', icon: 'edit', label: t('collection.rename'), run: startRename, next: true },
          { id: 'btnCollectionDelete', icon: 'trash', label: t('recipe.delete'), danger: true, run: () => void remove() },
        ],
      },
    ]}
  />
{/if}

<style>
  .rename {
    display: grid;
    gap: var(--space-5);
  }
</style>
