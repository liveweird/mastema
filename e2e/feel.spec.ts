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

test('draws a struck figure alight and shaken, the same way from run to run', async ({ page }) => {
  const query = 'room=practice&width=640&height=360&paused=1&seed=1';
  // The body of the dummy as the camera sees it.
  const DUMMY = { x: 0.441, y: 0.42 };
  const pictureOfTheBlow = async () => {
    const game = await openGame(page, query);
    await cleaveTo(game, 27);
    await game.evaluate((hook) => hook.frame(28));
    const tick = await game.evaluate(
      (hook) => hook.events().find((event) => event.kind === 'hit')?.tick,
    );
    return { game, tick, picture: await page.locator('canvas').screenshot() };
  };

  const first = await pictureOfTheBlow();
  const again = await pictureOfTheBlow();

  expect(first.tick).toBe(28);
  expect(again.picture.equals(first.picture)).toBe(true);

  await again.game.evaluate((hook) => hook.frame(45));
  const after = await page.locator('canvas').screenshot();
  const [struck = 0] = await brightness(page, first.picture, [DUMMY]);
  const [later = 0] = await brightness(page, after, [DUMMY]);
  expect(struck).toBeGreaterThan(later + 80);
});

// Frame by frame by a clock of the test's own, so that nothing hangs on the speed of the machine.
test('holds still at a blow while it runs by itself, and then goes on', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.goto('/?room=practice&width=160&height=90');
  await page.waitForFunction(() => window.__mastema !== undefined);
  await startAudio(page);
  // Until now the clock ran with the real one. From here on only the test moves it.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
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
