// Regression tests from the December 2026 audit. Each block names the finding it covers.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/data/db';
import { parseIngredient, showIngredient, singular } from '../../src/domain/ingredient';
import { formatQuantity, parseLeadingQuantity } from '../../src/domain/quantity';
import { draftToRecipe, emptyDraft, macroValue } from '../../src/domain/recipe';
import { findTimers, linkIngredients } from '../../src/domain/steps';
import { voiceCommand } from '../../src/domain/voice';
import { aisleFor, groceryKey } from '../../src/domain/groceries';
import { photosToText } from '../../src/import/photo';
import { library } from '../../src/state/library.svelte';
import { settings } from '../../src/state/settings.svelte';
import { tombstones } from '../../src/state/tombstones';
import { groceries } from '../../src/state/groceries.svelte';
import { plan } from '../../src/state/plan.svelte';
import { convertTemperatures } from '../../src/domain/units';
import { pictureUrl } from '../../src/state/importer';
import { recipeToMarkdown } from '../../src/lib/markdown';
import { parseMiseText } from '../../src/import/mise';
import { draftFromPaprika } from '../../src/import/files';
import { isoMinutes } from '../../src/import/schema';
import { prepAhead, remindAt } from '../../src/domain/prep';
import { findUrl } from '../../src/import/web';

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

// ---------- low-severity parsing fixes ----------


describe('L1 · thousands and tiny amounts', () => {
  it('reads "1,000 g" and "1.500 ml" as thousands', () => {
    expect(parseIngredient('1,000 g flour')).toMatchObject({ qty: 1000, unit: 'g' });
    expect(parseIngredient('1.500 ml Wasser')).toMatchObject({ qty: 1500, unit: 'ml' });
  });
  it('keeps decimal commas as decimals', () => {
    expect(parseIngredient('1,5 kg Mehl')).toMatchObject({ qty: 1.5, unit: 'kg' });
    expect(parseIngredient('2,5 g Salz')).toMatchObject({ qty: 2.5, unit: 'g' });
  });
  it('reads "1,234 kcal" as 1234', () => {
    expect(macroValue('1,234 kcal')).toBe(1234);
    expect(macroValue('32,5 g')).toBe(32.5);
  });
  it('never shows "0 g"', () => {
    expect(formatQuantity(0.03, 'decimal')).toBe('<0.1');
  });
});

describe('L2 · tin and packet sizes', () => {
  it('reads the container as the unit and the size as a note', () => {
    expect(parseIngredient('1 (14 oz) can diced tomatoes')).toMatchObject({ qty: 1, unit: 'can', item: 'diced tomatoes', note: '14 oz' });
    expect(parseIngredient('2 x 400g tins chickpeas')).toMatchObject({ qty: 2, unit: 'can', item: 'chickpeas', note: '400g' });
  });
  it('files canned tomatoes in the pantry', () => {
    const ing = parseIngredient('1 (14 oz) can tomatoes');
    expect(aisleFor(ing.item, {}, ing.unit)).toBe('pantry');
  });
  it('leaves other brackets as notes', () => {
    expect(parseIngredient('2 (5 oz) chicken breasts')).toMatchObject({ qty: 2, item: 'chicken breasts', note: '5 oz' });
  });
});

describe('L3 · only weigh what the item is', () => {
  const metric = (line: string) => showIngredient(parseIngredient(line), 1, 'metric').amount;
  it('weighs flour, sugar and parmesan', () => {
    expect(metric('1 cup plain flour')).toBe('125 g');
    expect(metric('1 cup brown sugar')).toBe('220 g');
    expect(metric('1 cup grated parmesan cheese')).toBe('99 g');
  });
  it('leaves liquids and vegetables named after them as volumes', () => {
    expect(metric('1 cup buttermilk')).toBe('235 ml');
    expect(metric('½ cup rice vinegar')).toBe('120 ml');
    expect(metric('1 cup sugar snap peas')).toBe('235 ml');
  });
});

describe('L4 · oven temperatures', () => {
  it('rounds to the marks on an oven', () => {
    expect(convertTemperatures('Heat to 200 °C', 'us')).toBe('Heat to 400 °F');
    expect(convertTemperatures('Bake at 425°F', 'metric')).toBe('Bake at 220 °C');
  });
  it('leaves text that already gives both scales', () => {
    expect(convertTemperatures('Bake at 180°C / 350°F', 'us')).toBe('Bake at 180°C / 350°F');
  });
  it('reads lower case, ranges and below zero', () => {
    expect(convertTemperatures('Heat to 180°c', 'us')).toBe('Heat to 350 °F');
    expect(convertTemperatures('Bake at 180-200 °C', 'us')).toBe('Bake at 350–400 °F');
    expect(convertTemperatures('Freeze at -18°C', 'us')).toBe('Freeze at 0 °F');
  });
});

describe('L5 · aisles', () => {
  it.each([
    ['red pepper flakes', 'pantry'],
    ['crushed red pepper', 'pantry'],
    ['cream of tartar', 'pantry'],
    ['ground beef', 'meat'],
    ['ground ginger', 'pantry'],
    ['tofu', 'produce'],
    ['Eis', 'frozen'],
    ['Eier', 'dairy'],
    ['red pepper', 'produce'],
  ])('%s → %s', (item, aisle) => expect(aisleFor(item)).toBe(aisle));
});

describe('L6 · picture links', () => {
  it('resolves relative and protocol-relative links against the page', () => {
    expect(pictureUrl('/img/x.jpg', 'https://site.com/r/1')).toBe('https://site.com/img/x.jpg');
    expect(pictureUrl('//cdn.site.com/x.jpg', 'https://site.com/r/1')).toBe('https://cdn.site.com/x.jpg');
    expect(pictureUrl('data:image/png;base64,xx', 'https://site.com')).toBeNull();
  });
});

describe('L7, L8 · the Mise text format round trip', () => {
  const recipe = draftToRecipe({ ...emptyDraft(), title: 'Best C#', ingredients: '1 egg', steps: 'Mix.', notes: 'From mum.\nSource: https://example.com/original\n## Method\nreheat gently' }, undefined);
  const md = recipeToMarkdown(recipe, { ingredients: 'Ingredients', method: 'Method', notes: 'Notes', collections: () => ['Quick, easy', 'Dinner'] });
  const back = parseMiseText(md)!;
  it('keeps the title, collection names and notes', () => {
    expect(back.draft.title).toBe('Best C#');
    expect(back.collections).toEqual(['Quick, easy', 'Dinner']);
    expect(back.draft.notes).toBe(recipe.notes);
    expect(back.draft.steps).toBe('Mix.');
    expect(back.draft.source.url).toBeUndefined();
  });
  it('still reads a Source line at the very end of an older export', () => {
    expect(parseMiseText('# Soup\n\n## Ingredients\n\n- 1 onion\n\nSource: https://example.com/soup')!.draft.source.url).toBe('https://example.com/soup');
  });
});

describe('L9 · times in recipe files', () => {
  it('reads Paprika ranges and clock times', () => {
    expect(draftFromPaprika({ name: 'x', prep_time: '10-15 minutes' }).draft.prepMinutes).toBe('10');
    expect(draftFromPaprika({ name: 'x', prep_time: '1:30' }).draft.prepMinutes).toBe('90');
    expect(draftFromPaprika({ name: 'x', cook_time: '1 hr 10 min' }).draft.cookMinutes).toBe('70');
    expect(draftFromPaprika({ name: 'x', cook_time: '45' }).draft.cookMinutes).toBe('45');
  });
  it('reads plain schema.org times', () => {
    expect(isoMinutes('1 hour 30 minutes')).toBe(90);
    expect(isoMinutes('PT1H30M')).toBe(90);
  });
});

describe('L10 · prep reminders', () => {
  it('leaves slow cookers alone', () => {
    expect(prepAhead('Set the slow cooker to low for 8 hours')).toBeNull();
  });
  it('reminds two evenings ahead for "2 days"', () => {
    const need = prepAhead('Marinate the pork for 2 days');
    expect(need).toEqual({ hours: 48, overnight: true });
    expect(new Date(remindAt('2026-12-10', need!)).getDate()).toBe(8);
  });
});

describe('L17 · links with brackets', () => {
  it('keeps a balanced closing bracket and drops sentence punctuation', () => {
    expect(findUrl('see https://en.wikipedia.org/wiki/Pho_(soup).')).toBe('https://en.wikipedia.org/wiki/Pho_(soup)');
    expect(findUrl('(see https://a.com/x)')).toBe('https://a.com/x');
  });
});

describe('M5 · cancel timer', () => {
  it('has its own command; "stop" alone still stops reading', () => {
    expect(voiceCommand('stop timer')).toBe('cancel');
    expect(voiceCommand('Timer abbrechen')).toBe('cancel');
    expect(voiceCommand('stop')).toBe('stop');
    expect(voiceCommand('start timer')).toBe('timer');
  });
});

describe('M6, L11 · two phones converge', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await tombstones.init();
    await Promise.all([library.init(), groceries.init(), plan.init()]);
  });

  it('takes a grocery tick made later on the other phone', async () => {
    await groceries.addTyped('milk');
    const mine = groceries.list[0]!;
    const theirs = { ...mine, ticked: true, updatedAt: new Date(Date.now() + 60_000).toISOString() };
    await groceries.merge([theirs]);
    expect(groceries.list[0]!.ticked).toBe(true);
    // An older copy doesn't undo a newer change here.
    await groceries.merge([{ ...mine, ticked: false, updatedAt: '2000-01-01T00:00:00.000Z' }]);
    expect(groceries.list[0]!.ticked).toBe(true);
    await groceries.init();
    expect(groceries.list[0]!.ticked).toBe(true);
  });

  it('takes a meal moved later on the other phone', async () => {
    const e = await plan.add('r1', '2026-12-08', null);
    await plan.merge([{ ...e, date: '2026-12-10', updatedAt: new Date(Date.now() + 60_000).toISOString() }]);
    expect(plan.list[0]!.date).toBe('2026-12-10');
  });

  it('stamps every change to the list and the plan', async () => {
    await groceries.addTyped('eggs');
    const before = groceries.list[0]!.updatedAt!;
    await new Promise((r) => setTimeout(r, 5));
    await groceries.toggle(groceries.list[0]!.id);
    expect(groceries.list[0]!.updatedAt! > before).toBe(true);
    const e = await plan.add('r1', '2026-12-08', null);
    await new Promise((r) => setTimeout(r, 5));
    await plan.move(e.id, '2026-12-09');
    expect(plan.list[0]!.updatedAt! > e.updatedAt!).toBe(true);
  });

  it('keeps a deleted collection deleted through a merge', async () => {
    const c = (await library.addCollection('Dinner'))!;
    await library.removeCollection(c.id);
    await library.merge([], [c], new Map());
    expect(library.collections).toEqual([]);
  });

  it('deletes a collection the other phone deleted', async () => {
    const c = (await library.addCollection('Dinner'))!;
    await library.merge([], [], new Map(), [{ id: c.id, at: new Date().toISOString() }]);
    expect(library.collections).toEqual([]);
  });

  it('makes two phones\' "Dinner" one collection', async () => {
    const mine = (await library.addCollection('Dinner'))!;
    const theirs = { id: 'their-dinner', name: 'dinner', createdAt: new Date().toISOString() };
    const r = draftToRecipe({ ...emptyDraft(), title: 'Stew', ingredients: '1 onion', steps: 'Cook.', collectionIds: ['their-dinner'] }, undefined);
    await library.merge([r], [theirs], new Map());
    expect(library.collections.map((c) => c.id)).toEqual([mine.id]);
    expect(library.get(r.id)!.collectionIds).toEqual([mine.id]);
  });
});

describe('L14 · tidying at launch', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await tombstones.init();
    await Promise.all([library.init(), plan.init()]);
  });

  it('deletes photos and planned meals nothing points to', async () => {
    const blob = new Blob([new Uint8Array([1])]);
    const kept = await library.addPhoto(blob, blob);
    const stray = await library.addPhoto(blob, blob);
    const r = await library.save({ ...emptyDraft(), title: 'Soup', ingredients: 'x', steps: 'y', photoIds: [kept] });
    await plan.add(r.id, '2026-12-08', null);
    await plan.add('gone', '2026-12-08', null);
    expect(await library.sweepPhotos()).toBe(1);
    expect(await library.photo(stray)).toBeUndefined();
    expect(await library.photo(kept)).toBeTruthy();
    await plan.dropOrphans((id) => !!library.get(id));
    expect(plan.list.map((e) => e.recipeId)).toEqual([r.id]);
  });

  it('touches nothing when the library failed to load', async () => {
    const blob = new Blob([new Uint8Array([1])]);
    const id = await library.addPhoto(blob, blob);
    library.status = 'failed';
    expect(await library.sweepPhotos()).toBe(0);
    expect(await library.photo(id)).toBeTruthy();
  });
});
