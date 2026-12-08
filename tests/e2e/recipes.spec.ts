import AxeBuilder from '@axe-core/playwright';
import type {} from '../../src/platform/fake/state';
import { expect, test, type Page } from '@playwright/test';

const CAPTION = `Crispy chilli oil eggs 🌶️
Save this for breakfast!

2 eggs
1 tbsp chilli oil
1 spring onion, sliced
Splash of soy sauce

Heat the chilli oil in a small pan over medium heat until it sizzles.
Crack in the eggs and fry for 3 minutes, spooning the oil over the whites.

#breakfast`;

async function pasteRecipe(page: Page, text: string) {
  await page.locator('#btnNewRecipe').click();
  await page.locator('#choicePaste').click();
  await page.locator('#pasteText').fill(text);
  await page.locator('#btnRead').click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#viewRecipes .empty-title')).toBeVisible();
});

test('pastes a caption, sorts the leftover line and saves the recipe', async ({ page }) => {
  await pasteRecipe(page, CAPTION);
  await expect(page.locator('#editTitle')).toHaveValue('Crispy chilli oil eggs');
  await expect(page.locator('.unsorted .line')).toHaveText('Splash of soy sauce');
  await page.locator('.unsorted').getByRole('button', { name: 'Ingredient' }).click();
  await expect(page.locator('.unsorted')).toHaveCount(0);
  await page.locator('#ingModeText').click();
  await expect(page.locator('#editIngredients')).toHaveValue(/Splash of soy sauce$/);
  await page.locator('#editServings').fill('2');
  await page.locator('#btnSaveRecipe').click();

  await expect(page.locator('#recipeTitle')).toHaveText('Crispy chilli oil eggs');
  await expect(page.locator('.ingredient')).toHaveCount(4);
  await expect(page.locator('.steps .timer')).toHaveText('3 minutes');

  // Scaling doubles the eggs.
  await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('button', { name: 'More servings' }).click();
  await expect(page.locator('.ingredient').first()).toContainText('4');

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);

  await page.locator('#btnBack').click();
  await expect(page.locator('#recipeList li')).toHaveCount(1);
  // The count is in the list, not on the tab.
  await expect(page.locator('#recipeCount')).toHaveText('1 recipe');
  await expect(page.locator('#tabRecipes .badge')).toHaveCount(0);
});

test('pastes a recipe in the Mise text format and keeps every field', async ({ page }) => {
  await pasteRecipe(
    page,
    `# Lentil soup

Serves: 4
Prep: 10 min
Cook: 1 hr 5 min
Tags: soup, vegan
Collections: Weeknights
Source: https://example.com/lentil-soup
Author: Example Kitchen
Calories: 320

A thick, warming soup.

## Ingredients

### Soup
- 200 g red lentils
- 1 onion, chopped

### To serve
- 1 lemon

## Method

1. Fry the onion for 5 minutes.
2. Add the lentils and 1 l water
   and simmer for 1 hour.
3. Squeeze over the lemon.

## Notes

Freezes well.`,
  );
  await expect(page.locator('#editTitle')).toHaveValue('Lentil soup');
  await expect(page.locator('#editServings')).toHaveValue('4');
  await expect(page.locator('#editPrep')).toHaveValue('10');
  await expect(page.locator('#editCook')).toHaveValue('65');
  await expect(page.locator('#editTags')).toHaveValue('soup, vegan');
  await expect(page.locator('#editMacro-calories')).toHaveValue('320');
  await page.locator('#stepModeText').click();
  await expect(page.locator('#editSteps')).toHaveValue('Fry the onion for 5 minutes.\nAdd the lentils and 1 l water and simmer for 1 hour.\nSqueeze over the lemon.');
  await expect(page.locator('#editNotes')).toHaveValue('A thick, warming soup.\n\nFreezes well.');
  await expect(page.locator('.unsorted')).toHaveCount(0);
  await page.locator('#btnSaveRecipe').click();

  await expect(page.locator('#recipeTitle')).toHaveText('Lentil soup');
  await expect(page.locator('.ingredient')).toHaveCount(3);
  await expect(page.locator('.steps .timer')).toHaveText(['5 minutes', '1 hour']);
  // The collection didn't exist, so saving made it and filed the recipe in it.
  await expect(page.locator('.chip-collection', { hasText: 'Weeknights' })).toBeVisible();
  await expect(page.locator('#btnCollections')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Example Kitchen').first()).toBeVisible();
});

test('writes a recipe by hand and asks for what is missing', async ({ page }) => {
  await page.locator('#btnNewRecipe').click();
  await page.locator('#choiceWrite').click();
  await page.locator('#btnSaveRecipe').click();
  await expect(page.locator('.field-error').first()).toHaveText('Give the recipe a name.');
  await page.locator('#editTitle').fill('Tomato toast');
  await page.locator('#btnSaveRecipe').click();
  await expect(page.locator('.field-error')).toHaveText('Add at least one ingredient or step.');
  await page.locator('#ingModeText').click();
  await page.locator('#editIngredients').fill('2 slices bread\n1 tomato\nSalt, to taste');
  // Steps as rows: Enter starts the next one, and a grip moves one with ↑ ↓.
  await page.locator('#btnAddStep').click();
  await page.keyboard.type('Rub with tomato and salt.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Toast the bread.');
  await page.getByRole('button', { name: 'Move Step 2', exact: true }).press('ArrowUp');
  await expect(page.locator('#stepRows textarea').first()).toHaveValue('Toast the bread.');
  await expect(page.locator('#stepRows textarea').nth(1)).toHaveValue('Rub with tomato and salt.');
  await expect(page.getByRole('button', { name: 'Move Step 1', exact: true })).toBeFocused();
  await page.locator('#editTags').fill('breakfast, quick');
  await page.locator('#btnSaveRecipe').click();
  await expect(page.locator('#recipeTitle')).toHaveText('Tomato toast');
  await expect(page.locator('.chip-tag')).toHaveText(['#breakfast', '#quick']);

  // Edit keeps the recipe and changes it.
  await page.locator('#btnEdit').click();
  await page.locator('#editTitle').fill('Pan con tomate');
  await page.locator('#btnSaveRecipe').click();
  await expect(page.locator('#recipeTitle')).toHaveText('Pan con tomate');

  // It survives a reload.
  await page.reload();
  await expect(page.locator('#recipeList li')).toHaveCount(1);
  await expect(page.locator('#recipeList')).toContainText('Pan con tomate');
});

test('searches, files into collections, and deletes with undo', async ({ page }) => {
  await pasteRecipe(page, 'Lentil soup\nIngredients\n200 g red lentils\n1 onion\nMethod\nSimmer everything for 25 minutes.');
  await page.locator('#btnSaveRecipe').click();
  await page.locator('#btnCollections').click();
  await page.locator('#newCollection').fill('Weeknights');
  await page.locator('#newCollection').press('Enter');
  await expect(page.locator('.collections input')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.locator('.chip-collection', { hasText: 'Weeknights' })).toBeVisible();
  await page.locator('#btnBack').click();

  await pasteRecipe(page, 'Banana bread\nIngredients\n3 bananas\n250 g flour\nMethod\nBake for 1 hour.');
  await page.locator('#btnSaveRecipe').click();
  await page.locator('#btnBack').click();
  await expect(page.locator('#recipeList li')).toHaveCount(2);

  await page.locator('#recipeSearch').fill('lentils');
  await expect(page.locator('#recipeList li')).toHaveCount(1);
  await page.locator('#recipeSearch').fill('');
  await page.getByRole('radio', { name: 'Weeknights' }).click();
  await expect(page.locator('#recipeList')).toContainText('Lentil soup');
  await expect(page.locator('#recipeList li')).toHaveCount(1);
  await page.getByRole('radio', { name: 'All' }).click();

  await page.locator('#recipeList').getByText('Banana bread').click();
  await page.locator('#btnMore').click();
  await page.locator('#btnDelete').click();
  await expect(page.locator('#recipeList li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#recipeList li')).toHaveCount(2);
});

/** The backup the phone saved to Documents (src/platform/fake), as a file to pick. */
async function savedBackup(page: Page) {
  await expect(page.locator('.toast')).toContainText('Saved');
  const [name, data] = await page.evaluate(() => [...window.__mise!.files].find(([path]) => path.endsWith('.zip'))!.map((v) => (typeof v === 'string' ? v : v.data)));
  return { name: name!.split('/').pop()!, mimeType: 'application/zip', buffer: Buffer.from(data!, 'base64') };
}

test('exports a backup and imports it again', async ({ page }) => {
  await pasteRecipe(page, 'Flatbread\nIngredients\n250 g flour\n150 ml water\nMethod\nKnead for 5 minutes.');
  await page.locator('#btnSaveRecipe').click();
  await page.locator('#btnBack').click();
  await page.locator('#tabSettings').click();
  await page.locator('#btnBackup').click();
  const file = await savedBackup(page);

  // A fresh browser profile has nothing; the backup brings the recipe back.
  await page.evaluate(() => indexedDB.deleteDatabase('mise'));
  await page.reload();
  await page.locator('#tabSettings').click();
  await page.locator('#importFile').setInputFiles(file);
  // The backup is shown beside this phone first; merging is the default.
  const preview = page.locator('dialog[open]', { hasText: 'Restore this backup?' });
  await expect(preview.getByRole('row', { name: /^Recipes/ })).toHaveText(/Recipes\s*0\s*1/);
  await preview.getByRole('button', { name: 'Merge' }).last().click();
  await expect(page.locator('.toast')).toContainText('Imported: 1 new, 0 updated');
  await page.locator('#settingsBack').click();
  await expect(page.locator('#recipeList')).toContainText('Flatbread');
});

test('restoring with Replace leaves only what the backup has', async ({ page }) => {
  await pasteRecipe(page, 'Flatbread\nIngredients\n250 g flour\n150 ml water\nMethod\nKnead for 5 minutes.');
  await page.locator('#btnSaveRecipe').click();
  await page.locator('#btnBack').click();
  await page.locator('#tabSettings').click();
  await page.locator('#btnBackup').click();
  const file = await savedBackup(page);
  await page.locator('#settingsBack').click();
  await page.locator('#tabRecipes').click();

  await pasteRecipe(page, 'Soda bread\nIngredients\n500 g flour\nMethod\nBake for 40 minutes.');
  await page.locator('#btnSaveRecipe').click();
  await page.locator('#btnBack').click();
  await page.locator('#tabSettings').click();
  await page.locator('#importFile').setInputFiles(file);
  const preview = page.locator('dialog[open]', { hasText: 'Restore this backup?' });
  await expect(preview.getByRole('row', { name: /^Recipes/ })).toHaveText(/Recipes\s*2\s*1/);
  await preview.getByRole('radio', { name: 'Replace' }).click();
  await expect(preview).toContainText('only this phone has are deleted');
  await preview.getByRole('button', { name: 'Replace' }).click();
  await expect(page.locator('.toast')).toContainText('Restored the backup: 1 recipe.');
  await page.locator('#settingsBack').click();
  await expect(page.locator('#recipeList')).toContainText('Flatbread');
  await expect(page.locator('#recipeList')).not.toContainText('Soda bread');
});

test('types ingredients as amount and name, with macros per serving', async ({ page }) => {
  await page.locator('#btnNewRecipe').click();
  await page.locator('#choiceWrite').click();
  await page.locator('#editTitle').fill('Rice bowl');
  await page.locator('#btnAddIngredient').click();
  await page.locator('[id^="ingAmount"]').last().fill('200 g');
  await page.locator('[id^="ingName"]').last().fill('Basmati rice, rinsed');
  await page.locator('#btnAddIngredient').click();
  await page.locator('[id^="ingName"]').last().fill('0% fat yoghurt');
  await page.locator('#ingModeText').click();
  await expect(page.locator('#editIngredients')).toHaveValue('200 g Basmati rice, rinsed\n0% fat yoghurt');
  await page.locator('.more-fields summary').click();
  await page.locator('#editMacro-calories').fill('450');
  await page.locator('#editMacro-protein').fill('32');
  await page.locator('#btnSaveRecipe').click();

  await expect(page.locator('.ingredient').first()).toContainText('200 g');
  await expect(page.locator('.ingredient').nth(1)).toContainText('0% fat yoghurt');
  await expect(page.locator('#recipeMacros')).toContainText('450');
  await expect(page.locator('#recipeMacros')).toContainText('32');
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
});

test('holding a collection chip renames or deletes it', async ({ page }) => {
  await pasteRecipe(page, 'Lentil soup\nIngredients\n200 g red lentils\nMethod\nSimmer for 25 minutes.');
  await page.locator('#btnSaveRecipe').click();
  await page.locator('#btnCollections').click();
  await page.locator('#newCollection').fill('Weeknights');
  await page.locator('#newCollection').press('Enter');
  await page.keyboard.press('Escape');
  await page.locator('#btnBack').click();

  // A right click is the same as holding it (style.md §8.25).
  await page.getByRole('radio', { name: 'Weeknights' }).click({ button: 'right' });
  await page.locator('#btnCollectionRename').click();
  await page.locator('#collectionName').fill('Suppers');
  await page.locator('#btnRenameCollection').click();
  await expect(page.getByRole('radio', { name: 'Suppers' })).toBeVisible();

  await page.getByRole('radio', { name: 'Suppers' }).click({ button: 'right' });
  await page.locator('#btnCollectionDelete').click();
  await expect(page.getByRole('radio', { name: 'Suppers' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('radio', { name: 'Suppers' }).click();
  await expect(page.locator('#recipeList')).toContainText('Lentil soup');
});
