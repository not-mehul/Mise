// Every screen, menu and sheet in both themes: checked with axe, and saved
// as a picture in screenshots/ for a person to look over (CI keeps them as
// an artifact of each run).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const RECIPE = `Chilli oil eggs
Serves 2
Prep: 5 min
Cook: 10 min
Tags: breakfast, quick

Ingredients
2 tbsp chilli oil
4 eggs
salt and pepper
2 slices sourdough

Method
Heat the chilli oil in a small pan until it sizzles.
Crack in the eggs and fry for 3 minutes, then season with salt and pepper.
Toast the sourdough and slide the eggs on top.`;

/** Waits out the toast, for a picture without one. */
async function calm(page: Page) {
  await expect(page.locator('#toast')).toHaveCount(0, { timeout: 10_000 });
}

async function shot(page: Page, theme: string, name: string) {
  // A phone has no hover: the pointer is moved off whatever it last pressed.
  await page.mouse.move(0, 0);
  // Let entrances and slides finish, so the picture and axe see the screen at rest.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
  expect((await new AxeBuilder({ page }).analyze()).violations, `${theme} ${name}`).toEqual([]);
  await page.screenshot({ path: `screenshots/${theme}-${name}.png`, animations: 'disabled' });
}

for (const theme of ['dusk', 'dawn'] as const) {
  test(`every screen in ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: theme === 'dusk' ? 'dark' : 'light', reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('#viewRecipes .empty-title')).toBeVisible();
    await shot(page, theme, '01-recipes-empty');

    await page.locator('#btnNewRecipe').click();
    await shot(page, theme, '02-new-recipe');
    await page.locator('#choicePaste').click();
    await page.locator('#pasteText').fill(RECIPE);
    await page.locator('#btnRead').click();
    await expect(page.locator('#editTitle')).toHaveValue('Chilli oil eggs');
    await shot(page, theme, '03-check-recipe');
    await page.locator('#btnSaveRecipe').click();

    await expect(page.locator('#recipeTitle')).toHaveText('Chilli oil eggs');
    await shot(page, theme, '04-recipe');
    await page.locator('#btnMore').click();
    await shot(page, theme, '05-recipe-more');
    await page.keyboard.press('Escape');
    await page.locator('#btnCollections').click();
    await page.locator('#newCollection').fill('Breakfast');
    await page.locator('#newCollection').press('Enter');
    await shot(page, theme, '06-collections');
    await page.keyboard.press('Escape');
    await page.locator('#btnPlan').click();
    await shot(page, theme, '07-plan-day');
    await page.locator('#planDays button').first().click();
    await page.locator('#btnAddGroceries').click();
    await shot(page, theme, '08-add-groceries');
    await page.locator('#btnAddToList').click();

    await page.locator('#btnCook').click();
    await shot(page, theme, '09-cook-prep');
    await page.locator('#btnNextStep').click();
    await page.locator('#btnNextStep').click();
    await page.getByRole('button', { name: 'Start 3 min' }).click();
    await calm(page);
    await shot(page, theme, '10-cook-step');
    await page.locator('#btnCookClose').click();

    await page.locator('#btnBack').click();
    await shot(page, theme, '11-recipes');
    await page.locator('#btnWhatCanICook').click();
    await shot(page, theme, '12-what-can-i-cook');
    await page.locator('#btnWhatCanICook').click();

    await page.locator('#tabPlan').click();
    await shot(page, theme, '13-plan');
    await page.locator('.entry').first().click({ button: 'right' });
    await shot(page, theme, '14-plan-meal');
    await page.keyboard.press('Escape');

    await page.locator('#tabGroceries').click();
    await page.locator('[data-key="egg"] input').check();
    await expect(page.locator('section[aria-labelledby="aisle-dairy"]')).toHaveCount(0);
    await page.locator('#btnBasket').click();
    await shot(page, theme, '15-groceries');

    await page.locator('#tabSettings').click();
    await shot(page, theme, '16-settings');
  });
}
