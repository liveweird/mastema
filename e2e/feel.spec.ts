import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { brightness, openGame } from './game';
import { test } from './test';

/** The Warrior's id in the practice room. */
const WARRIOR = 0;
const PRACTICE = 'room=practice&width=320&height=180&paused=1&seed=1';

/** The Warrior swings at the dummy, which stands in reach, and the run goes on to `tick`. */
async function cleaveTo(game: JSHandle<DebugHook>, tick: number): Promise<void> {
  await game.evaluate(
    async (hook, { id, to }) => {
      await hook.play([{ kind: 'use', character: id, skill: 'cleave' }]);
      await hook.run(to);
    },
    { id: WARRIOR, to: tick },
  );
}

/** A key that is bound to nothing: it only starts the audio, as a player's first key would. */
const startAudio = (page: Page): Promise<void> => page.keyboard.press('KeyZ');

test('sounds a fight from the call to the blow, with the audio open', async ({ page }) => {
  // Counts the voices that the real audio is asked for: each has a panner of its own.
  await page.addInitScript(() => {
    const create = Reflect.get(AudioContext.prototype, 'createStereoPanner');
    AudioContext.prototype.createStereoPanner = function () {
      document.body.dataset['voices'] = String(Number(document.body.dataset['voices'] ?? 0) + 1);
      return create.call(this);
    };
  });
  const game = await openGame(page, PRACTICE);
  await startAudio(page);
  await page.keyboard.press('KeyM');
  await page.keyboard.press('KeyM');

  await cleaveTo(game, 360);

  const sounds = await game.evaluate((hook) => hook.sounds());
  expect(sounds).toEqual(expect.arrayContaining(['windup', 'swing', 'hit', 'callStab']));
  expect(sounds).toContain('callLunge');
  expect(sounds.indexOf('callStab')).toBeLessThan(sounds.lastIndexOf('hit'));
  await expect(page.locator('body')).toHaveAttribute('data-voices', String(sounds.length));
});

/**
 * How far the second picture is moved from the first, in pixels: the one small move that best explains
 * the difference between the two, by the slopes of the first (the method of Lucas and Kanade). Only
 * the upper part is looked at, where nothing stands but the walls. Each point is taken as a share of
 * the mean, so that a flicker of the light counts for little.
 */
async function moved(page: Page, from: Buffer, to: Buffer): Promise<number> {
  return page.evaluate(
    async (pictures) => {
      const [before, after] = await Promise.all(
        pictures.map(async (png) => {
          const image = new Image();
          image.src = `data:image/png;base64,${png}`;
          await image.decode();
          const copy = document.createElement('canvas');
          copy.width = image.width;
          copy.height = Math.round(image.height * 0.35);
          const context = copy.getContext('2d');
          if (!context) throw new Error('2D canvas is not available');
          context.drawImage(image, 0, 0);
          const { data, width, height } = context.getImageData(0, 0, copy.width, copy.height);
          const reds = Array.from({ length: width * height }, (_, i) => data[i * 4] ?? 0);
          const mean = reds.reduce((sum, red) => sum + red, 0) / reds.length;
          return { width, height, light: reds.map((red) => red / mean) };
        }),
      );
      if (!before || !after) throw new Error('Two pictures are needed');
      const { width, height, light } = before;
      let [xx, xy, yy, xt, yt] = [0, 0, 0, 0, 0];
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const i = y * width + x;
          const slopeX = ((light[i + 1] ?? 0) - (light[i - 1] ?? 0)) / 2;
          const slopeY = ((light[i + width] ?? 0) - (light[i - width] ?? 0)) / 2;
          const change = (after.light[i] ?? 0) - (light[i] ?? 0);
          xx += slopeX * slopeX;
          xy += slopeX * slopeY;
          yy += slopeY * slopeY;
          xt += slopeX * change;
          yt += slopeY * change;
        }
      }
      const area = xx * yy - xy * xy;
      return Math.hypot((yy * xt - xy * yt) / area, (xx * yt - xy * xt) / area);
    },
    [from, to].map((picture) => picture.toString('base64')),
  );
}

test('draws a struck figure alight and shaken, the same way from run to run', async ({ page }) => {
  const query = 'room=practice&width=640&height=360&paused=1&seed=1';
  // The body of the dummy as the camera sees it.
  const DUMMY = { x: 0.441, y: 0.42 };
  const pictureOfTheBlow = async () => {
    const game = await openGame(page, query);
    await cleaveTo(game, 24);
    await game.evaluate((hook) => hook.frame(25));
    const tick = await game.evaluate(
      (hook) => hook.events().find((event) => event.kind === 'hit')?.tick,
    );
    return { game, tick, picture: await page.locator('canvas').screenshot() };
  };

  const first = await pictureOfTheBlow();
  const again = await pictureOfTheBlow();

  expect(first.tick).toBe(25);
  expect(again.picture.equals(first.picture)).toBe(true);

  await again.game.evaluate((hook) => hook.frame(45));
  const after = await page.locator('canvas').screenshot();
  const [struck = 0] = await brightness(page, first.picture, [DUMMY]);
  const [later = 0] = await brightness(page, after, [DUMMY]);
  expect(struck).toBeGreaterThan(later + 80);
});

test('shakes the camera for half a second after a blow', async ({ page }) => {
  const game = await openGame(page, 'room=practice&width=640&height=360&paused=1&seed=1');
  await cleaveTo(game, 24);
  const pictureOf = async (tick: number): Promise<Buffer> => {
    await game.evaluate((hook, to) => hook.frame(to), tick);
    return page.locator('canvas').screenshot();
  };

  // The blow lands on tick 25. Nobody walks, so only the shake moves the walls.
  const shaken = [];
  for (let tick = 25; tick <= 31; tick += 2) shaken.push(await pictureOf(tick));
  const still = await pictureOf(60);
  const calm = await moved(page, still, await pictureOf(64));
  const moves = [];
  for (const picture of shaken) moves.push(await moved(page, still, picture));

  expect(calm).toBeLessThan(0.05);
  expect(Math.max(...moves)).toBeGreaterThan(0.4);
});

// Frame by frame by a clock of the test's own, so that nothing hangs on the speed of the machine.
test('holds still at a blow while it runs by itself, and then goes on', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.goto('/?room=practice&width=160&height=90');
  await page.waitForFunction(() => window.__mastema !== undefined);
  await startAudio(page);
  // Until now the clock ran with the real one. From here on only the test moves it. A minute ahead,
  // for it cannot go back, however slow the machine is; the game takes that for one slow frame.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000));
  const tick = (): Promise<number> => page.evaluate(() => window.__mastema?.tick ?? 0);
  const paused = await tick();
  const nextBlow = (): Promise<number | undefined> =>
    page.evaluate(
      (after) => window.__mastema?.events().find((e) => e.kind === 'hit' && e.tick > after)?.tick,
      paused,
    );

  // The dummy strikes every two seconds.
  const ticks: number[] = [];
  let blow: number | undefined;
  while (blow === undefined || (ticks.at(-1) ?? 0) < blow + 5) {
    await page.clock.runFor(16);
    ticks.push(await tick());
    blow ??= await nextBlow();
  }

  const sounds = await page.evaluate(() => window.__mastema?.sounds());
  expect(sounds).toContain('hit');
  // A hit holds for 0.07 s, which is more than four frames. Without a hold it would be one.
  expect(ticks.filter((at) => at === blow).length).toBeGreaterThanOrEqual(4);
});

test('runs slower while the Cleave is held to be placed, and strikes once it is let go', async ({
  page,
}) => {
  await page.clock.install({ time: 0 });
  await page.goto('/?room=duel&width=160&height=90&seed=1');
  await page.waitForFunction(() => window.__mastema !== undefined);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000));
  const ticksIn = async (frames: number): Promise<number> => {
    const tick = (): Promise<number> => page.evaluate(() => window.__mastema?.tick ?? 0);
    const from = await tick();
    for (let i = 0; i < frames; i++) await page.clock.runFor(16);
    return (await tick()) - from;
  };
  const struck = () =>
    page.evaluate(() => window.__mastema?.events().some(({ kind }) => kind === 'skillStarted'));

  const before = await ticksIn(40);
  await page.mouse.move(80, 45);
  await page.mouse.down();
  await ticksIn(10);
  const held = await ticksIn(40);
  expect(await struck()).toBe(false);
  await page.mouse.up();
  await ticksIn(10);
  const after = await ticksIn(40);

  expect(before).toBeGreaterThan(35);
  // A quarter of the usual speed.
  expect(held).toBeGreaterThan(7);
  expect(held).toBeLessThan(13);
  expect(after).toBeGreaterThan(35);
  expect(await struck()).toBe(true);
});

test('holds still longer at a parry, and rings', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.goto('/?room=practice&width=160&height=90&seed=1');
  await page.waitForFunction(() => window.__mastema !== undefined);
  await startAudio(page);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 60_000));
  /** The tick, the one on which the dummy's running blow can land, and the one of a parry. */
  const look = () =>
    page.evaluate(() => {
      const hook = window.__mastema;
      const combat = hook?.state().characters[1]?.combat;
      return {
        tick: hook?.tick ?? 0,
        blow: combat?.action === 'attack' ? combat.activeAt : undefined,
        parried: hook?.events().find((event) => event.kind === 'parried')?.tick,
      };
    });

  const ticks: number[] = [];
  let raised = false;
  let parried: number | undefined;
  while (parried === undefined || (ticks.at(-1) ?? 0) < parried + 5) {
    await page.clock.runFor(16);
    const seen = await look();
    ticks.push(seen.tick);
    parried ??= seen.parried;
    // The guard goes up a few ticks before the blow, in the parry window.
    if (!raised && seen.blow !== undefined && seen.blow - seen.tick <= 8) {
      // The mouse stays where it has been all along, so the Warrior does not turn.
      await page.mouse.down({ button: 'right' });
      raised = true;
    }
  }

  const sounds = await page.evaluate(() => window.__mastema?.sounds());
  expect(sounds).toContain('parry');
  expect(sounds).not.toContain('hit');
  // A parry holds for 0.12 s, which is more than seven frames.
  expect(ticks.filter((at) => at === parried).length).toBeGreaterThanOrEqual(7);
});
