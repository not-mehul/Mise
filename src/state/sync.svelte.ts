// ============================================================
// Sync through a folder: Mise keeps its data in one file in a folder the
// person picks (mise-sync.zip), and each photo once in a file of its own
// beside it (mise-photo-<id>.jpg), and a sync app (Syncthing, Drive,
// Nextcloud) keeps that folder the same across phones. On launch and on
// return Mise merges the file in (the newest copy of each recipe wins, and
// deletions stay deleted), then writes its copy back if it changed; it
// writes again when it is left, if anything changed.
//
// Photos are kept out of the zip so the file stays small however many
// photos there are: a zip of every photo outgrew what the phone can pass
// to the page in one piece. Older versions of Mise, which expect photos in
// the zip, still read it; they just don't get the photos of new recipes.
// ============================================================

import { base64ToBytes, bytesToBase64 } from '../lib/base64';
import type { BackupData } from '../lib/backup';
import { FolderSync, type SyncFolderIO } from '../platform/folder';
import { library } from './library.svelte';
import { settings } from './settings.svelte';
import { tombstones } from './tombstones';
import { mergeBackup, syncCopy } from './transfer.svelte';

export const SYNC_FILE = 'mise-sync.zip';

/** The file a photo is kept in, in the sync folder. */
export const photoFile = (id: string, thumb = false) => `mise-photo-${id}${thumb ? '.thumb' : ''}.jpg`;
/** Only ids that are safe as file names are synced as files; any other photo stays on this phone. */
const SAFE_ID = /^[\w-]{1,80}$/;
/** Which photos this phone knows are in the folder, for the folder it was told. */
const PHOTOS_KEY = 'mise.syncPhotos';

export type SyncResult = 'off' | 'synced' | 'failed';

class SyncState {
  busy = $state(false);
  /** When the file last changed, as this phone last saw it: unchanged files aren't read again. */
  private seen: number | undefined;
  /** What this phone last wrote, so an unchanged copy isn't written again. */
  private written: string | undefined;
  private running: Promise<SyncResult> | null = null;

  constructor(private io: SyncFolderIO = FolderSync) {}

  get on(): boolean {
    return !!settings.current.syncFolder;
  }

  /** Reads and merges the folder's copy, then writes this one back. One sync at a time. */
  now(): Promise<SyncResult> {
    this.running ??= this.run(true).finally(() => (this.running = null));
    return this.running;
  }

  /** Writes this phone's copy, when Mise is left. Waits for a sync already running instead. */
  push(): Promise<SyncResult> {
    this.running ??= this.run(false).finally(() => (this.running = null));
    return this.running;
  }

  private async run(read: boolean): Promise<SyncResult> {
    const folder = settings.current.syncFolder;
    if (!folder) return 'off';
    this.busy = true;
    try {
      // Whether the folder's copy differs from what this phone last wrote: if so, it is written again.
      let stale = !read && this.seen === undefined;
      if (read) {
        const theirs = await this.io.read({ uri: folder.uri, file: SYNC_FILE, since: this.seen });
        stale = !theirs.modified || theirs.modified !== this.seen;
        if (theirs.data) {
          const { parseBackup } = await import('../lib/backup');
          const data = await parseBackup(base64ToBytes(theirs.data), { keepMissing: true });
          await this.fetchPhotos(folder.uri, data);
          await mergeBackup(data);
        }
      }
      const mine = await syncCopy();
      if (stale || mine.key !== this.written) {
        // Photos first: a copy that names a photo must find its file there.
        await this.writePhotos(folder.uri, mine.photoIds);
        const { modified } = await this.io.write({ uri: folder.uri, file: SYNC_FILE, data: bytesToBase64(await mine.bytes()) });
        this.seen = modified || undefined;
        this.written = mine.key;
      }
      // Only a run that read the other phones' copy counts as synced; leaving Mise only writes.
      if (read) settings.update({ lastSyncAt: new Date().toISOString(), syncFailedAt: undefined });
      return 'synced';
    } catch (err) {
      console.error('Sync failed:', err);
      settings.update({ syncFailedAt: new Date().toISOString() });
      return 'failed';
    } finally {
      this.busy = false;
    }
  }

  /**
   * Reads, from their files, the photos of recipes the merge will take that aren't on this phone.
   * A photo with no file is dropped from its recipe, as a backup drops one missing from its zip.
   */
  private async fetchPhotos(uri: string, data: BackupData): Promise<void> {
    const known = this.known(uri);
    for (const r of data.recipes) {
      const here = library.get(r.id);
      const gone = tombstones.at(r.id);
      if ((here && here.updatedAt >= r.updatedAt) || (gone && gone >= r.updatedAt)) continue;
      const keep: string[] = [];
      for (const id of r.photoIds) {
        if (data.photos.has(id) || (await library.photo(id))) {
          keep.push(id);
          continue;
        }
        if (!SAFE_ID.test(id)) continue;
        const full = await this.io.read({ uri, file: photoFile(id) });
        if (!full.data) continue;
        const thumb = await this.io.read({ uri, file: photoFile(id, true) });
        const blob = (b64: string) => new Blob([base64ToBytes(b64) as BlobPart], { type: 'image/jpeg' });
        data.photos.set(id, { id, full: blob(full.data), thumb: blob(thumb.data ?? full.data) });
        known.add(id);
        keep.push(id);
      }
      r.photoIds = keep;
      r.photoId = keep[0] ?? null;
    }
    this.remember(uri, known);
  }

  /** Writes each photo the folder doesn't have yet, once; a photo never changes under its id. */
  private async writePhotos(uri: string, ids: string[]): Promise<void> {
    const known = this.known(uri);
    try {
      for (const id of ids) {
        if (known.has(id) || !SAFE_ID.test(id)) continue;
        const photo = await library.photo(id);
        if (!photo) continue;
        await this.io.write({ uri, file: photoFile(id), data: bytesToBase64(new Uint8Array(await photo.full.arrayBuffer())) });
        await this.io.write({ uri, file: photoFile(id, true), data: bytesToBase64(new Uint8Array(await photo.thumb.arrayBuffer())) });
        known.add(id);
      }
    } finally {
      this.remember(uri, known);
    }
  }

  private known(uri: string): Set<string> {
    try {
      const v = JSON.parse(localStorage.getItem(PHOTOS_KEY) ?? 'null') as { uri?: unknown; ids?: unknown } | null;
      return v?.uri === uri && Array.isArray(v.ids) ? new Set(v.ids.filter((x): x is string => typeof x === 'string')) : new Set();
    } catch {
      return new Set();
    }
  }

  private remember(uri: string, ids: Set<string>): void {
    try {
      localStorage.setItem(PHOTOS_KEY, JSON.stringify({ uri, ids: [...ids] }));
    } catch {
      // Private mode: photos are written again next time, which is harmless.
    }
  }

  /** Opens the folder picker; syncs straight away into the folder chosen. */
  async choose(): Promise<SyncResult> {
    const picked = await this.io.pick();
    if (!picked.uri) return 'off';
    const old = settings.current.syncFolder;
    if (old && old.uri !== picked.uri) await this.io.release({ uri: old.uri }).catch(() => undefined);
    this.seen = undefined;
    this.written = undefined;
    settings.update({ syncFolder: { uri: picked.uri, name: picked.name ?? '' }, syncFailedAt: undefined });
    return this.now();
  }

  /** Stops syncing. The files stay in the folder. */
  async stop(): Promise<void> {
    const old = settings.current.syncFolder;
    settings.update({ syncFolder: undefined, lastSyncAt: undefined, syncFailedAt: undefined });
    this.seen = undefined;
    this.written = undefined;
    if (old) await this.io.release({ uri: old.uri }).catch(() => undefined);
  }
}

export const sync = new SyncState();
/** For tests: a sync over a folder in memory. */
export const createSync = (io: SyncFolderIO) => new SyncState(io);
