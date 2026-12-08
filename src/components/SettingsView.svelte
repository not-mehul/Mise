<script lang="ts">
  import { EGGS, eggsFound } from '../lib/delight';
  import { RestorePreview, Select, Switch, WavyProgress, fitSegments, reveal, type RestoreRow } from 'dusk-dawn';
  import type { BackupData } from '../lib/backup';
  import { BACKUP_EVERY, type BackupEvery, type LanguageSetting, type ThemeSetting } from '../domain/settings';
  import { LOCALES, LOCALE_NAMES, locale, relativeTime, t, type MessageKey } from '../i18n/index.svelte';
  import { volumeKeysAvailable } from '../platform/device';
  import { groceries } from '../state/groceries.svelte';
  import { library } from '../state/library.svelte';
  import { settings } from '../state/settings.svelte';
  import { sync, type SyncResult } from '../state/sync.svelte';
  import { plan } from '../state/plan.svelte';
  import { backupNow, exportAs, importBytes, mergeBackup, readBackup, replaceWithBackup } from '../state/transfer.svelte';
  import { ui } from '../state/ui.svelte';
  import Sheet from './ui/Sheet.svelte';
  import Icon from './ui/Icon.svelte';

  const THEMES: { value: ThemeSetting; key: MessageKey }[] = [
    { value: 'system', key: 'settings.themeSystem' },
    { value: 'dark', key: 'settings.themeDusk' },
    { value: 'light', key: 'settings.themeDawn' },
  ];
  let busy = $state(false);
  /** What the long work is doing, in words under the wavy bar (style.md §8.21). */
  let working = $state('');
  let staple = $state('');
  let staplesOpen = $state(false);

  function addStaple(e: SubmitEvent) {
    e.preventDefault();
    if (!staple.trim()) return;
    groceries.setStaple(staple, true);
    staple = '';
  }

  async function run(task: () => Promise<{ message: string; ok: boolean }>, words = t('data.working')) {
    busy = true;
    working = words;
    try {
      const { message, ok } = await task();
      ui.notify(message, ok ? 'success' : 'error');
    } finally {
      busy = false;
    }
  }

  async function backup() {
    await run(async () => {
      if (!library.recipes.length) return { message: t('data.nothing'), ok: false };
      try {
        return { message: t('data.saved', { path: await backupNow() }), ok: true };
      } catch (err) {
        console.error('Backup failed:', err);
        return { message: t('data.exportFailed'), ok: false };
      }
    }, t('data.backingUp'));
  }

  /** A backup read and shown beside what is here before anything changes (style.md §8.27). */
  let restoring = $state.raw<{ data: BackupData; rows: RestoreRow[]; made?: string } | null>(null);

  async function onImport(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    busy = true;
    working = t('data.reading');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const data = await readBackup(bytes, file.name);
      if (!data) {
        const r = await importBytes(bytes, file.name);
        if (r) ui.notify(r.message, r.ok ? 'success' : 'error');
        return;
      }
      restoring = {
        data,
        made: data.exportedAt ? t('restore.made', { date: new Date(data.exportedAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) }) : undefined,
        rows: [
          { label: t('restore.recipes'), here: library.recipes.length, backup: data.recipes.length },
          { label: t('restore.collections'), here: library.collections.length, backup: data.collections.length },
          { label: t('restore.groceries'), here: groceries.list.length, backup: data.groceries?.length ?? 0 },
          { label: t('restore.plan'), here: plan.list.length, backup: data.plan?.length ?? 0 },
        ],
      };
    } finally {
      busy = false;
    }
  }

  function confirmRestore(mode: 'merge' | 'replace') {
    const data = restoring?.data;
    restoring = null;
    if (!data) return;
    void run(async () => {
      try {
        if (mode === 'replace') {
          await replaceWithBackup(data);
          return { message: t('data.replaced', { count: data.recipes.length }), ok: true };
        }
        const s = await mergeBackup(data);
        return { message: t('data.imported', { added: s.added, updated: s.updated }), ok: true };
      } catch (err) {
        console.error('Restore failed:', err);
        return { message: t('data.importFailed'), ok: false };
      }
    }, t('data.restoring'));
  }

  const EVERY: Record<BackupEvery, MessageKey> = { daily: 'data.everyDaily', weekly: 'data.everyWeekly', monthly: 'data.everyMonthly', off: 'data.everyOff' };

  async function syncing(task: () => Promise<SyncResult>) {
    const result = await task().catch(() => 'failed' as const);
    if (result === 'synced') ui.notify(t('sync.done'), 'success');
    else if (result === 'failed') ui.notify(t('sync.failed'), 'error');
  }

</script>

<div id="viewSettings">
  <h2 class="t-section-label">{t('settings.appearance')}</h2>
  <div class="panel settings-group">
    <div class="settings-row">
      <span class="settings-row-text"><span class="settings-row-title" id="themeLabel">{t('settings.theme')}</span></span>
      <div class="segmented" role="radiogroup" aria-labelledby="themeLabel">
        {#each THEMES as opt (opt.value)}
          <button
            type="button"
            role="radio"
            aria-checked={settings.current.theme === opt.value}
            data-theme-option={opt.value}
            onclick={(e) => void reveal(e.currentTarget, () => settings.update({ theme: opt.value }))}
          >
            {t(opt.key)}
          </button>
        {/each}
      </div>
    </div>
    <label class="settings-row">
      <span class="settings-row-text"><span class="settings-row-title">{t('settings.language')}</span></span>
      <Select
        id="languageSelect"
        value={settings.current.language}
        options={[
          { value: 'system' as LanguageSetting, label: t('settings.languageSystem') },
          ...LOCALES.map((code) => ({ value: code as LanguageSetting, label: LOCALE_NAMES[code] })),
        ]}
        onchange={(language) => settings.update({ language })}
      />
    </label>
    <Switch id="switchHaptics" checked={settings.current.haptics} label={t('settings.haptics')} hint={t('settings.hapticsHint')} onchange={(on) => settings.update({ haptics: on })} />
  </div>
  <p class="t-hint group-hint">{t('settings.themeHint')}</p>

  <h2 class="t-section-label">{t('settings.cooking')}</h2>
  <div class="panel settings-group">
    <Switch id="switchCookAmounts" checked={settings.current.cookAmounts} label={t('settings.cookAmounts')} hint={t('settings.cookAmountsHint')} onchange={(on) => settings.update({ cookAmounts: on })} />
    <Switch id="switchReadAloud" checked={settings.current.readAloud} label={t('settings.readAloud')} hint={t('settings.readAloudHint')} onchange={(on) => settings.update({ readAloud: on })} />
    <Switch id="switchHandsFree" checked={settings.current.handsFree} label={t('settings.handsFree')} hint={t('settings.handsFreeHint')} onchange={(on) => settings.update({ handsFree: on })} />
    <Switch id="switchPrepReminders" checked={settings.current.prepReminders} label={t('settings.prepReminders')} hint={t('settings.prepRemindersHint')} onchange={(on) => settings.update({ prepReminders: on })} />
    {#if volumeKeysAvailable}
      <Switch id="switchVolumeKeys" checked={settings.current.volumeKeys} label={t('settings.volumeKeys')} hint={t('settings.volumeKeysHint')} onchange={(on) => settings.update({ volumeKeys: on })} />
    {/if}
  </div>
  <p class="t-hint group-hint">{t('settings.cookingHint')}</p>

  <h2 class="t-section-label">{t('settings.groceries')}</h2>
  <div class="panel settings-group">
    <Switch id="switchListAwake" checked={settings.current.listAwake} label={t('settings.listAwake')} hint={t('settings.listAwakeHint')} onchange={(on) => settings.update({ listAwake: on })} />
    <button type="button" class="settings-row" id="btnStaples" aria-haspopup="dialog" onclick={() => (staplesOpen = true)}>
      <span class="settings-row-text"><span class="settings-row-title">{t('settings.staples')}</span><span class="settings-row-hint">{t('settings.staplesHint')}</span></span>
      <span class="settings-row-value">{settings.current.staples.length}</span>
      <span class="settings-row-chevron"><Icon name="next" size={18} /></span>
    </button>
  </div>

  <h2 class="t-section-label">{t('data.title')}</h2>
  <div class="panel settings-group">
    <button type="button" class="settings-row" id="btnBackup" disabled={busy} onclick={backup}>
      <span class="settings-row-icon"><Icon name="download" /></span>
      <span class="settings-row-text"><span class="settings-row-title">{t('data.backup')}</span><span class="settings-row-hint">{t('data.lastBackup', { when: settings.current.lastBackupAt ? relativeTime(settings.current.lastBackupAt) : t('data.never') })}</span></span>
    </button>
    <div class="settings-row">
      <span class="settings-row-text"><span class="settings-row-title" id="backupEveryLabel">{t('data.every')}</span></span>
      <div class="segmented full" role="radiogroup" aria-labelledby="backupEveryLabel" use:fitSegments>
        {#each BACKUP_EVERY as every (every)}
          <button type="button" role="radio" aria-checked={settings.current.backupEvery === every} onclick={() => settings.update({ backupEvery: every })}>{t(EVERY[every])}</button>
        {/each}
      </div>
    </div>
    <button type="button" class="settings-row" id="btnExportMd" disabled={busy} onclick={() => run(() => exportAs('markdown'))}>
      <span class="settings-row-icon"><Icon name="fileText" /></span>
      <span class="settings-row-text"><span class="settings-row-title">{t('data.export')}</span></span>
      <span class="settings-row-chevron"><Icon name="next" size={18} /></span>
    </button>
    <label class="settings-row file-row" class:busy>
      <span class="settings-row-icon"><Icon name="upload" /></span>
      <span class="settings-row-text"><span class="settings-row-title">{t('data.importAny')}</span><span class="settings-row-hint">{t('data.importAnyShort')}</span></span>
      <span class="settings-row-chevron"><Icon name="next" size={18} /></span>
      <input type="file" id="importFile" class="visually-hidden" accept=".zip,.json,.paprikarecipes,.paprikarecipe,application/zip,application/json" disabled={busy} onchange={(e) => onImport(e.currentTarget)} />
    </label>
  </div>
  {#if busy}<WavyProgress label={working} />{/if}
  <p class="t-hint group-hint">{t('data.backupHint')} {t('data.auto')}</p>

  <h2 class="t-section-label">{t('sync.title')}</h2>
  <div class="panel settings-group" id="syncPanel">
    {#if settings.current.syncFolder}
      <div class="settings-row">
        <span class="settings-row-icon"><Icon name="folder" /></span>
        <span class="settings-row-text">
          <span class="settings-row-title">{t('sync.folder', { name: settings.current.syncFolder.name || t('sync.unnamed') })}</span>
          <span class="settings-row-hint">{t('sync.last', { when: settings.current.lastSyncAt ? relativeTime(settings.current.lastSyncAt) : t('data.never') })}</span>
        </span>
      </div>
      {#if settings.current.syncFailedAt}
        <!-- Automatic syncs fail quietly; this says so until one succeeds. -->
        <div class="notice" id="syncFailedNotice" role="status">
          <p class="notice-title">{t('sync.lastFailed', { when: relativeTime(settings.current.syncFailedAt) })}</p>
          <p class="notice-detail">{t('sync.lastFailedHint')}</p>
        </div>
      {/if}
      <button type="button" class="settings-row" id="btnSyncNow" disabled={sync.busy} onclick={() => syncing(() => sync.now())}>
        <span class="settings-row-icon"><Icon name="refresh" /></span>
        <span class="settings-row-text"><span class="settings-row-title">{t('sync.now')}</span></span>
      </button>
      <button type="button" class="settings-row" disabled={sync.busy} onclick={() => syncing(() => sync.choose())}>
        <span class="settings-row-icon"><Icon name="folder" /></span>
        <span class="settings-row-text"><span class="settings-row-title">{t('sync.change')}</span></span>
        <span class="settings-row-chevron"><Icon name="next" size={18} /></span>
      </button>
      <button type="button" class="settings-row is-danger" disabled={sync.busy} onclick={() => sync.stop()}>
        <span class="settings-row-icon"><Icon name="close" /></span>
        <span class="settings-row-text"><span class="settings-row-title">{t('sync.stop')}</span></span>
      </button>
    {:else}
      <button type="button" class="settings-row" id="btnSyncChoose" disabled={sync.busy} onclick={() => syncing(() => sync.choose())}>
        <span class="settings-row-icon"><Icon name="folder" /></span>
        <span class="settings-row-text"><span class="settings-row-title">{t('sync.choose')}</span></span>
        <span class="settings-row-chevron"><Icon name="next" size={18} /></span>
      </button>
    {/if}
  </div>
  {#if sync.busy}<WavyProgress label={t('sync.syncing')} />{/if}
  <p class="t-hint group-hint">{t('sync.hint')}</p>

  <h2 class="t-section-label">{t('settings.about')}</h2>
  <div class="panel settings-group">
    <div class="settings-row">
      <span class="settings-row-text"><span class="settings-row-title">Mise</span></span>
      <span class="settings-row-value">{t('settings.version', { version: __APP_VERSION__ })}</span>
    </div>
    <div class="settings-row" id="eggCount">
      <span class="settings-row-text"><span class="settings-row-title">{t('settings.eggsTitle')}</span></span>
      <span class="settings-row-value">{t('settings.eggsValue', { found: eggsFound(), total: EGGS.length })}</span>
    </div>
  </div>
  <p class="t-hint group-hint"><b>{t('settings.privacyTerm')}</b> {t('settings.privacy')}</p>
</div>

{#if staplesOpen}
  <Sheet title={t('settings.staples')} onclose={() => (staplesOpen = false)}>
    <div class="staples-sheet">
      <p class="t-hint">{t('settings.staplesHint')}</p>
      {#if settings.current.staples.length}
        <ul class="chip-row staples" id="staplesList" aria-label={t('settings.staples')}>
          {#each settings.current.staples as s (s)}
            <li><button type="button" class="chip" aria-label={t('settings.removeStaple', { item: s })} onclick={() => groceries.setStaple(s, false)}>{s}<Icon name="close" size={14} /></button></li>
          {/each}
        </ul>
      {/if}
      <form class="staple-form" onsubmit={addStaple}>
        <input class="input" id="stapleInput" maxlength="60" enterkeyhint="done" placeholder={t('settings.addStaple')} aria-label={t('settings.addStaple')} bind:value={staple} />
        <button type="submit" class="btn btn-secondary" disabled={!staple.trim()}>{t('action.add')}</button>
      </form>
    </div>
  </Sheet>
{/if}

{#if restoring}
  <Sheet title={t('restore.title')} onclose={() => (restoring = null)}>
    <RestorePreview
      made={restoring.made}
      rows={restoring.rows}
      {busy}
      labels={{
        what: t('restore.what'),
        here: t('restore.here'),
        backup: t('restore.backup'),
        mode: t('restore.mode'),
        merge: t('restore.merge'),
        replace: t('restore.replace'),
        mergeHint: t('restore.mergeHint'),
        replaceHint: t('restore.replaceHint'),
        cancel: t('action.cancel'),
      }}
      onconfirm={confirmRestore}
      oncancel={() => (restoring = null)}
    />
  </Sheet>
{/if}

<style>
  /* The package's settings groups (style.md §8.17): a label, then a panel of rows. */
  .t-section-label {
    display: block;
    margin: var(--space-6) 0 0;
  }
  .t-section-label:first-child {
    margin-top: 0;
  }
  .group-hint {
    margin: var(--space-2) 0 0;
  }
  .settings-row :global(.select) {
    width: auto;
    min-width: min(12rem, 100%);
  }
  .settings-row > .segmented.full {
    flex: 1 1 100%;
    min-width: 0;
  }
  .settings-row > .segmented:not(.full) {
    max-width: 100%;
    flex-wrap: wrap;
  }
  .file-row {
    position: relative;
    cursor: pointer;
  }
  .file-row.busy {
    opacity: 0.6;
  }
  .settings-row.is-danger,
  .settings-row.is-danger .settings-row-icon {
    color: var(--danger);
  }
  .settings-row.is-danger .settings-row-title {
    color: var(--danger);
  }
  .settings-group :global(.notice) {
    margin: var(--space-2) 0;
  }
  .staples-sheet {
    display: grid;
    gap: var(--space-4);
  }
  .staples {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .staples .chip {
    gap: var(--space-2);
  }
  .staple-form {
    display: flex;
    gap: var(--space-2);
  }
  .staple-form .input {
    flex: 1;
    min-width: 0;
  }
</style>
