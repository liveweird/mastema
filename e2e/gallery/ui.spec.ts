// `make ui-pictures`: every screen of the interface at 1280x720 into docs/design/ui/, for
// docs/design/ui.md. It judges nothing and is no part of `make check`. What a picture shows is
// brought about as a player would, or through the debug hook. Four things are not so: the runs of
// "Your runs" are made up, the browser without WebGPU has it taken away, the refused save has its
// rules' version changed, and a figure's file is held back for the picture of the loading.
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

import { expect, type JSHandle, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';

import type { DebugHook } from '../../apps/game/src/debug-hook';
import { SHOTS } from '../../apps/game/src/debug/shots';
import type { Command } from '../../packages/sim/src/index';
import { openGame } from '../game';
import { test } from '../test';

const INTO = resolve(import.meta.dirname, '../../docs/design/ui');
/** The size of the window, and so of every picture. */
const SIZE = 'width=1280&height=720';
/** A run that nobody looks at, which is cheap to draw. */
const SMALL = 'width=160&height=90';
const PLAYER = 0;
const FOE = 1;

test.beforeAll(async () => {
  await mkdir(INTO, { recursive: true });
});

/** Takes the window as it is: the canvas and all that lies over it. */
async function take(page: Page, name: string): Promise<void> {
  const picture = await page.screenshot({ caret: 'initial' });
  // A palette of 256 colours, so that all pictures together stay small in the repository.
  await sharp(picture)
    .png({ palette: true, quality: 90, effort: 10, compressionLevel: 9 })
    .toFile(resolve(INTO, `${name}.png`));
}

/** Lets so many frames of the page go by, so that what has changed is drawn. */
const frames = (page: Page, count = 3): Promise<void> =>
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

async function title(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mastema' })).toBeVisible();
}

const button = (of: Page | Locator, name: string): Locator =>
  of.getByRole('button', { name, exact: true });

const dialog = (page: Page, name: string): Locator => page.getByRole('dialog', { name });

test('the title and what it opens', async ({ page }) => {
  await title(page);
  await expect(button(page, 'Enter the dungeon')).toBeEnabled();
  await take(page, 'title');

  // Another class and level, and a number that is none.
  await page.getByText('Hunter', { exact: true }).click();
  await page.getByText('Easy', { exact: true }).click();
  const dungeon = page.getByLabel('Dungeon', { exact: true });
  await dungeon.fill('seven');
  await dungeon.press('Enter');
  await expect(page.getByRole('alert')).toContainText('A dungeon is a whole number');
  await take(page, 'title-choices');

  await title(page);
  await button(page, 'Your runs').click();
  await expect(dialog(page, 'Your runs')).toBeVisible();
  await take(page, 'runs-empty');

  // Made up: what a record of a few runs looks like.
  const run = (
    id: number,
    playerClass: string,
    outcome: string,
    more: Readonly<Record<string, unknown>> = {},
  ) => ({
    id: `picture-${String(id)}`,
    playerClass,
    dungeon: 1000 + id * 37,
    outcome,
    taken: id % 3,
    treasures: 3,
    worth: (id % 3) * 175,
    ticks: 60 * (95 + id * 61),
    began: `2026-12-${String(10 + id)}T12:00:00.000Z`,
    ...more,
  });
  const record = [
    run(1, 'warrior', 'died'),
    run(2, 'warrior', 'escaped'),
    run(3, 'rogue', 'givenUp', { level: 'easy' }),
    run(4, 'hunter', 'died', { level: 'hard' }),
    run(5, 'rogue', 'escaped'),
    run(6, 'hunter', 'escaped'),
    run(7, 'warrior', 'died', { level: 'hard' }),
    run(8, 'rogue', 'died'),
  ];
  await page.evaluate((text) => {
    localStorage.setItem('mastema.record', text);
  }, JSON.stringify(record));
  await title(page);
  await button(page, 'Your runs').click();
  await expect(dialog(page, 'Your runs').getByRole('listitem')).toHaveCount(record.length);
  await take(page, 'runs');
  await page.keyboard.press('Escape');

  await button(page, 'Settings').click();
  await expect(dialog(page, 'Settings')).toBeVisible();
  await take(page, 'settings-title');
  const keys = dialog(page, 'Keys');
  await button(dialog(page, 'Settings'), 'Keys').click();
  await expect(keys).toBeVisible();
  await take(page, 'keys');
  // A row that waits, and the key of another act, which is refused.
  await keys.getByRole('button', { name: /^Dodge/ }).click();
  await page.keyboard.press('KeyC');
  await expect(keys.getByRole('status')).toContainText('C is taken by Sneak.');
  await take(page, 'keys-waiting');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(keys).toBeHidden();
  await page.keyboard.press('Escape');

  await button(page, 'How to play').click();
  const how = dialog(page, 'How to play');
  await expect(how).toBeVisible();
  await take(page, 'how-to-play');
  await page.keyboard.press('End');
  await frames(page, 30);
  await take(page, 'how-to-play-end');
  await page.keyboard.press('Escape');

  await button(page, 'Credits').click();
  await expect(dialog(page, 'Credits')).toBeVisible();
  await take(page, 'credits');
});

test('the models', async ({ page }) => {
  const game = await openGame(page, `models=orc-brute&paused=1&hud=1&${SIZE}`);
  await game.evaluate((hook) => hook.frame(40));
  await expect(page.getByRole('navigation', { name: 'Models' })).toBeVisible();
  await take(page, 'models');
});

test('the title of a browser that cannot draw a run', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined });
  });
  await title(page);
  await expect(button(page, 'Enter the dungeon')).toBeDisabled();
  await take(page, 'title-no-webgpu');
});

test('the loading', async ({ page }) => {
  // The figures never arrive, so the loading stays at their step.
  await page.route(
    (url) => /warrior.*\.glb$/.test(url.pathname),
    () => undefined,
  );
  await page.goto(`/?dungeon=1&${SIZE}`);
  await expect(page.getByRole('status')).toHaveText('Bringing in the figures', { timeout: 60_000 });
  await take(page, 'loading');
});

test('the pause menu and the saved run', async ({ page }) => {
  const goesOn = (from: number): Promise<unknown> =>
    page.waitForFunction((tick) => (window.__mastema?.tick ?? 0) > tick, from, {
      timeout: 120_000,
    });
  const menu = dialog(page, 'Paused');
  const halt = async (): Promise<void> => {
    await page.keyboard.press('Escape');
    await expect(menu).toBeVisible({ timeout: 60_000 });
    await frames(page);
  };

  await openGame(page, 'dungeon=1');
  await goesOn(60);
  await halt();
  await take(page, 'pause-menu');
  await button(menu, 'Settings').click();
  const settings = dialog(page, 'Settings');
  await expect(settings).toBeVisible();
  await take(page, 'settings-pause');
  await button(settings, 'Close').click();
  await button(menu, 'Camera').click();
  await expect(dialog(page, 'Camera')).toBeVisible();
  await frames(page);
  await take(page, 'camera-mode');
  await page.keyboard.press('Escape');
  await expect(menu).toBeVisible();
  await page.keyboard.press('KeyU');
  await frames(page);
  // At its brightest, for it fades from the moment that it shows.
  await page.evaluate(() => {
    for (const fading of document.getAnimations()) {
      fading.pause();
      fading.currentTime = 0;
    }
  });
  await take(page, 'no-interface');
  await page.keyboard.press('KeyU');
  await button(menu, 'To the title').click();

  const goOn = button(page, 'Continue');
  await expect(goOn).toBeFocused();
  await take(page, 'title-saved-run');
  await button(page, 'Enter the dungeon').click();
  await expect(dialog(page, 'Give up your run?')).toBeVisible();
  await take(page, 'give-up');
  await page.keyboard.press('Escape');

  // The run is exported, another one is saved in its place, and the export is taken in again.
  await button(page, 'Your runs').click();
  const runs = dialog(page, 'Your runs');
  const downloaded = page.waitForEvent('download');
  await button(runs, 'Export').click();
  const file = await (await downloaded).path();
  await page.evaluate(() => {
    localStorage.clear();
  });
  await openGame(page, `dungeon=2&${SMALL}`);
  await goesOn(30);
  await halt();
  await button(menu, 'To the title').click();
  await expect(goOn).toBeFocused();
  await button(page, 'Your runs').click();
  await runs.getByLabel('A file to import').setInputFiles(file);
  await expect(dialog(page, 'Which run do you keep?')).toBeVisible();
  await take(page, 'which-run');

  // As after an update of the game that changed its rules.
  await page.evaluate(() => {
    const head = JSON.parse(localStorage.getItem('mastema.run') ?? '{}') as Record<string, unknown>;
    localStorage.setItem('mastema.run', JSON.stringify({ ...head, rulesVersion: 0 }));
  });
  await title(page);
  await expect(button(page, 'Forget it')).toBeVisible();
  await take(page, 'title-refused-run');
});

/** A paused game with its HUD, on the tick `tick`. */
async function paused(page: Page, query: string, tick: number): Promise<JSHandle<DebugHook>> {
  const game = await openGame(page, `${query}&paused=1&hud=1&${SIZE}`);
  await game.evaluate((hook, to) => hook.frame(to), tick);
  // The same tick once more: the first frame may have been drawn before everything was ready.
  await game.evaluate((hook, to) => hook.frame(to), tick);
  return game;
}

const play = (game: JSHandle<DebugHook>, commands: readonly Command[]): Promise<void> =>
  game.evaluate((hook, given) => hook.play(given), commands);

const on = (game: JSHandle<DebugHook>, ticks: number): Promise<void> =>
  game.evaluate((hook, more) => hook.frame(hook.tick + more), ticks);

test('the HUD of each class', async ({ page }) => {
  // On Easy the Warrior starts with two potions, so their slot shows a count.
  await paused(page, 'dungeon=1&level=easy', 30);
  await take(page, 'hud-warrior');
  await paused(page, 'dungeon=1&class=hunter', 30);
  await take(page, 'hud-hunter');

  const game = await paused(page, 'dungeon=1&class=rogue', 30);
  await take(page, 'hud-rogue');
  await play(game, [{ kind: 'move', character: PLAYER, x: 0, z: 0, pace: 'sneak' }]);
  await on(game, 2);
  await take(page, 'hud-sneaking');
});

test('the HUD in a fight', async ({ page }) => {
  const game = await paused(page, 'fight=orc-brute&seed=1', 0);
  // He runs at the brute, stops 6 m before it and waits for its Slam, which wounds his head. Then he
  // walks up to it and strikes with his shield, which has to cool down.
  await game.evaluate(
    async (hook, { him, it }) => {
      let wounded = 0;
      while (hook.tick < 1500) {
        const [warrior, brute] = [hook.state().characters[him], hook.state().characters[it]];
        if (!warrior || !brute) throw new Error('Somebody is missing');
        const x = brute.position.x - warrior.position.x;
        const z = brute.position.z - warrior.position.z;
        const away = Math.hypot(x, z);
        const aim = {
          kind: 'aim',
          character: him,
          x: brute.position.x,
          z: brute.position.z,
        } as const;
        const walk = { kind: 'move', character: him, x, z } as const;
        const stand = { kind: 'move', character: him, x: 0, z: 0, pace: 'walk' } as const;
        if (!wounded) {
          if (hook.tick === 0) await hook.play([aim, { ...walk, pace: 'run' }]);
          else if (away < 6) await hook.play([stand]);
          if (warrior.effects.some(({ effect }) => effect === 'head-wound')) wounded = hook.tick;
        } else if (hook.tick > wounded + 54) {
          if (away > 1.5) await hook.play([aim, { ...walk, pace: 'walk' }]);
          else {
            await hook.play([aim, stand, { kind: 'use', character: him, skill: 'shield-bash' }]);
            if (hook.events().some((e) => e.kind === 'hit' && e.character === it)) return;
          }
        }
        await hook.run(hook.tick + 1);
      }
      throw new Error('His shield never strikes');
    },
    { him: PLAYER, it: FOE },
  );
  await on(game, 35);
  // Again, too soon: the slot says no. And another blow, whose slot is lit while it runs.
  await play(game, [{ kind: 'use', character: PLAYER, skill: 'shield-bash' }]);
  await on(game, 1);
  await play(game, [{ kind: 'use', character: PLAYER, skill: 'cleave' }]);
  await on(game, 8);
  await take(page, 'hud-fight');

  // The brute is sent off, and he bandages himself.
  const sendOff = (ticks: number): Promise<void> =>
    game.evaluate(
      async (hook, { it, ticks }) => {
        const to = hook.tick + ticks;
        while (hook.tick < to) {
          await hook.play([
            { kind: 'move', character: it, x: -1, z: 0.3, pace: 'run' },
            { kind: 'aim', character: it, x: -600, z: 0 },
          ]);
          await hook.run(hook.tick + 1);
        }
        await hook.frame(to);
      },
      { it: FOE, ticks },
    );
  await play(game, [{ kind: 'move', character: PLAYER, x: 0, z: 0, pace: 'walk' }]);
  await sendOff(90);
  await play(game, [{ kind: 'use', character: PLAYER, skill: 'bandage' }]);
  await sendOff(75);
  await expect(page.getByRole('progressbar', { name: 'Bandage' })).toBeVisible();
  await take(page, 'hud-channel');
});

test('the line of the free hand, and the frame-time line', async ({ page }) => {
  // The line shows only while the game runs: the Warrior starts with a door in his hand.
  await openGame(page, 'room=doors&readout=1');
  await expect(page.locator('#vitals .hand')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#readout')).toContainText('draws', { timeout: 60_000 });
  await page.keyboard.press('KeyM');
  await expect(page.getByRole('img', { name: 'Sound is off' })).toBeVisible();
  await take(page, 'hud-free-hand');
});

test('the end of a run', async ({ page }) => {
  const game = await paused(page, 'fight=warband&seed=1', 0);
  // He stands still until they have killed him.
  await game.evaluate(async (hook, him) => {
    while (!hook.state().characters[him]?.dead) {
      if (hook.tick > 60 * 180) throw new Error('He does not die');
      await hook.run(hook.tick + 30);
    }
    await hook.frame(hook.tick + 90);
  }, PLAYER);
  const end = dialog(page, 'You have died');
  await end.getByRole('button', { name: /^Fight again/ }).hover();
  await take(page, 'end-death');

  const { tick = 0 } = SHOTS['dungeon-exit'] ?? {};
  const out = await openGame(page, `shot=dungeon-exit&${SIZE}`);
  await play(out, [{ kind: 'interact', character: PLAYER }]);
  await out.evaluate((hook, to) => hook.frame(to), tick + 122);
  await expect(dialog(page, 'You are out')).toBeVisible();
  await page.mouse.move(0, 0);
  await take(page, 'end-escape');
});

test.describe('the screen of a crash', () => {
  // A tick that throws, on purpose.
  test.use({ expectedErrors: /There is no character 99/ });

  test('lies over the game', async ({ page }) => {
    const game = await openGame(page, 'room=torch-room');
    await play(game, [{ kind: 'drop', character: 99 }]);
    await expect(dialog(page, 'The game has failed')).toBeVisible({ timeout: 60_000 });
    await take(page, 'crash');
  });
});
