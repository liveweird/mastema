import { expect, type Page } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

// The halt (docs/milestones/m6.md, slice 3), which the player sees as "Paused". The save of the run
// (slice 6) is checked in the same page, for to load a dungeon takes long.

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

/** What the store holds of the run in progress, or nothing. */
const saved = (page: Page): Promise<string> =>
  page.evaluate(() => localStorage.getItem('mastema.run') ?? '');

/** Leaves the page, as far as it can tell, and reads what it has saved by then. */
const leave = (page: Page): Promise<{ id: string; ticks: number; tick: number }> =>
  page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    const head = JSON.parse(localStorage.getItem('mastema.run') ?? '{}') as {
      id?: string;
      ticks?: number;
    };
    return { id: head.id ?? '', ticks: head.ticks ?? 0, tick: window.__mastema?.tick ?? -1 };
  });

test('halts, goes on when told, and saves the run until R gives it up', async ({ page }) => {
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
  await goesOn(Math.max(tick, 60));

  const left = await leave(page);
  expect(left.id).not.toBe('');
  expect(left.ticks).toBe(left.tick);

  await page.keyboard.press('KeyR');

  expect(await saved(page)).not.toContain(left.id);
  expect(await page.evaluate(() => localStorage.getItem('mastema.record'))).toContain(left.id);
  await goesOn(0);
  const next = await leave(page);
  expect(next.id).not.toBe('');
  expect(next.id).not.toBe(left.id);
});
