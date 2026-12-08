import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type {} from '../../src/platform/fake/state';

// In the browser harness the phone's HTTP plugin uses fetch(), so these pages
// are served by Playwright with CORS allowed. On Android the request is native.
/** A small JPEG, for the photo picker. */
const PHOTO = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD2eiiiuQ2P/9k=', 'base64');
const PAGE = 'https://recipes.example/lemon-pasta?utm_source=share';
const SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: 'Lemon pasta',
  author: { '@type': 'Person', name: 'Ana Ruiz' },
  recipeYield: '2 servings',
  totalTime: 'PT20M',
  recipeIngredient: ['200 g spaghetti', '1 lemon', '30 g parmesan'],
  recipeInstructions: [{ '@type': 'HowToStep', text: 'Boil the pasta for 10 minutes.' }, { '@type': 'HowToStep', text: 'Toss with lemon and parmesan.' }],
};
const HTML = `<!doctype html><html><head><title>Lemon pasta</title><script type="application/ld+json">${JSON.stringify(SCHEMA)}</script></head><body></body></html>`;

async function serve(page: Page, url: RegExp | string, body: string, status = 200) {
  await page.route(url, (route) => route.fulfill({ status, body, contentType: 'text/html', headers: { 'Access-Control-Allow-Origin': '*' } }));
}

async function openLink(page: Page, url: string) {
  await page.locator('#btnNewRecipe').click();
  await page.locator('#choiceLink').click();
  await page.locator('#linkInput').fill(url);
  await page.locator('#btnReadLink').click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#viewRecipes .empty-title')).toBeVisible();
});

test('imports a recipe page, then offers the saved one for the same link', async ({ page }) => {
  await serve(page, /recipes\.example/, HTML);
  await openLink(page, PAGE);

  // The review screen, with nothing saved yet.
  await expect(page.locator('#recipeEditor h1')).toHaveText('Check the recipe');
  await expect(page.locator('#editTitle')).toHaveValue('Lemon pasta');
  await page.locator('#ingModeText').click();
  await expect(page.locator('#editIngredients')).toHaveValue('200 g spaghetti\n1 lemon\n30 g parmesan');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.locator('#btnSaveRecipe').click();
  await expect(page.locator('#recipeTitle')).toHaveText('Lemon pasta');
  await expect(page.locator('.source a')).toHaveText('Ana Ruiz');

  // The same page again, with different tracking: Mise offers the saved recipe.
  await page.locator('#btnBack').click();
  await openLink(page, 'https://recipes.example/lemon-pasta/');
  await expect(page.locator('#savedNotice')).toContainText('You already saved Lemon pasta from this link.');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.locator('#btnOpenSaved').click();
  await expect(page.locator('#recipeTitle')).toHaveText('Lemon pasta');
});

test('a pasted link is fetched like a typed one, and nothing is kept without saving', async ({ page }) => {
  await serve(page, /recipes\.example/, HTML);
  await page.locator('#btnNewRecipe').click();
  await page.locator('#choicePaste').click();
  await page.locator('#pasteText').fill(PAGE);
  await page.locator('#btnRead').click();
  await expect(page.locator('#editTitle')).toHaveValue('Lemon pasta');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#viewRecipes .empty-title')).toBeVisible();
});

test('asks for the caption when Instagram keeps it to itself', async ({ page }) => {
  await serve(page, /instagram\.com/, '<html><head><title>Login • Instagram</title></head></html>');
  await openLink(page, 'https://www.instagram.com/reel/C9xYz1ab/?igsh=xyz');
  await expect(page.locator('#pasteReason')).toContainText('Instagram didn’t share this caption');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.locator('#pasteText').fill('Iced coffee\nIngredients\n200 ml milk\n2 shots espresso\nMethod\nPour over ice.');
  await page.locator('#btnRead').click();
  await page.locator('#btnSaveRecipe').click();
  await expect(page.locator('#recipeTitle')).toHaveText('Iced coffee');
  await expect(page.locator('.source a')).toHaveAttribute('href', 'https://www.instagram.com/reel/C9xYz1ab/');
});

test('says when a page cannot be opened, and keeps the link', async ({ page }) => {
  await serve(page, /recipes\.example/, 'gone', 500);
  await openLink(page, PAGE);
  await expect(page.locator('.field-error')).toContainText('Couldn’t open that page');
  await expect(page.locator('#linkInput')).toHaveValue(PAGE);
});

test('reads a recipe from photos of a cookbook page', async ({ page }) => {
  // What the phone's text recogniser "reads" in each photo (src/platform/fake).
  await page.waitForFunction(() => !!window.__mise);
  await page.evaluate(() => {
    window.__mise!.ocr = [['Lemon posset', 'Serves 4', 'Ingredients', '600 ml double cream', '150 g caster sugar', '2 lemons', 'Method', 'Boil the cream and sugar for 3 minutes.', 'Stir in the lemon juice and chill.']];
  });
  await page.locator('#btnNewRecipe').click();
  await page.locator('#choicePhotos').click();
  await page.locator('#photoInput').setInputFiles({ name: 'page.jpg', mimeType: 'image/jpeg', buffer: PHOTO });
  await expect(page.locator('#photoCount')).toContainText('1');
  await page.locator('#btnReadPhotos').click();
  await expect(page.locator('#editTitle')).toHaveValue('Lemon posset');
  await page.locator('#btnSaveRecipe').click();
  await expect(page.locator('#recipeTitle')).toHaveText('Lemon posset');
  await expect(page.locator('#recipePage')).toContainText('600 ml');
});

test('a link shared from another app opens the import review', async ({ page }) => {
  await serve(page, /recipes\.example/, HTML);
  await page.evaluate((url) => window.__mise!.share({ text: `Look at this ${url}` }), PAGE);
  await expect(page.locator('#editTitle')).toHaveValue('Lemon pasta');
});
