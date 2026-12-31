// The model browser (apps/game/src/models/): a figure or a thing on a stage of its own, under its
// lights.
import { expect, type JSHandle } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { openGame, spotsOf } from './game';
import { test } from './test';

// The whole picture, compared with e2e/__screenshots__/model-browser.png. After an intended change
// to the look, run `make e2e-update SPEC=model-browser` and give the reason in the pull request.
test('draws a figure under its light, at a moment of its act', async ({ page }) => {
  const game = await openGame(
    page,
    'models=orc-brute&light=brazier&clip=brute-slam&paused=1&width=640&height=360&off=soft',
  );
  await game.evaluate((hook) => hook.frame(40));

  // As strict as the picture of the torch room, and for the same reasons.
  await expect(page.locator('canvas')).toHaveScreenshot('model-browser.png', {
    threshold: 0.02,
    maxDiffPixels: 10,
  });
});

test('draws a thing in one of its states', async ({ page }) => {
  const game = await openGame(
    page,
    'models=barrel&light=torch&clip=burning&paused=1&width=640&height=360&off=soft',
  );
  await game.evaluate((hook) => hook.frame(40));

  await expect(page.locator('canvas')).toHaveScreenshot('model-browser-thing.png', {
    threshold: 0.02,
    maxDiffPixels: 10,
  });
});

/** Where a point a metre beside the figure lies in the picture. */
const beside = async (game: JSHandle<DebugHook>) => {
  const [spot] = await spotsOf(game, [{ x: 1, y: 0, z: 0 }]);
  if (!spot) throw new Error('It is not to be seen');
  return spot;
};

test('goes on by itself, and the mouse and the turntable move its camera', async ({ page }) => {
  const game = await openGame(page, 'models=warrior&width=320&height=180&off=soft');
  const act = () => game.evaluate((hook) => hook.models?.at() ?? -1);
  const begun = await act();
  await expect.poll(act).not.toBe(begun);

  const still = await beside(game);
  await page.mouse.move(320, 180);
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await beside(game)).x).toBeGreaterThan(still.x + 0.01);
  const near = await beside(game);
  await page.mouse.down();
  // Far enough to see: by half as much the point is, by chance, as far to the side as before.
  await page.mouse.move(520, 180, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await beside(game)).x).not.toBeCloseTo(near.x, 2);

  await game.evaluate((hook) => hook.models?.reset());
  await expect.poll(async () => (await beside(game)).x).toBeCloseTo(still.x, 5);
  await game.evaluate((hook) => hook.models?.turntable(true));
  await expect.poll(async () => (await beside(game)).x).not.toBeCloseTo(still.x, 2);
});

test('leads from the title to a figure, its light and its act, to a thing, and back', async ({
  page,
}) => {
  test.slow();
  // The title's address names no size: the least that is drawn here.
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('mastema.settings', JSON.stringify({ quality: 'low' }));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Models' }).click();

  const list = page.getByRole('navigation', { name: 'Models' });
  await expect(list.getByRole('link', { name: 'Warrior', exact: true })).toBeFocused({
    timeout: 60_000,
  });
  const pages = await page.evaluate(() => history.length);
  // Only the group of the model shown is open.
  await expect(list.getByRole('link', { name: 'Orc brute' })).toBeHidden();
  await list.getByText('Enemies', { exact: true }).click();
  await list.getByRole('link', { name: 'Orc brute' }).click();
  const brute = list.getByRole('link', { name: 'Orc brute' });
  await expect(brute).toHaveAttribute('aria-current', 'page', { timeout: 60_000 });
  await expect(brute).toBeFocused();
  // In the place of the Warrior's page: Back leads to the title.
  expect(await page.evaluate(() => history.length)).toBe(pages);

  await page.getByRole('radio', { name: 'Brazier' }).check();
  await expect(page).toHaveURL(/models=orc-brute&light=brazier&clip=idle/);
  // A lamp that is set is lit, and the address knows it, until it is put out.
  const lit = page.getByRole('checkbox', { name: 'Lit' });
  await expect(lit).not.toBeChecked();
  await page.getByRole('slider', { name: 'Height' }).fill('3');
  await expect(lit).toBeChecked();
  await expect(page).toHaveURL(/lamp=30%2C3%2Cffffff%2C100/);
  await page.getByLabel('Colour').fill('#ff8000');
  await expect(page).toHaveURL(/lamp=30%2C3%2Cff8000%2C100/);
  expect(await page.evaluate(() => window.__mastema?.models?.state().lamp?.colour)).toBe('ff8000');
  await lit.uncheck();
  await expect(page).not.toHaveURL(/lamp=/);
  await page.getByRole('combobox', { name: 'Act' }).selectOption({ label: 'Death' });
  await expect(page).toHaveURL(/clip=death/);

  await page.getByRole('button', { name: 'Pause' }).click();
  const at = () => page.evaluate(() => window.__mastema?.models?.at() ?? -1);
  const held = await at();
  const long = await page.evaluate(() => window.__mastema?.models?.acts.at(-1)?.ticks ?? 0);
  await page.getByRole('button', { name: 'Step on' }).click();
  expect(await at()).toBe((held + 1) % long);
  await page.getByRole('button', { name: 'Step back' }).click();
  expect(await at()).toBe(held);
  await expect(page.locator('#models [data-clip]')).toContainText(`${String(held)} of `);

  // A thing of another group keeps the light, and has its states in the place of the acts.
  await list.getByText('Things that burn', { exact: true }).click();
  await list.getByRole('link', { name: 'Barrel' }).click();
  const barrel = list.getByRole('link', { name: 'Barrel' });
  await expect(barrel).toHaveAttribute('aria-current', 'page', { timeout: 60_000 });
  await expect(barrel).toBeFocused();
  await expect(page.getByRole('radio', { name: 'Brazier' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Step on' })).toBeHidden();
  await page.getByRole('combobox', { name: 'State' }).selectOption({ label: 'Burning' });
  await expect(page).toHaveURL(/models=barrel&light=brazier&clip=burning/);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Mastema' })).toBeVisible();
});
