import { readFile } from 'node:fs/promises';

import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Recording } from '../packages/sim/src/index';
import { brightness, openGame, spotsOf } from './game';
import { canvasOf, open, openPanel } from './panel';
import { test } from './test';

// The debug panel on the production build, where there is no dev server to save to. What it saves is
// tested in apps/game/test/save-content.test.ts.

const WARRIOR = 0;
const DUMMY = 1;
const PRACTICE = 'room=practice&width=640&height=360&paused=1&seed=1';

const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });

const run = (game: JSHandle<DebugHook>, ticks: number): Promise<void> =>
  game.evaluate((hook, more) => hook.run(hook.tick + more), ticks);

const warriorAt = (game: JSHandle<DebugHook>) =>
  game.evaluate((hook, id) => hook.state().characters[id]?.position, WARRIOR);

test('tunes a number in the panel, which a restart takes, and keeps its keys from the game', async ({
  page,
}) => {
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(request.url());
  });
  const game = await openGame(page, PRACTICE);
  await game.evaluate((hook) => hook.frame(1));
  const loaded = scripts.length;
  const overlay = page.locator('#overlay');
  await expect(overlay).toHaveCount(0);

  // The panel is not part of the game until it is first asked for.
  await page.keyboard.press('Backquote');
  const title = page.getByRole('button', { name: 'Mastema tuning' });
  await expect(title).toBeVisible();
  await expect(overlay).toBeVisible();
  expect(scripts.length).toBeGreaterThan(loaded);
  await expect(page.getByRole('button', { name: 'Save (needs make dev)' })).toBeDisabled();

  await open(page, 'skills (next restart)', 'cleave');
  const windup = field(page, 'windup');
  await windup.click();
  const before = await warriorAt(game);
  // Typed into a field, these neither walk nor swing.
  await page.keyboard.down('w');
  await page.keyboard.press('e');
  await run(game, 30);
  await page.keyboard.up('w');
  expect(await warriorAt(game)).toEqual(before);
  const deeds = await game.evaluate((hook) => hook.events());
  expect(deeds.filter(({ kind }) => kind === 'skillStarted' || kind === 'refused')).toEqual([]);
  await windup.fill('0.9');
  await windup.press('Enter');

  await page.getByRole('button', { name: 'Restart, same seed' }).click();
  const events = await game.evaluate(async (hook) => {
    await hook.play([{ kind: 'use', character: 0, skill: 'cleave' }]);
    await hook.frame(40);
    return hook.events();
  });
  // 0.9 s are 54 ticks, committed after 32 of them. With 0.4 s it was after 14.
  expect(events.filter(({ kind }) => kind === 'committed')).toMatchObject([{ tick: 33 }]);

  await page.keyboard.press('Backquote');
  await expect(title).toBeHidden();
  await expect(overlay).toBeHidden();
  await page.keyboard.press('Backquote');
  await expect(title).toBeVisible();
});

test('opens a folder whole on the very click, however slow the frames are', async ({ page }) => {
  await openPanel(page, PRACTICE, 1);

  const opened = await page
    .getByRole('button', { name: 'feel (at once)' })
    .evaluate((title: HTMLElement) => {
      title.click();
      const folder = title.parentElement;
      const inside = folder?.querySelector<HTMLElement>(':scope > .lil-children');
      return {
        classes: folder?.className,
        height: inside?.style.height,
        shown: inside?.clientHeight,
      };
    });

  expect(opened).toMatchObject({ classes: 'lil-gui', height: '' });
  expect(opened.shown).toBeGreaterThan(0);
});

test('gives the keys back to the game after a click on a folder', async ({ page }) => {
  const game = await openPanel(page, PRACTICE, 1);
  await open(page, 'skills (next restart)');
  const before = await warriorAt(game);

  await page.keyboard.press('Space');
  await run(game, 20);

  expect(await warriorAt(game)).not.toEqual(before);
  // Space did not work the folder.
  await expect(page.getByRole('button', { name: 'cleave' })).toBeVisible();
});

test('lets go of held keys when a field is focused, and of the field when it hides', async ({
  page,
}) => {
  const game = await openPanel(page, PRACTICE, 1);
  await open(page, 'skills (next restart)', 'cleave');
  const start = await warriorAt(game);
  await page.keyboard.down('w');
  await run(game, 10);
  expect(await warriorAt(game)).not.toEqual(start);

  // The key is still down, but its release would now go to the field and never reach the game.
  await field(page, 'windup').click();
  await run(game, 2);
  const stopped = await warriorAt(game);
  await run(game, 20);
  expect(await warriorAt(game)).toEqual(stopped);
  await page.keyboard.up('w');

  // Closed from within the field, in one go, before the browser has had a frame to move the focus.
  const free = await page.evaluate(() => {
    const event = new KeyboardEvent('keydown', { code: 'Backquote', bubbles: true });
    document.activeElement?.dispatchEvent(event);
    return document.activeElement === document.body;
  });
  expect(free).toBe(true);
});

test('leaves the numbers alone when the wheel turns over them', async ({ page }) => {
  await openPanel(page, PRACTICE, 1);
  await open(page, 'skills (next restart)', 'cleave');
  const windup = field(page, 'windup');
  const slider = page.locator('.lil-controller', { has: windup }).locator('.lil-slider');
  /** Turns the wheel where the mouse is, and waits until the page has been told. */
  const wheel = async (x: number, y: number): Promise<void> => {
    const told = page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.addEventListener(
            'wheel',
            () => {
              resolve();
            },
            { capture: true, once: true },
          );
        }),
    );
    await page.mouse.wheel(x, y);
    await told;
  };

  await windup.hover();
  await wheel(0, -100);
  await slider.hover();
  await wheel(100, 0);

  await expect(windup).toHaveValue('0.4');
});

test('says why a restart is refused, and keeps the fight and its seed', async ({ page }) => {
  const game = await openPanel(page, `${PRACTICE}&hud=1`, 1);
  // Until the dummy has killed him and the end screen shows.
  await game.evaluate((hook) => hook.frame(900));
  const end = page.getByRole('dialog');
  await expect(end).toBeVisible();
  const url = page.url();
  // Not the orc warrior's folder.
  await open(page, 'characters (next restart)', /(?<!orc-)warrior/);
  const radius = field(page, 'radius');
  // Wider than the two stand apart.
  await radius.fill('2');
  await radius.press('Enter');

  await page.getByRole('button', { name: 'Restart, new seed' }).click();

  await expect(page.getByRole('status')).toContainText('no room to start');
  expect(page.url()).toBe(url);
  expect(await game.evaluate((hook) => hook.tick)).toBe(900);

  // The keys and the buttons of the end screen say it there.
  await page.keyboard.press('KeyN');
  await game.evaluate((hook) => hook.frame(901));
  await expect(end.getByRole('alert')).toContainText('no room to start');
  await page.keyboard.press('KeyR');
  // In a picture this small the panel covers the button.
  await page.keyboard.press('Backquote');
  await end.getByRole('button', { name: 'Fight again' }).click();
  await page.keyboard.press('Backquote');
  expect(page.url()).toBe(url);
  expect(await game.evaluate((hook) => hook.tick)).toBe(901);

  await radius.fill('0.4');
  await radius.press('Enter');
  await page.getByRole('button', { name: 'Restart, same seed' }).click();
  await expect(end).toBeHidden();
  await expect(page.getByRole('status')).toHaveText('');
});

test('shows a number of the atmosphere changed in the panel at once', async ({ page }) => {
  const game = await openPanel(page, PRACTICE, 1);
  // The floor behind the two, lit by the torch. Their own glow stays as it is.
  const [spot] = await spotsOf(game, [{ x: -0.5, y: 0, z: -2.5 }]);
  if (!spot) throw new Error('It has a place on the screen');
  const [before = 0] = await brightness(page, await canvasOf(page, game), [spot]);
  expect(before).toBeGreaterThan(30);

  await open(page, 'atmospheres (at once)', 'plain');
  const exposure = field(page, 'exposure');
  await exposure.fill('0.05');
  await exposure.press('Enter');

  const [after = 0] = await brightness(page, await canvasOf(page, game), [spot]);
  expect(after).toBeLessThan(before / 3);
});

test('leaves the glow of a figure as it was when the exposure changes', async ({ page }) => {
  // He stands in the dark, so his own glow is all there is to see.
  const game = await openPanel(page, 'room=duel&width=640&height=360&paused=1&seed=1', 1);
  const at = await warriorAt(game);
  if (!at) throw new Error('He is not there');
  const chest = await spotsOf(game, [{ ...at, y: 1.2 }]);
  const [before = 0] = await brightness(page, await canvasOf(page, game), chest);
  expect(before).toBeGreaterThan(10);

  await open(page, 'atmospheres (at once)', 'plain');
  const exposure = field(page, 'exposure');
  await exposure.fill('0.2');
  await exposure.press('Enter');

  const [after = 0] = await brightness(page, await canvasOf(page, game), chest);
  expect(after).toBeGreaterThan(before * 0.7);
  expect(after).toBeLessThan(before * 1.3);
});

test('switches an effect of the picture off and on again while the game runs', async ({ page }) => {
  const game = await openPanel(page, PRACTICE, 1);
  const before = await canvasOf(page, game);
  await open(page, 'Picture');
  const fog = page.getByRole('checkbox', { name: 'fog' });
  await expect(fog).toBeChecked();

  await fog.click();
  const without = await canvasOf(page, game);
  await fog.click();
  const again = await canvasOf(page, game);

  expect(without.equals(before)).toBe(false);
  expect(again.equals(before)).toBe(true);

  // Right after a click, with the panel still open: the keys are the game's again, so Space dodges
  // and leaves the box alone.
  await fog.click();
  const start = await warriorAt(game);
  await page.keyboard.press('Space');
  await run(game, 20);
  expect(await warriorAt(game)).not.toEqual(start);
  await expect(fog).not.toBeChecked();
});

test('lights and puts out a spare fire by the buttons of the panel', async ({ page }) => {
  const game = await openPanel(page, `${PRACTICE}&fires=2`, 1);
  const before = await canvasOf(page, game);
  await open(page, 'Trial fires');

  await page.getByRole('button', { name: 'Light a fire' }).click();
  await expect(page.getByRole('status')).toHaveText('Lit fire 1 of 2');
  expect((await canvasOf(page, game)).equals(before)).toBe(false);

  await page.getByRole('button', { name: 'Put a fire out' }).click();
  await expect(page.getByRole('status')).toHaveText('Put out fire 1 of 2');
});

// Not of the whole frame, as fog is: each is drawn or laid over the frame in its own way. Two a test,
// for every look at the canvas takes seconds in software.
for (const names of [
  ['cone', 'flames'],
  ['shadows', 'dither'],
]) {
  test(`switches ${names.join(' and ')} off and on again while the game runs`, async ({ page }) => {
    const game = await openPanel(page, PRACTICE, 1);
    const before = await canvasOf(page, game);
    await open(page, 'Picture');
    for (const name of names) {
      const box = page.getByRole('checkbox', { name });
      await box.click();
      expect((await canvasOf(page, game)).equals(before), `without ${name}`).toBe(false);
      await box.click();
      expect((await canvasOf(page, game)).equals(before), `with ${name} again`).toBe(true);
    }
  });
}

// The tests above ask for a frame before they look, which would draw a change in any case.
test('draws the paused picture anew by itself after a switch or a number', async ({ page }) => {
  const game = await openPanel(page, PRACTICE, 1);
  const framesDrawn = (): Promise<number> => game.evaluate((hook) => hook.framesDrawn());
  /** Makes a change in the panel, and gives the canvas once the game has drawn it unasked. */
  const after = async (change: () => Promise<void>): Promise<Buffer> => {
    const drawn = await framesDrawn();
    await change();
    await page.waitForFunction((before) => (window.__mastema?.framesDrawn() ?? 0) > before, drawn);
    // Hiding the panel draws nothing on the canvas.
    await page.keyboard.press('Backquote');
    const picture = await page.locator('#view').screenshot();
    await page.keyboard.press('Backquote');
    return picture;
  };
  const before = await canvasOf(page, game);

  await open(page, 'Picture');
  const cone = page.getByRole('checkbox', { name: 'cone' });
  const without = await after(() => cone.click());
  const again = await after(() => cone.click());
  await open(page, 'atmospheres (at once)', 'plain');
  const exposure = field(page, 'exposure');
  const darker = await after(async () => {
    await exposure.fill('0.05');
    await exposure.press('Enter');
  });

  expect(without.equals(before)).toBe(false);
  expect(again.equals(before)).toBe(true);
  expect(darker.equals(before)).toBe(false);
});

test('shows a feel number changed in the panel at once', async ({ page }) => {
  const game = await openPanel(page, PRACTICE, 1);
  await open(page, 'feel (at once)', 'standard', 'flash');
  const glow = field(page, 'glow');
  // A flash that gives off nothing paints the struck one black.
  await glow.fill('0');
  await glow.press('Enter');

  // The mouse over the panel is no cursor to the game, so nothing but this turns him. The Cleave
  // lands on the 29th tick, and the flash lasts 6.
  const hits = await game.evaluate(async (hook, id) => {
    await hook.play([
      { kind: 'aim', character: id, x: -1, z: 0 },
      { kind: 'use', character: id, skill: 'cleave' },
    ]);
    await hook.frame(31);
    return hook.events().filter(({ kind }) => kind === 'hit');
  }, WARRIOR);
  expect(hits).toHaveLength(1);

  const dummy = await game.evaluate((hook, id) => hook.state().characters[id]?.position, DUMMY);
  if (!dummy) throw new Error('The room has a dummy');
  const [spot] = await spotsOf(game, [{ ...dummy, y: dummy.y + 0.6 }]);
  if (!spot) throw new Error('It has a place on the screen');
  await page.keyboard.press('Backquote');
  const [level = 0] = await brightness(page, await page.locator('#view').screenshot(), [spot]);
  expect(level).toBeLessThan(20);
});

test('saves the fight that runs as a file that plays again', async ({ page }) => {
  const game = await openPanel(page, PRACTICE, 1);
  await game.evaluate(async (hook) => {
    await hook.play([{ kind: 'use', character: 0, skill: 'cleave' }]);
    await hook.run(100);
  });

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save this fight' }).click();
  const download = await downloading;

  expect(download.suggestedFilename()).toBe('mastema-fight-seed-1.json');
  const fight = JSON.parse(await readFile(await download.path(), 'utf8')) as Recording;
  expect(fight.commands.length).toBeGreaterThan(0);
  const result = await game.evaluate((hook, file) => hook.replay(file), fight);
  expect(result).toMatchObject({ ticks: 100, differsAt: null });
});
