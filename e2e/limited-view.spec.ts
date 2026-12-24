// What the player is shown of the goblin: only what the Warrior sees, hears and remembers.
import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Command } from '../packages/sim/src/index';
import { openGame } from './game';
import { test } from './test';

const WARRIOR = 0;
const GOBLIN = 1;
const DUEL = 'room=duel&width=320&height=180&paused=1&seed=1';

const play = (game: JSHandle<DebugHook>, commands: Command[]): Promise<void> =>
  game.evaluate((hook, given) => hook.play(given), commands);

const run = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.run(to), tick);

const frame = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.frame(to), tick);

/** What the last frame has of the goblin. */
const shown = (game: JSHandle<DebugHook>) =>
  game.evaluate((hook, id) => hook.shown()?.[id], GOBLIN);

const picture = (page: Page): Promise<Buffer> => page.locator('canvas').screenshot();

const towards = (x: number, z: number): Command => ({ kind: 'aim', character: WARRIOR, x, z });

/** Walks round the pillar, looking at the goblin, and gives the first tick on which he sees it. */
async function walkToSeeIt(game: JSHandle<DebugHook>): Promise<number> {
  await play(game, [
    towards(-4, -3.5),
    { kind: 'move', character: WARRIOR, x: -1, z: 0.15, pace: 'walk' },
  ]);
  return game.evaluate(
    async (hook, { him, it }) => {
      while (hook.tick < 600) {
        await hook.run(hook.tick + 1);
        if (hook.state().characters[him]?.senses.others[it]?.seen) return hook.tick;
      }
      throw new Error('He never sees it');
    },
    { him: WARRIOR, it: GOBLIN },
  );
}

/** The first tick from now on which he does not see it. */
const loseIt = (game: JSHandle<DebugHook>): Promise<number> =>
  game.evaluate(
    async (hook, { him, it }) => {
      while (hook.tick < 900) {
        await hook.run(hook.tick + 1);
        if (!hook.state().characters[him]?.senses.others[it]?.seen) return hook.tick;
      }
      throw new Error('He never loses it');
    },
    { him: WARRIOR, it: GOBLIN },
  );

test('draws the goblin once he sees it, and leaves a mark when he turns away', async ({ page }) => {
  const game = await openGame(page, DUEL);
  await frame(game, 1);
  expect(await shown(game)).toEqual({ id: GOBLIN, share: 0, mark: null, at: null });

  const sighted = await walkToSeeIt(game);
  await frame(game, sighted);
  expect((await shown(game))?.share).toBeCloseTo(1 / 9, 5);
  await frame(game, sighted + 8);
  expect(await shown(game)).toMatchObject({ share: 1, mark: null });

  await play(game, [
    towards(60, 3),
    { kind: 'move', character: WARRIOR, x: 0, z: 0, pace: 'walk' },
  ]);
  const lost = await loseIt(game);
  await frame(game, lost + 16);
  expect((await shown(game))?.share).toBeGreaterThan(0);
  await frame(game, lost + 17);
  expect(await shown(game)).toMatchObject({ share: 0, mark: 'remembered' });
});

test('leaves a body and its bar where he last saw it, while it walks on', async ({ page }) => {
  const game = await openGame(page, 'room=practice&width=320&height=180&paused=1&seed=1&hud=1');
  await play(game, [{ kind: 'use', character: WARRIOR, skill: 'cleave' }]);
  await run(game, 60);
  /** Lets the goblin walk off for so many ticks, or until he does not see it, and draws. */
  const walk = (ticks: number, whileSeen: boolean): Promise<void> =>
    game.evaluate(
      async (hook, { him, it, ticks, whileSeen }) => {
        for (let i = 0; i < ticks; i++) {
          await hook.play([
            { kind: 'move', character: it, x: 0.2, z: 1, pace: 'walk' },
            { kind: 'aim', character: it, x: 0, z: 60 },
          ]);
          await hook.run(hook.tick + 1);
          const seen = hook.state().characters[him]?.senses.others[it]?.seen === true;
          if (whileSeen && !seen) break;
        }
        await hook.frame(hook.tick);
      },
      { him: WARRIOR, it: GOBLIN, ticks, whileSeen },
    );
  const now = async () => {
    const { at = null } = (await shown(game)) ?? {};
    const truly = await game.evaluate((hook, id) => {
      return hook.state().characters[id]?.position;
    }, GOBLIN);
    return { at, truly, bar: await page.locator('.foe').boundingBox() };
  };
  await walk(20, true);
  const seen = await now();
  expect(seen.at).toEqual(seen.truly);
  expect(seen.bar).not.toBeNull();

  await play(game, [towards(60, 0)]);
  await walk(200, true);
  const from = await now();
  await walk(12, false);
  const later = await now();

  expect((await shown(game))?.share).toBeGreaterThan(0);
  expect(later.at).toEqual(from.at);
  expect(later.bar).toEqual(from.bar);
  expect(later.truly?.z).toBeGreaterThan((from.truly?.z ?? 0) + 0.2);
});

// The picture itself, and not what the hook says of it. The goblin stands or walks on a lit floor
// that the camera sees.
test('gives nothing away of a goblin that he neither sees nor hears', async ({ page }) => {
  const pictureOf = async (walks: boolean) => {
    const game = await openGame(page, `${DUEL}&hud=1`);
    await play(game, [towards(60, 0)]);
    await game.evaluate(
      async (hook, { it, walks }) => {
        while (hook.tick < 40) {
          if (walks) {
            await hook.play([
              { kind: 'move', character: it, x: 0, z: 1, pace: 'walk' },
              { kind: 'aim', character: it, x: -4, z: 60 },
            ]);
          }
          await hook.run(hook.tick + 1);
        }
        await hook.frame(hook.tick);
      },
      { it: GOBLIN, walks },
    );
    const z = await game.evaluate((hook, id) => hook.state().characters[id]?.position.z, GOBLIN);
    return {
      z,
      // The page, for the bars lie over the canvas.
      picture: await page.screenshot(),
      sounds: await game.evaluate((hook) => hook.sounds()),
    };
  };

  const stood = await pictureOf(false);
  const walked = await pictureOf(true);

  expect(walked.z).toBeGreaterThan((stood.z ?? 0) + 1);
  expect(walked.picture.equals(stood.picture)).toBe(true);
  expect(walked.sounds).toEqual([]);
});

test('shows a goblin that runs behind him as rings, and sounds its steps only from then', async ({
  page,
}) => {
  const game = await openGame(page, DUEL);
  await play(game, [towards(60, 0)]);
  /** The goblin goes east, towards his back. */
  const go = (pace: 'walk' | 'run', to: number): Promise<void> =>
    game.evaluate(
      async (hook, { it, pace, to }) => {
        while (hook.tick < to) {
          await hook.play([
            { kind: 'move', character: it, x: 1, z: 0, pace },
            { kind: 'aim', character: it, x: 60, z: -3.5 },
          ]);
          await hook.run(hook.tick + 1);
        }
        await hook.frame(to);
      },
      { it: GOBLIN, pace, to },
    );

  await go('walk', 50);
  expect(await shown(game)).toEqual({ id: GOBLIN, share: 0, mark: null, at: null });
  expect(await game.evaluate((hook) => hook.sounds())).toEqual([]);

  await go('run', 80);
  expect(await shown(game)).toMatchObject({ share: 0, mark: 'heard', at: null });
  expect(await game.evaluate((hook) => hook.sounds())).toContain('stepRun');
});

// docs/milestones/m2.md, decision 2.
test('shows the blow that kills him, and the one who struck it', async ({ page }) => {
  const game = await openGame(page, 'room=practice&width=320&height=180&paused=1&seed=1');
  const died = await game.evaluate(async (hook, him) => {
    while (hook.tick < 3000) {
      await hook.run(hook.tick + 1);
      if (hook.state().characters[him]?.dead) return hook.tick;
    }
    throw new Error('He never dies');
  }, WARRIOR);
  await frame(game, died);
  const place = () => game.evaluate((hook, id) => hook.state().characters[id]?.position, GOBLIN);
  expect(await shown(game)).toMatchObject({ share: 1, mark: null, at: await place() });

  await frame(game, died + 60);
  expect(await shown(game)).toMatchObject({ share: 1, mark: null, at: await place() });
});

test('draws the edges of the sight cone, unless `off=cone` takes them away', async ({ page }) => {
  const pictureOf = async (more: string): Promise<Buffer> => {
    await frame(await openGame(page, DUEL + more), 1);
    return picture(page);
  };
  const plain = await pictureOf('');

  expect((await pictureOf('&off=cone')).equals(plain)).toBe(false);
});

for (const figures of ['models', 'shapes']) {
  test(`draws a fading body by its tick alone, whatever was drawn before: ${figures}`, async ({
    page,
  }) => {
    /** Draws it half gone; before that nothing, or every third tick since he saw it. */
    const pictureAt = async (every: boolean): Promise<Buffer> => {
      const game = await openGame(page, `${DUEL}&figures=${figures}`);
      const sighted = await walkToSeeIt(game);
      for (let tick = sighted; tick <= sighted + 12; tick += 3) {
        await (every ? frame(game, tick) : run(game, tick));
      }
      await play(game, [towards(60, 3)]);
      const lost = await loseIt(game);
      for (let tick = lost; tick < lost + 9; tick += 3) {
        await (every ? frame(game, tick) : run(game, tick));
      }
      await frame(game, lost + 9);
      const { share = 0 } = (await shown(game)) ?? {};
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThan(1);
      return picture(page);
    };

    expect((await pictureAt(true)).equals(await pictureAt(false))).toBe(true);
  });
}

test('starts a new fight with nothing left of the one before', async ({ page }) => {
  const game = await openGame(page, 'room=practice&width=320&height=180&paused=1&seed=1&hud=1');
  await frame(game, 1);
  const start = await picture(page);
  await frame(game, 900);
  await page.keyboard.press('KeyR');
  await frame(game, 0);
  expect(await shown(game)).toEqual({ id: GOBLIN, share: 0, mark: null, at: null });

  await frame(game, 1);
  expect((await picture(page)).equals(start)).toBe(true);
});

test('hides nobody in a room without a player', async ({ page }) => {
  const game = await openGame(page, 'room=torch-room&width=160&height=90&paused=1');
  expect(await game.evaluate((hook) => hook.shown())).toEqual([]);
});
