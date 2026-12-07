<script lang="ts">
  import { EGGS, eggsFound } from '../lib/delight';
  import { RestorePreview, Select, Switch, WavyProgress, fitSegments, reveal, type RestoreRow } from 'dusk-dawn';
  import type { BackupData } from '../lib/backup';
  import { BACKUP_EVERY, type BackupEvery, type LanguageSetting, type ThemeSetting } from '../domain/settings';
  import { LOCALES, LOCALE_NAMES, locale, relativeTime, t, type MessageKey } from '../i18n/index.svelte';
  import { volumeKeysAvailable } from '../platform/device';
  import { isNative } from '../platform/output';
  import { voiceAvailable } from '../platform/voice';
  import { groceries } from '../state/groceries.svelte';
  import { library } from '../state/library.svelte';
  import { settings } from '../state/settings.svelte';
  import { sync, type SyncResult } from '../state/sync.svelte';
  import { plan } from '../state/plan.svelte';
  import { backupNow, exportAs, importBytes, mergeBackup, readBackup, replaceWithBackup } from '../state/transfer.svelte';
  import { ui } from '../state/ui.svelte';
  import Sheet from './ui/Sheet.svelte';

  const THEMES: { value: ThemeSetting; key: MessageKey }[] = [
    { value: 'system', key: 'settings.themeSystem' },
    { value: 'dark', key: 'settings.themeDusk' },
    { value: 'light', key: 'settings.themeDawn' },
  ];
  let busy = $state(false);
  /** What the long work is doing, in words under the wavy bar (style.md §8.21). */
  let working = $state('');
  let staple = $state('');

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
    if (!isNative) return run(() => exportAs('backup'), t('data.backingUp'));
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

  async function removeCollection(id: string, name: string) {
    const undo = await library.removeCollection(id);
    ui.notify(t('data.collectionDeleted', { name }), 'info', { label: t('action.undo'), run: () => void undo() });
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
  </div>
  <p class="t-hint group-hint">{t('settings.themeHint')}</p>
  <div class="panel">
    <div class="switches">
      <Switch id="switchHaptics" checked={settings.current.haptics} label={t('settings.haptics')} hint={t('settings.hapticsHint')} onchange={(on) => settings.update({ haptics: on })} />
    </div>
  </div>

  <h2 class="t-section-label">{t('settings.cooking')}</h2>
  <div class="panel">
    <div class="switches">
      <Switch id="switchReadAloud" checked={settings.current.readAloud} label={t('settings.readAloud')} hint={t('settings.readAloudHint')} onchange={(on) => settings.update({ readAloud: on })} />
      {#if voiceAvailable}
        <Switch id="switchHandsFree" checked={settings.current.handsFree} label={t('settings.handsFree')} hint={t('settings.handsFreeHint')} onchange={(on) => settings.update({ handsFree: on })} />
      {/if}
      {#if isNative}
        <Switch id="switchPrepReminders" checked={settings.current.prepReminders} label={t('settings.prepReminders')} hint={t('settings.prepRemindersHint')} onchange={(on) => settings.update({ prepReminders: on })} />
      {/if}
      {#if volumeKeysAvailable}
        <Switch id="switchVolumeKeys" checked={settings.current.volumeKeys} label={t('settings.volumeKeys')} hint={t('settings.volumeKeysHint')} onchange={(on) => settings.update({ volumeKeys: on })} />
      {/if}
    </div>
    <p class="t-hint">{t('settings.cookingHint')}</p>
  </div>

  <h2 class="t-section-label">{t('settings.groceries')}</h2>
  <div class="panel">
    <div class="switches">
      <Switch id="switchListAwake" checked={settings.current.listAwake} label={t('settings.listAwake')} hint={t('settings.listAwakeHint')} onchange={(on) => settings.update({ listAwake: on })} />
    </div>
    <span class="t-field-label" id="staplesLabel">{t('settings.staples')}</span>
    <p class="field-hint">{t('settings.staplesHint')}</p>
    {#if settings.current.staples.length}
      <ul class="chip-row staples" id="staplesList" aria-labelledby="staplesLabel">
        {#each settings.current.staples as s (s)}
          <li><button type="button" class="chip" aria-label={t('settings.removeStaple', { item: s })} onclick={() => groceries.setStaple(s, false)}>{s} ×</button></li>
        {/each}
      </ul>
    {/if}
    <form class="staple-form" onsubmit={addStaple}>
      <input class="input" id="stapleInput" maxlength="60" enterkeyhint="done" placeholder={t('settings.addStaple')} aria-label={t('settings.addStaple')} bind:value={staple} />
      <button type="submit" class="btn btn-muted" disabled={!staple.trim()}>{t('action.add')}</button>
    </form>
  </div>

  <h2 class="t-section-label">{t('data.collections')}</h2>
  <div class="panel">
    {#if library.collections.length}
      <ul class="collections">
        {#each library.collections as c (c.id)}
          <li>
            <span>{c.name}</span>
            <button type="button" class="btn btn-muted" aria-label={t('data.deleteCollection', { name: c.name })} onclick={() => removeCollection(c.id, c.name)}>{t('recipe.delete')}</button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="t-hint">{t('data.collectionsEmpty')}</p>
    {/if}
  </div>

  <h2 class="t-section-label">{t('data.title')}</h2>
  <div class="panel">
    <div class="data-actions">
      <button type="button" class="btn btn-secondary" id="btnBackup" disabled={busy} onclick={backup}>{t('data.backup')}</button>
      <button type="button" class="btn btn-muted" id="btnExportMd" disabled={busy} onclick={() => run(() => exportAs('markdown'))}>{t('data.export')}</button>
    </div>
    <p class="t-hint">{t('data.backupHint')}</p>
    {#if busy}<WavyProgress label={working} />{/if}
    {#if isNative}
      <div class="field">
        <span class="t-field-label" id="backupEveryLabel">{t('data.every')}</span>
        <div class="segmented full" role="radiogroup" aria-labelledby="backupEveryLabel" use:fitSegments>
          {#each BACKUP_EVERY as every (every)}
            <button type="button" role="radio" aria-checked={settings.current.backupEvery === every} onclick={() => settings.update({ backupEvery: every })}>{t(EVERY[every])}</button>
          {/each}
        </div>
      </div>
      <p class="t-hint">{t('data.auto')}</p>
      <p class="t-hint">{t('data.lastBackup', { when: settings.current.lastBackupAt ? relativeTime(settings.current.lastBackupAt) : t('data.never') })}</p>
    {/if}
    <label class="btn btn-muted file-btn" class:busy>
      {t('data.importAny')}
      <input type="file" id="importFile" class="visually-hidden" accept=".zip,.json,.paprikarecipes,.paprikarecipe,application/zip,application/json" disabled={busy} onchange={(e) => onImport(e.currentTarget)} />
    </label>
    <p class="t-hint">{t('data.importAnyHint')}</p>
  </div>

  {#if isNative}
    <h2 class="t-section-label">{t('sync.title')}</h2>
    <div class="panel" id="syncPanel">
      {#if settings.current.syncFolder}
        <p class="t-body-small">{t('sync.folder', { name: settings.current.syncFolder.name || t('sync.unnamed') })}</p>
        <p class="t-hint">{t('sync.last', { when: settings.current.lastSyncAt ? relativeTime(settings.current.lastSyncAt) : t('data.never') })}</p>
        {#if settings.current.syncFailedAt}
          <!-- Automatic syncs fail quietly; this says so until one succeeds. -->
          <div class="notice" id="syncFailedNotice" role="status">
            <p class="notice-title">{t('sync.lastFailed', { when: relativeTime(settings.current.syncFailedAt) })}</p>
            <p class="notice-detail">{t('sync.lastFailedHint')}</p>
          </div>
        {/if}
        <div class="data-actions">
          <button type="button" class="btn btn-secondary" id="btnSyncNow" disabled={sync.busy} onclick={() => syncing(() => sync.now())}>{t('sync.now')}</button>
          <button type="button" class="btn btn-muted" disabled={sync.busy} onclick={() => syncing(() => sync.choose())}>{t('sync.change')}</button>
          <button type="button" class="btn btn-muted" disabled={sync.busy} onclick={() => sync.stop()}>{t('sync.stop')}</button>
        </div>
      {:else}
        <button type="button" class="btn btn-secondary" id="btnSyncChoose" disabled={sync.busy} onclick={() => syncing(() => sync.choose())}>{t('sync.choose')}</button>
      {/if}
      {#if sync.busy}<WavyProgress label={t('sync.syncing')} />{/if}
      <p class="t-hint">{t('sync.hint')}</p>
    </div>
  {/if}

  <h2 class="t-section-label">{t('settings.about')}</h2>
  <div class="panel">
    <p class="t-hint">Mise · {t('settings.version', { version: __APP_VERSION__ })}</p>
    <p class="t-hint" id="eggCount">{t('settings.eggs', { found: eggsFound(), total: EGGS.length })}</p>
    <p class="t-hint"><b>{t('settings.privacyTerm')}</b> {t('settings.privacy')}</p>
  </div>
</div>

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
  /* The package's settings groups (style.md §8.17): a label, then a panel. */
  .t-section-label {
    display: block;
    margin: var(--space-5) 0 0;
  }
  .t-section-label:first-child {
    margin-top: 0;
  }
  .t-section-label + .panel {
    margin-top: var(--space-3);
  }
  .group-hint {
    margin-top: calc(var(--space-3) - 1.25rem);
  }
  .settings-row > .segmented {
    max-width: 100%;
  }
  .settings-row :global(.select) {
    width: auto;
    min-width: min(12rem, 100%);
  }
  .t-hint {
    margin-bottom: 0.75rem;
  }
  /* Equal-width buttons that share the row, never bunched at the left. */
  .data-actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .data-actions .btn,
  .panel > .file-btn,
  #btnSyncChoose {
    width: 100%;
    white-space: normal;
    text-align: center;
  }
  .file-btn {
    position: relative;
    cursor: pointer;
    margin: var(--space-3) 0;
  }
  .file-btn.busy {
    opacity: 0.6;
  }
  .collections {
    list-style: none;
  }
  .switches {
    margin-bottom: var(--space-3);
  }
  .staples {
    list-style: none;
    margin: var(--space-3) 0;
  }
  .staple-form {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }
  .collections li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: 52px;
    border-bottom: 1px solid var(--border-faint);
    color: var(--text-strong);
  }
</style>
