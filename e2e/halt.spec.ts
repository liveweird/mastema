import { expect, type Page } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

// The halt (docs/milestones/m6.md, slice 3), which the player sees as "Paused". The save of the run
// (slice 6) and its taking up (slice 7) are checked in the same test, for to load a dungeon takes
// long. So is a crash (slice 11), at the end of the run that was taken up.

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

// A tick that throws, on purpose.
test.use({ expectedErrors: /There is no character 99/ });

test('halts, saves the run until R gives it up, continues it, and fails without harm', async ({
  page,
}) => {
  // A dungeon that runs is slow to load and to draw on the software renderer.
  test.setTimeout(180_000);
  // A dungeon, for only there does it halt by itself. Nothing here looks at the picture.
  const game = await openGame(page, 'dungeon=1&level=hard&width=160&height=90');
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

  // "How to play" lies over the menu, and the keys of the halt are not for the halt under it.
  await menu.getByRole('button', { name: 'How to play' }).click();
  const how = page.getByRole('dialog', { name: 'How to play' });
  await expect(how.getByRole('heading', { name: 'The Warrior’s skills' })).toBeVisible();
  await page.keyboard.press('KeyP');
  await page.keyboard.press('Escape');
  await expect(how).toBeHidden();
  await expect(menu).toBeVisible();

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
  // A reload would go on with it.
  expect(page.url()).toContain('resume=1');

  // As small a picture for the page that Continue opens, whose address names no size.
  await page.evaluate(() => {
    const settings = { resolution: { width: 160, height: 90 } };
    localStorage.setItem('mastema.settings', JSON.stringify(settings));
  });
  await goesOn(30);
  await page.keyboard.press('Escape');
  await menu.getByRole('button', { name: 'To the title' }).click();

  const goOn = page.getByRole('button', { name: 'Continue' });
  await expect(goOn).toBeFocused();
  await expect(page.getByText(/^Warrior · Dungeon 1 · Hard · \d+ s played$/)).toBeVisible();
  const { ticks } = JSON.parse(await saved(page)) as { ticks: number };
  // A new run asks before it takes the place of this one.
  await page.getByRole('button', { name: 'Enter the dungeon' }).click();
  const question = page.getByRole('dialog', { name: 'Give up your run?' });
  await question.getByRole('button', { name: 'Keep it' }).click();
  await expect(question).toBeHidden();
  await goOn.click();

  await page.waitForURL('/?dungeon=1&class=warrior&level=hard&resume=1');
  // Halted where it was left, once the game is built and the run has been run again.
  await expect(menu).toBeVisible({ timeout: 90_000 });
  const taken = () => page.evaluate(() => window.__mastema?.tick ?? -1);
  const at = await taken();
  expect(at).toBe(ticks);
  await frames(page, 10);
  expect(await taken()).toBe(at);
  await resume.click();
  await goesOn(at);
  const again = await leave(page);
  expect(again.id).toBe(next.id);
  expect(again.ticks).toBe(again.tick);

  // A tick that throws: the screen of a crash, and nothing more is written.
  await page.evaluate(() => window.__mastema?.play([{ kind: 'drop', character: 99 }]));
  const crash = page.getByRole('dialog', { name: 'The game has failed' });
  await expect(crash).toBeVisible();
  await expect(crash.getByRole('alert')).toHaveText('There is no character 99');
  const kept = await saved(page);
  await leave(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(crash).toBeVisible();
  await expect(menu).toBeHidden();
  expect(await saved(page)).toBe(kept);
  await crash.getByRole('button', { name: 'To the title' }).click();
  await page.waitForURL('/#crashed');
  // The run is still there, and can be forgotten should it fail each time.
  await expect(goOn).toBeVisible();
  await expect(page.getByRole('button', { name: 'Forget it' })).toBeVisible();
  expect(await saved(page)).toBe(kept);

  // Another dungeon, by its address alone, asks before it takes the run's place. Escape keeps it.
  await page.goto('/?dungeon=2');
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await page.waitForURL('/');
  expect(await saved(page)).toBe(kept);
  // The title's own start asks once: the run is given up before the page of the new one opens.
  await page.getByRole('button', { name: 'Enter the dungeon' }).click();
  await question.getByRole('button', { name: 'Give it up and start' }).click();
  await page.waitForURL(/dungeon=/);
  expect(await page.evaluate(() => localStorage.getItem('mastema.run'))).toBeNull();
});
