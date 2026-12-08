// Fixes from the December 2026 audit, as the cook sees them.
import { expect, test, type Page } from '@playwright/test';

const RECIPE = `Slow roast
Serves 2

Ingredients
1 cup sugar
200 g cherries
10 basil leaves

Method
Toss the cherries with the sugar.
Roast for 1 1/2 hours, then tear over the basil leaves.
Chill for 1/2 hour.`;

async function paste(page: Page, text: string) {
  await page.locator('#btnNewRecipe').click();
  await page.locator('#choicePaste').click();
  await page.locator('#pasteText').fill(text);
  await page.locator('#btnRead').click();
  await page.locator('#btnSaveRecipe').click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await paste(page, RECIPE);
  await expect(page.locator('#recipeTitle')).toHaveText('Slow roast');
});

test('timers, plural ingredients and scaled units read right in cooking mode', async ({ page }) => {
  await page.locator('#btnBack').click();
  await page.locator('#tabSettings').click();
  await page.locator('#switchCookAmounts').click();
  await page.locator('#settingsBack').click();
  await page.locator('#recipeList').getByText('Slow roast').click();
  await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('button', { name: 'More servings' }).click();
  await page.locator('#btnCook').click();
  await page.locator('#btnNextStep').click();
  await expect(page.locator('#stepText')).toHaveText('Toss the cherries (400 g) with the sugar (2 cups).');
  await page.locator('#btnNextStep').click();
  await expect(page.getByRole('button', { name: 'Start 1 h 30 min' })).toBeVisible();
  await expect(page.locator('.needs li')).toHaveText(['20 basil leaves']);
  await page.locator('#btnNextStep').click();
  await expect(page.getByRole('button', { name: 'Start 30 min' })).toBeVisible();
});

test('a deleted recipe takes its planned meals along, and Undo brings both back', async ({ page }) => {
  await page.locator('#btnPlan').click();
  await page.locator('#planDays button').first().click();
  await page.locator('#btnBack').click();
  await page.locator('#tabPlan').click();
  await expect(page.locator('.entry')).toHaveCount(1);
  await page.locator('.entry-title').click();
  await page.locator('#btnMore').click();
  await page.locator('#btnDelete').click();
  await expect(page.getByText('Deleted Slow roast')).toBeVisible();
  await page.locator('#tabPlan').click();
  await expect(page.locator('.entry')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.entry')).toHaveCount(1);
});

test('a recipe deleted just before the app closes stays deleted', async ({ page }) => {
  await page.locator('#btnMore').click();
  await page.locator('#btnDelete').click();
  // The undo toast is up, then the app is closed.
  await expect(page.getByText('Deleted Slow roast')).toBeVisible();
  await page.reload();
  await expect(page.locator('#viewRecipes .empty-title')).toBeVisible();
  const stones = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const req = indexedDB.open('mise');
        req.onsuccess = () => {
          const all = req.result.transaction('deleted').objectStore('deleted').count();
          all.onsuccess = () => resolve(all.result);
        };
      }),
  );
  expect(stones).toBeGreaterThan(0);
});
