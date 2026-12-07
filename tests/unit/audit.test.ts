// Regression tests from the December 2026 audit. Each block names the finding it covers.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/data/db';
import { parseIngredient, showIngredient, singular } from '../../src/domain/ingredient';
import { parseLeadingQuantity } from '../../src/domain/quantity';
import { emptyDraft } from '../../src/domain/recipe';
import { findTimers, linkIngredients } from '../../src/domain/steps';
import { voiceCommand } from '../../src/domain/voice';
import { groceryKey } from '../../src/domain/groceries';
import { photosToText } from '../../src/import/photo';
import { library } from '../../src/state/library.svelte';
import { settings } from '../../src/state/settings.svelte';
import { tombstones } from '../../src/state/tombstones';

const seconds = (text: string) => findTimers(text).map((t) => t.seconds);

describe('A1 · timers from fractional durations', () => {
  it('reads "1 1/2 hours" and "1/2 hour" as what they say', () => {
    expect(seconds('Roast for 1 1/2 hours')).toEqual([5400]);
    expect(seconds('Chill for 1/2 hour')).toEqual([1800]);
    expect(seconds('Simmer 3/4 hour')).toEqual([2700]);
  });
  it('reads "1h30" and "1 h 30" as an hour and a half', () => {
    expect(seconds('Cuire 1h30')).toEqual([5400]);
    expect(seconds('Cuire 1 h 30 à 180°C')).toEqual([5400]);
  });
  it('still leaves other numbers alone', () => {
    expect(seconds('Roll 5mm thick')).toEqual([]);
    expect(seconds('Bake 1 h, then 30 g of sugar')).toEqual([3600]);
    expect(seconds('Roast 1 hour 30 minutes')).toEqual([5400]);
  });
});

describe('A2 · US hyphenated mixed numbers', () => {
  it('reads "1-1/2 cups" as one and a half', () => {
    expect(parseLeadingQuantity('1-1/2 cups flour')).toMatchObject({ qty: 1.5, qtyMax: null, rest: 'cups flour' });
    expect(parseIngredient('2-3/4 cups flour')).toMatchObject({ qty: 2.75, unit: 'cup', item: 'flour' });
  });
  it('keeps ranges as ranges', () => {
    expect(parseLeadingQuantity('1-2 cups flour')).toMatchObject({ qty: 1, qtyMax: 2 });
  });
});

describe('A3 · steps name plural ingredients', () => {
  const groups = [{
    name: '',
    items: ['200 g cherries', '10 basil leaves', '100 g olives', '1 bunch chives', '2 anchovies', '1 egg', '2 onions'].map((l, i) => parseIngredient(l, String(i))),
  }];
  const linked = (text: string) => linkIngredients(text, groups);
  it('links -ies, -ves and -es plurals', () => {
    expect(linked('Pit the cherries')).toEqual(['0']);
    expect(linked('Tear over the basil leaves')).toEqual(['1']);
    expect(linked('Chop the olives and chives')).toEqual(['2', '3']);
    expect(linked('Mash the anchovies')).toEqual(['4']);
  });
  it('does not link "egg" to "eggplant"', () => {
    expect(linked('Slice the eggplant')).toEqual([]);
  });
  it('keeps olives and olive as one grocery line', () => {
    expect(singular('olives')).toBe('olive');
    expect(groceryKey('Olives')).toBe(groceryKey('olive'));
  });
});

describe('A4 · unit words follow the scaled amount', () => {
  const amount = (line: string, factor: number) => showIngredient(parseIngredient(line), factor, 'original').amount;
  it('says "cups" for two and "cup" for one', () => {
    expect(amount('1 cup sugar', 2)).toBe('2 cups');
    expect(amount('2 cups sugar', 0.5)).toBe('1 cup');
    expect(amount('1 clove garlic', 3)).toBe('3 cloves');
  });
  it('keeps units written in another language as written', () => {
    expect(amount('1 Esslöffel Öl', 2)).toBe('2 Esslöffel');
  });
});

describe('A5 · photo text keeps short list lines apart', () => {
  it('does not join lower-case ingredient lines', () => {
    const text = photosToText([{ blocks: [{ lines: ['2 eggs', 'salt and pepper', 'olive oil, for frying', '1 cup flour'] }] }]);
    expect(text.split('\n')).toEqual(['2 eggs', 'salt and pepper', 'olive oil, for frying', '1 cup flour']);
  });
  it('still joins a wrapped step', () => {
    expect(photosToText([{ blocks: [{ lines: ['Fry the onion until', 'soft and golden.'] }] }])).toBe('Fry the onion until soft and golden.');
  });
});

describe('A6 · voice commands', () => {
  it('"stop timer" does not start a timer', () => {
    expect(voiceCommand('stop timer')).not.toBe('timer');
    expect(voiceCommand('stop the timer')).not.toBe('timer');
  });
  it('understands "siguiente paso"', () => {
    expect(voiceCommand('siguiente paso')).toBe('next');
  });
});

describe('A7 · a deleted recipe is recorded straight away', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await tombstones.init();
    await library.init();
  });

  it('writes the deletion before the undo toast goes, and Undo takes it back', async () => {
    const r = await library.save({ ...emptyDraft(), title: 'Soup', ingredients: '1 onion', steps: 'Boil.' });
    const { undo } = await library.remove(r.id);
    // The app may be closed, or a sync run, before the toast is dismissed.
    expect(tombstones.at(r.id)).toBeDefined();
    await undo();
    expect(tombstones.at(r.id)).toBeUndefined();
    expect(library.get(r.id)?.title).toBe('Soup');
  });
});

describe('A8 · leaving Mise is not a sync', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await library.init();
    settings.update({ syncFolder: undefined, lastSyncAt: undefined });
  });

  it('does not report "last synced" when the other copy could not be read', async () => {
    const { createSync } = await import('../../src/state/sync.svelte');
    const io = {
      pick: async () => ({ uri: 'content://tree/sync', name: 'Sync' }),
      release: async () => undefined,
      read: async (): Promise<{ data?: string; modified?: number }> => {
        throw new Error('The sync file is too large');
      },
      write: async () => ({ modified: 2 }),
    };
    const s = createSync(io);
    settings.update({ syncFolder: { uri: 'content://tree/sync', name: 'Sync' } });
    expect(await s.now()).toBe('failed');
    expect(await s.push()).toBe('synced');
    expect(settings.current.lastSyncAt).toBeUndefined();
  });
});
