// ============================================================
// Runs an import: a link or photos → a draft for the review screen.
// A picture found on the page, or every photo that was read, comes along as the
// recipe's photos; the editor drops them again if the recipe isn't saved.
// ============================================================

import { CapacitorHttp } from '@capacitor/core';
import type { Recipe, RecipeDraft } from '../domain/recipe';
import { parseMiseText } from '../import/mise';
import { photosToText } from '../import/photo';
import { parseRecipeText } from '../import/text';
import { importLink, normaliseUrl, type LinkResult } from '../import/web';
import { base64ToBytes } from '../lib/base64';
import { processPhoto } from '../platform/images';
import { recognise } from '../platform/ocr';
import { isNative } from '../platform/output';
import { library } from './library.svelte';

/** A recipe already saved from this link, if there is one. */
export function savedFrom(url: string): Recipe | undefined {
  const key = normaliseUrl(url);
  return library.recipes.find((r) => r.source.url && normaliseUrl(r.source.url) === key);
}

async function download(url: string): Promise<Blob | null> {
  try {
    if (isNative) {
      const res = await CapacitorHttp.get({ url, responseType: 'blob', connectTimeout: 15000, readTimeout: 15000 });
      if (res.status < 200 || res.status >= 300 || typeof res.data !== 'string') return null;
      return new Blob([base64ToBytes(res.data) as BlobPart]);
    }
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    return res.ok ? await res.blob() : null;
  } catch {
    return null;
  }
}

export async function attachPhoto(draft: RecipeDraft, file: Blob | null): Promise<void> {
  if (!file) return;
  try {
    const { full, thumb } = await processPhoto(file);
    draft.photoIds = [...draft.photoIds, await library.addPhoto(full, thumb)];
  } catch (err) {
    // The recipe still imports, without a picture.
    console.warn('Keeping the imported picture failed:', err);
  }
}

/** A picture's link as a full http(s) address: pages often write "/img/x.jpg" or "//cdn…/x.jpg". */
export function pictureUrl(src: string | null, page: string): string | null {
  if (!src) return null;
  try {
    const u = new URL(src.trim(), page);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

export async function fromLink(url: string): Promise<LinkResult> {
  const result = await importLink(url);
  const picture = result.ok ? pictureUrl(result.imageUrl, result.draft.source.url ?? url) : null;
  if (result.ok && picture) await attachPhoto(result.draft, await download(picture));
  return result;
}

export type PhotoResult = { ok: true; draft: RecipeDraft } | { ok: false; reason: 'nothing' | 'failed' };

/** Several photos read as one recipe, in the order they were picked. */
export async function fromPhotos(photos: Blob[]): Promise<PhotoResult> {
  const pages = [];
  try {
    for (const photo of photos) pages.push(await recognise(photo));
  } catch (err) {
    console.warn('Reading the photos failed:', err);
    return { ok: false, reason: 'failed' };
  }
  const text = photosToText(pages);
  if (!text.trim()) return { ok: false, reason: 'nothing' };
  const { draft } = parseRecipeText(text, 'photo');
  // Every page is kept, in the order picked; the first is the cover.
  for (const photo of photos) await attachPhoto(draft, photo);
  return { ok: true, draft };
}

/**
 * Pasted or shared text → a draft. Text in the Mise format (Recipes_Guide.md) is read field by
 * field; anything else by its shape. `from` is the link the text came from (an Instagram caption).
 */
export function fromText(text: string, from: string | null = null): RecipeDraft {
  const kind = from ? 'instagram' : 'text';
  const extra = from ? { url: from } : {};
  const mise = parseMiseText(text, kind, extra);
  if (!mise) return parseRecipeText(text, kind, extra).draft;
  const { draft, collections } = mise;
  for (const name of collections) {
    const found = library.collections.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (found) draft.collectionIds = [...new Set([...draft.collectionIds, found.id])];
    else (draft.newCollections ??= []).push(name);
  }
  return draft;
}
