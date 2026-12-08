<script lang="ts">
  // style.md §8.10: a centred modal, for the "More" menu (§8.24) and short
  // choices that need attention. Back, Escape, the X and a backdrop tap close it;
  // it fades as it goes (dialogOut).
  import { dialogOut } from 'dusk-dawn';
  import type { Snippet } from 'svelte';
  import { t } from '../../i18n/index.svelte';
  import { ui } from '../../state/ui.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    title: string;
    onclose: () => void;
    children: Snippet;
  }

  let { title, onclose, children }: Props = $props();
  let dialog: HTMLDialogElement;
  const uid = $props.id();

  $effect(() => {
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    const release = ui.pushOverlay(onclose);
    return () => {
      release();
      if (dialog.open) dialog.close();
      const now = document.activeElement;
      if (returnTo?.isConnected && (!now || now === document.body || dialog.contains(now))) returnTo.focus();
    };
  });
</script>

<dialog
  bind:this={dialog}
  class="modal-dialog"
  aria-labelledby="{uid}-title"
  out:dialogOut|global
  oncancel={(e) => {
    e.preventDefault();
    onclose();
  }}
  onclick={(e) => {
    if (e.target === dialog) onclose();
  }}
>
  <div class="modal-card">
    <div class="modal-head">
      <div class="modal-head-text"><h2 class="modal-title" id="{uid}-title">{title}</h2></div>
      <button type="button" class="btn-icon" aria-label={t('action.close')} title={t('action.close')} onclick={onclose}><Icon name="close" size={20} /></button>
    </div>
    {@render children()}
  </div>
</dialog>
