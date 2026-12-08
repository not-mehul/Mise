<script lang="ts" module>
  import type { IconName } from './Icon.svelte';

  export interface MenuTile {
    id?: string;
    icon: IconName;
    label: string;
    run: () => void;
    /** It opens the next dialog in the menu's place: the caller swaps the menu out, so it isn't closed first. */
    next?: boolean;
  }

  export interface MenuRow extends MenuTile {
    value?: string;
    danger?: boolean;
  }

  export interface MenuGroup {
    label?: string;
    tiles?: MenuTile[];
    rows?: MenuRow[];
  }
</script>

<script lang="ts">
  // style.md §8.24: the one "More" menu. Tiles for quick parallel actions, rows
  // for things that open something or change the thing, a destructive row last
  // after a hairline. Choosing closes the menu first, then acts.
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';

  interface Props {
    title: string;
    groups: MenuGroup[];
    onclose: () => void;
  }

  let { title, groups, onclose }: Props = $props();

  function choose({ run, next }: MenuTile) {
    if (next) return run();
    onclose();
    // Act once the modal has let go (and focus is back on the trigger), so a
    // sheet the action opens returns focus there too.
    setTimeout(run, 0);
  }
</script>

<Modal {title} {onclose}>
  <div class="more-menu">
    {#each groups as group, g (g)}
      <section class="menu-group">
        {#if group.label}<h3 class="t-section-label">{group.label}</h3>{/if}
        {#if group.tiles?.length}
          <div class="menu-tiles">
            {#each group.tiles as tile (tile.label)}
              <button type="button" class="menu-tile" id={tile.id} onclick={() => choose(tile)}>
                <Icon name={tile.icon} size={20} />
                <span>{tile.label}</span>
              </button>
            {/each}
          </div>
        {/if}
        {#if group.rows?.length}
          {@const plain = group.rows.filter((r) => !r.danger)}
          {@const danger = group.rows.filter((r) => r.danger)}
          {#each [plain, danger] as list, i (i)}
            {#if list.length}
              <ul class="menu-list">
                {#each list as row (row.label)}
                  <li>
                    <button type="button" class="menu-row" class:is-danger={row.danger} id={row.id} onclick={() => choose(row)}>
                      <Icon name={row.icon} size={20} />
                      <span class="menu-row-text">{row.label}</span>
                      {#if row.value}<span class="menu-row-value">{row.value}</span>{/if}
                      <Icon name="next" size={18} />
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          {/each}
        {/if}
      </section>
    {/each}
  </div>
</Modal>

<style>
  .more-menu {
    display: grid;
    gap: var(--space-5);
  }

  .menu-group {
    display: grid;
    gap: var(--space-3);
  }

  .menu-group h3 {
    margin: 0;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
</style>
