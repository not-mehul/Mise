// ============================================================
// The recipe library: every recipe and collection, loaded once and
// kept in step with IndexedDB.
// ============================================================

import { db, type Photo, type Tombstone } from '../data/db';
import type { CookEntry } from '../domain/cook';
import { newId } from '../domain/ingredient';
import { tombstones } from './tombstones';
import { draftToRecipe, normaliseRecipe, type Collection, type Recipe, type RecipeDraft } from '../domain/recipe';

export type Status = 'loading' | 'ready' | 'failed';

export interface MergeSummary {
  added: number;
  updated: number;
  unchanged: number;
  /** Deleted here because the other copy deleted them later than they were last changed. */
  removed: number;
}

const byNewest = (a: Recipe, b: Recipe) => b.updatedAt.localeCompare(a.updatedAt);

class Library {
  status = $state<Status>('loading');
  recipes = $state.raw<Recipe[]>([]);
  collections = $state.raw<Collection[]>([]);
  private thumbs = new Map<string, string>();

  async init(): Promise<void> {
    try {
      const [recipes, collections] = await Promise.all([db.recipes.toArray(), db.collections.toArray()]);
      this.recipes = recipes.map(normaliseRecipe).filter((r): r is Recipe => r !== null).sort(byNewest);
      this.collections = collections.sort((a, b) => a.name.localeCompare(b.name));
      this.status = 'ready';
    } catch (err) {
      console.error('Opening the library failed:', err);
      this.status = 'failed';
    }
  }

  get(id: string | null | undefined): Recipe | undefined {
    return id ? this.recipes.find((r) => r.id === id) : undefined;
  }

  /** Saves the editor's draft as a new or updated recipe. */
  async save(draft: RecipeDraft): Promise<Recipe> {
    // Collections named in pasted text that didn't exist yet are made now, not on import,
    // so a draft that is never saved leaves nothing behind.
    if (draft.newCollections?.length) {
      const ids = [...draft.collectionIds];
      for (const name of draft.newCollections) {
        const c = await this.addCollection(name);
        if (c && !ids.includes(c.id)) ids.push(c.id);
      }
      draft = { ...draft, collectionIds: ids, newCollections: [] };
    }
    const existing = this.get(draft.id);
    const recipe = draftToRecipe(draft, existing);
    await db.recipes.put($state.snapshot(recipe) as Recipe);
    for (const id of existing?.photoIds ?? []) if (!recipe.photoIds.includes(id)) await this.dropPhoto(id);
    this.recipes = [recipe, ...this.recipes.filter((r) => r.id !== recipe.id)];
    return recipe;
  }

  /** A change to the recipe, so it counts as newer when a backup is merged in (like setLog). */
  async update(id: string, patch: Partial<Pick<Recipe, 'collectionIds' | 'notes' | 'tags'>>, now = new Date()): Promise<void> {
    const current = this.get(id);
    if (!current) return;
    const next = { ...current, ...patch, updatedAt: now.toISOString() };
    await db.recipes.put($state.snapshot(next) as Recipe);
    this.recipes = this.recipes.map((r) => (r.id === id ? next : r));
  }

  /**
   * Sets a recipe's cook log. It counts as a change to the recipe, so the
   * newer copy wins when a backup is merged in.
   */
  async setLog(id: string, log: CookEntry[], now = new Date()): Promise<void> {
    const current = this.get(id);
    if (!current) return;
    const next: Recipe = { ...current, log: [...log].sort((a, b) => b.at.localeCompare(a.at)), updatedAt: now.toISOString() };
    await db.recipes.put($state.snapshot(next) as Recipe);
    this.recipes = [next, ...this.recipes.filter((r) => r.id !== id)];
  }

  /** Adds a time it was cooked to the recipe's log. */
  async logCook(id: string, entry: Omit<CookEntry, 'at'>, now = new Date()): Promise<void> {
    const current = this.get(id);
    if (!current) return;
    const clean: CookEntry = { at: now.toISOString(), servings: entry.servings, rating: entry.rating, note: entry.note.trim().slice(0, 2000) };
    await this.setLog(id, [clean, ...current.log], now);
  }

  /**
   * Removes a recipe and returns what undoes it. Its photo is kept until
   * `forget` is called, when the undo toast goes away.
   */
  async remove(id: string): Promise<{ undo: () => Promise<void>; forget: () => Promise<void> }> {
    const recipe = this.get(id);
    if (!recipe) return { undo: async () => {}, forget: async () => {} };
    await db.recipes.delete(id);
    // Recorded now, not when the toast goes: the app may be closed, or a sync run, before then.
    await tombstones.add([id]);
    this.recipes = this.recipes.filter((r) => r.id !== id);
    return {
      undo: async () => {
        await tombstones.drop([id]);
        await db.recipes.put(recipe);
        this.recipes = [...this.recipes, recipe].sort(byNewest);
      },
      forget: async () => {
        for (const id of recipe.photoIds) if (!this.recipes.some((r) => r.photoIds.includes(id))) await this.dropPhoto(id);
      },
    };
  }

  // ---------- collections ----------

  async addCollection(name: string): Promise<Collection | null> {
    const clean = name.trim().slice(0, 60);
    if (!clean) return null;
    const found = this.collections.find((c) => c.name.toLowerCase() === clean.toLowerCase());
    if (found) return found;
    const collection: Collection = { id: newId(), name: clean, createdAt: new Date().toISOString() };
    await db.collections.put(collection);
    this.collections = [...this.collections, collection].sort((a, b) => a.name.localeCompare(b.name));
    return collection;
  }

  /**
   * Renames a collection. Refused (false) when the name is empty or another
   * collection has it already, so two never share a name.
   */
  async renameCollection(id: string, name: string, now = new Date()): Promise<boolean> {
    const clean = name.trim().slice(0, 60);
    const current = this.collections.find((c) => c.id === id);
    if (!clean || !current) return false;
    if (this.collections.some((c) => c.id !== id && c.name.toLowerCase() === clean.toLowerCase())) return false;
    if (clean === current.name) return true;
    const next: Collection = { ...current, name: clean, renamedAt: now.toISOString() };
    await db.collections.put(next);
    this.collections = this.collections.map((c) => (c.id === id ? next : c)).sort((a, b) => a.name.localeCompare(b.name));
    return true;
  }

  /** Deletes a collection (its recipes are kept) and returns what puts it back, members and all. */
  async removeCollection(id: string, now = new Date()): Promise<() => Promise<void>> {
    const collection = this.collections.find((c) => c.id === id);
    if (!collection) return async () => {};
    const members = this.recipes.filter((r) => r.collectionIds.includes(id)).map((r) => r.id);
    const stamp = now.toISOString();
    const without = (r: Recipe): Recipe => ({ ...r, collectionIds: r.collectionIds.filter((c) => c !== id), updatedAt: stamp });
    await db.transaction('rw', db.collections, db.recipes, async () => {
      await db.collections.delete(id);
      for (const r of this.recipes.filter((r) => members.includes(r.id))) await db.recipes.put($state.snapshot(without(r)) as Recipe);
    });
    // Recorded, so a synced copy or a backup doesn't bring it back.
    await tombstones.add([id], now);
    this.collections = this.collections.filter((c) => c.id !== id);
    this.recipes = this.recipes.map((r) => (members.includes(r.id) ? without(r) : r));
    return async () => {
      await tombstones.drop([id]);
      const back = (r: Recipe): Recipe => (r.collectionIds.includes(id) ? r : { ...r, collectionIds: [...r.collectionIds, id], updatedAt: new Date().toISOString() });
      await db.transaction('rw', db.collections, db.recipes, async () => {
        await db.collections.put(collection);
        for (const r of this.recipes.filter((r) => members.includes(r.id))) await db.recipes.put($state.snapshot(back(r)) as Recipe);
      });
      if (!this.collections.some((c) => c.id === id)) this.collections = [...this.collections, collection].sort((a, b) => a.name.localeCompare(b.name));
      this.recipes = this.recipes.map((r) => (members.includes(r.id) ? back(r) : r));
    };
  }

  async toggleCollection(recipeId: string, collectionId: string): Promise<void> {
    const r = this.get(recipeId);
    if (!r) return;
    const ids = r.collectionIds.includes(collectionId) ? r.collectionIds.filter((c) => c !== collectionId) : [...r.collectionIds, collectionId];
    await this.update(recipeId, { collectionIds: ids });
  }

  // ---------- photos ----------

  async addPhoto(full: Blob, thumb: Blob): Promise<string> {
    const id = newId();
    await db.photos.put({ id, full, thumb });
    return id;
  }

  async dropPhoto(id: string): Promise<void> {
    await db.photos.delete(id).catch(() => undefined);
    for (const key of [id, `${id}:full`]) {
      const url = this.thumbs.get(key);
      if (url) URL.revokeObjectURL(url);
      this.thumbs.delete(key);
    }
  }

  /** An object URL for a photo's thumbnail (or, with `full`, the large copy), cached for the session. */
  async thumbUrl(id: string, full = false): Promise<string | null> {
    const key = full ? `${id}:full` : id;
    const cached = this.thumbs.get(key);
    if (cached) return cached;
    const photo = await db.photos.get(id).catch(() => undefined);
    if (!photo) return null;
    const url = URL.createObjectURL(full ? photo.full : photo.thumb);
    this.thumbs.set(key, url);
    return url;
  }

  /**
   * Deletes stored photos no recipe uses: left behind when the app was closed while an undo
   * toast was up, or when a merge replaced a recipe's photos. Run at launch, before anything
   * can be imported, and only once the library has loaded (an empty list would mean every photo).
   */
  async sweepPhotos(): Promise<number> {
    if (this.status !== 'ready') return 0;
    const used = new Set(this.recipes.flatMap((r) => r.photoIds));
    const unused = (await db.photos.toCollection().primaryKeys()).filter((id) => !used.has(id));
    if (unused.length) await db.photos.bulkDelete(unused);
    return unused.length;
  }

  async photo(id: string): Promise<Photo | undefined> {
    return db.photos.get(id).catch(() => undefined);
  }

  // ---------- backups ----------

  /**
   * Merges a backup or a synced copy in: new recipes are added and the most recently
   * saved copy of each wins. A recipe deleted on either side after its last change
   * stays deleted (`deleted` = the other copy's deletions; ours are in tombstones).
   */
  async merge(recipes: Recipe[], collections: Collection[], photos: Map<string, Photo>, deleted: Tombstone[] = []): Promise<MergeSummary> {
    const summary: MergeSummary = { added: 0, updated: 0, unchanged: 0, removed: 0 };
    // Collections: one deleted on either side stays deleted, and one with the same name as
    // ours (each phone made its own "Dinner") becomes ours.
    const goneIds = new Set([...deleted.map((d) => d.id), ...collections.filter((c) => tombstones.at(c.id)).map((c) => c.id)]);
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- a working copy for the merge
    const sameAs = new Map<string, string>();
    const added: Collection[] = [];
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- a working copy for the merge
    const renamed = new Map<string, Collection>();
    for (const c of collections) {
      if (goneIds.has(c.id)) continue;
      const ours = this.collections.find((x) => x.id === c.id);
      if (ours) {
        // Renamed on the other phone since: its name wins, unless another of ours has it.
        const clash = this.collections.some((x) => x.id !== c.id && x.name.toLowerCase() === c.name.toLowerCase());
        if ((c.renamedAt ?? '') > (ours.renamedAt ?? '') && c.name !== ours.name && !clash) renamed.set(c.id, { ...ours, name: c.name, renamedAt: c.renamedAt });
        continue;
      }
      const twin = [...this.collections, ...added].find((x) => x.name.toLowerCase() === c.name.toLowerCase());
      if (twin) sameAs.set(c.id, twin.id);
      else added.push(c);
    }
    const kept = this.collections.filter((c) => !goneIds.has(c.id)).map((c) => renamed.get(c.id) ?? c);
    const fix = (r: Recipe): Recipe => {
      const ids = [...new Set(r.collectionIds.map((id) => sameAs.get(id) ?? id))].filter((id) => !goneIds.has(id));
      return ids.length === r.collectionIds.length && ids.every((id, i) => id === r.collectionIds[i]) ? r : { ...r, collectionIds: ids };
    };
    recipes = recipes.map(fix);
    // A working copy for the merge, not reactive state.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const next = new Map(this.recipes.map((r) => [r.id, r]));
    const dropped: string[] = [];
    await db.transaction('rw', db.recipes, db.collections, db.photos, async () => {
      for (const c of added) await db.collections.put(c);
      for (const c of renamed.values()) await db.collections.put(c);
      for (const c of this.collections) if (goneIds.has(c.id)) await db.collections.delete(c.id);
      for (const r of recipes) {
        const gone = tombstones.at(r.id);
        if (gone && gone >= r.updatedAt) continue;
        const current = next.get(r.id);
        if (current && current.updatedAt >= r.updatedAt) {
          summary.unchanged++;
          continue;
        }
        if (current) summary.updated++;
        else summary.added++;
        await db.recipes.put(r);
        next.set(r.id, r);
        for (const id of r.photoIds) {
          const photo = photos.get(id);
          if (photo) await db.photos.put(photo);
        }
      }
      for (const stone of deleted) {
        const current = next.get(stone.id);
        if (!current || current.updatedAt > stone.at) continue;
        await db.recipes.delete(stone.id);
        next.delete(stone.id);
        dropped.push(...current.photoIds);
        summary.removed++;
      }
    });
    await tombstones.merge(deleted);
    this.recipes = [...next.values()].sort(byNewest);
    for (const id of dropped) if (!this.recipes.some((r) => r.photoIds.includes(id))) await this.dropPhoto(id);
    this.collections = [...kept, ...added].sort((a, b) => a.name.localeCompare(b.name));
    return summary;
  }
}

export const library = new Library();
