// Folder sync with photos as files of their own (audit H2): two phones over one folder in memory.
import 'fake-indexeddb/auto';
import { unzipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/data/db';
import { emptyDraft } from '../../src/domain/recipe';
import { base64ToBytes, bytesToBase64 } from '../../src/lib/base64';
import { buildBackupZip } from '../../src/lib/backup';
import { groceries } from '../../src/state/groceries.svelte';
import { library } from '../../src/state/library.svelte';
import { plan } from '../../src/state/plan.svelte';
import { settings } from '../../src/state/settings.svelte';
import { createSync, photoFile, SYNC_FILE } from '../../src/state/sync.svelte';
import { tombstones } from '../../src/state/tombstones';

// The page's localStorage, which the unit tests run without.
if (!('localStorage' in globalThis)) {
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    },
  });
}

/** A new phone: empty storage, nothing remembered. */
async function phone() {
  await db.delete();
  await db.open();
  localStorage.clear();
  settings.update({ syncFolder: undefined, lastSyncAt: undefined, syncFailedAt: undefined });
  await tombstones.init();
  await Promise.all([library.init(), groceries.init(), plan.init()]);
}

function folder() {
  const files = new Map<string, { data: string; modified: number }>();
  let clock = 1;
  const writes: string[] = [];
  let fail = false;
  return {
    files,
    writes,
    failNext: () => (fail = true),
    io: {
      pick: async () => ({ uri: 'content://tree/sync', name: 'Sync' }),
      release: async () => undefined,
      read: async ({ file, since }: { file: string; since?: number }) => {
        if (fail) {
          fail = false;
          throw new Error('The sync file is too large');
        }
        const f = files.get(file);
        if (!f) return {};
        return f.modified === since ? { modified: f.modified } : f;
      },
      write: async ({ file, data }: { file: string; data: string }) => {
        writes.push(file);
        files.set(file, { data, modified: ++clock });
        return { modified: clock };
      },
    },
  };
}

const jpeg = (n: number) => new Blob([new Uint8Array([0xff, 0xd8, n])], { type: 'image/jpeg' });

beforeEach(phone);

describe('sync with photos as files', () => {
  it('writes each photo once beside a zip without photos, and the other phone gets them', async () => {
    const f = folder();
    const photoId = await library.addPhoto(jpeg(1), jpeg(2));
    const r = await library.save({ ...emptyDraft(), title: 'Soup', ingredients: '1 onion', steps: 'Boil.', photoIds: [photoId] });

    expect(await createSync(f.io).choose()).toBe('synced');
    expect([...f.files.keys()].sort()).toEqual([photoFile(photoId), photoFile(photoId, true), SYNC_FILE].sort());
    const zip = unzipSync(base64ToBytes(f.files.get(SYNC_FILE)!.data));
    expect(Object.keys(zip)).toEqual(['mise.json']);

    // Another phone.
    await phone();
    expect(await createSync(f.io).choose()).toBe('synced');
    expect(library.get(r.id)?.photoIds).toEqual([photoId]);
    const photo = await library.photo(photoId);
    expect(new Uint8Array(await photo!.full.arrayBuffer())).toEqual(new Uint8Array([0xff, 0xd8, 1]));
    expect(new Uint8Array(await photo!.thumb.arrayBuffer())).toEqual(new Uint8Array([0xff, 0xd8, 2]));
  });

  it('writes nothing when nothing changed, and only the new photo when one is added', async () => {
    const f = folder();
    const s = createSync(f.io);
    const a = await library.addPhoto(jpeg(1), jpeg(1));
    await library.save({ ...emptyDraft(), title: 'A', ingredients: 'x', steps: 'y', photoIds: [a] });
    await s.choose();
    f.writes.length = 0;
    expect(await s.now()).toBe('synced');
    expect(await s.push()).toBe('synced');
    expect(f.writes).toEqual([]);

    const b = await library.addPhoto(jpeg(3), jpeg(3));
    await library.save({ ...emptyDraft(), title: 'B', ingredients: 'x', steps: 'y', photoIds: [b] });
    await s.push();
    expect(f.writes).toEqual([photoFile(b), photoFile(b, true), SYNC_FILE]);
  });

  it('still reads a zip from an older Mise with the photos inside', async () => {
    const f = folder();
    const photo = { id: 'p1', full: jpeg(7), thumb: jpeg(8) };
    const old = await phoneCopy(photo);
    f.files.set(SYNC_FILE, { data: bytesToBase64(old.bytes), modified: 1 });
    await createSync(f.io).choose();
    expect(library.get(old.id)?.photoIds).toEqual(['p1']);
    expect(await library.photo('p1')).toBeTruthy();
    // …and from then on keeps it as a file of its own.
    expect(f.files.has(photoFile('p1'))).toBe(true);
  });

  it('drops a photo whose file never arrived, as a backup drops one missing from its zip', async () => {
    const f = folder();
    const photoId = await library.addPhoto(jpeg(1), jpeg(1));
    const r = await library.save({ ...emptyDraft(), title: 'Soup', ingredients: 'x', steps: 'y', photoIds: [photoId] });
    await createSync(f.io).choose();
    f.files.delete(photoFile(photoId));
    await phone();
    await createSync(f.io).choose();
    expect(library.get(r.id)?.photoIds).toEqual([]);
  });

  it('says a sync failed until one succeeds', async () => {
    const f = folder();
    const s = createSync(f.io);
    await s.choose();
    f.failNext();
    expect(await s.now()).toBe('failed');
    expect(settings.current.syncFailedAt).toBeDefined();
    expect(await s.now()).toBe('synced');
    expect(settings.current.syncFailedAt).toBeUndefined();
  });
});

/** A sync zip as Mise 1.0.3 wrote it: every photo inside. */
async function phoneCopy(photo: { id: string; full: Blob; thumb: Blob }) {
  const { draftToRecipe } = await import('../../src/domain/recipe');
  const recipe = draftToRecipe({ ...emptyDraft(), title: 'Old', ingredients: 'x', steps: 'y', photoIds: [photo.id] }, undefined);
  return { id: recipe.id, bytes: await buildBackupZip([recipe], [], [photo]) };
}
