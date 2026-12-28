import { expect, type Page } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

// The halt (docs/milestones/m6.md, slice 3), which the player sees as "Paused".

/** Lets so many frames of the page go by. */
const frames = (page: Page, count: number): Promise<void> =>
  page.evaluate(
    (left) =>
      new Promise<void>((done) => {
        const next = (): void => {
          if (left-- === 0) done();
          else requestAnimationFrame(next);
        };
        requestAnimationFrame(next);
      }),
    count,
  );

test('halts at Escape and as the window loses focus, and goes on when told', async ({ page }) => {
  // A dungeon that runs is slow to load and to draw on the software renderer.
  test.setTimeout(180_000);
  // A dungeon, for only there does it halt by itself. Nothing here looks at the picture.
  const game = await openGame(page, 'dungeon=1&width=160&height=90');
  const now = () => game.evaluate((hook) => ({ tick: hook.tick, drawn: hook.framesDrawn() }));
  const goesOn = async (from: number): Promise<void> => {
    await page.waitForFunction((tick) => (window.__mastema?.tick ?? 0) > tick, from);
  };
  const menu = page.getByRole('dialog', { name: 'Paused' });
  const resume = menu.getByRole('button', { name: 'Resume' });
  await goesOn(0);

  await page.keyboard.press('Escape');

  await expect(menu).toBeVisible();
  await expect(resume).toBeFocused();
  // The picture is drawn once more, and then it stands as the run does.
  await frames(page, 3);
  const halted = await now();
  await frames(page, 20);
  expect(await now()).toEqual(halted);

  // The one press ends it, though the menu would close itself on it too.
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await goesOn(halted.tick);

  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(menu).toBeVisible();
  const { tick } = await now();
  await frames(page, 20);
  expect((await now()).tick).toBe(tick);

  await resume.click();
  await expect(menu).toBeHidden();
  await goesOn(tick);
});
