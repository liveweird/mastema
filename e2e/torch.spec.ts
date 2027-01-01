// The torch once it has left the hand: what it lights and what shadow it casts, and what the HUD says
// of it. docs/design/look.md says what is drawn.
import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Point } from '../packages/sim/src/index';
import { brightness, openGame, spotsOf } from './game';
import { test } from './test';

const SMALL = 'room=catacomb&width=640&height=360&paused=1&seed=1';

/**
 * The Warrior lets his torch fall and walks this way for 1.5 m, then stands until the tick.
 * Only that tick is drawn.
 */
const dropAndStepAway = (game: JSHandle<DebugHook>, x: number, z: number, tick: number) =>
  game.evaluate(
    async (hook, { x, z, tick }) => {
      await hook.play([
        { kind: 'drop', character: 0 },
        { kind: 'move', character: 0, x, z, pace: 'walk' },
      ]);
      await hook.run(27);
      await hook.play([{ kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }]);
      await hook.frame(tick);
    },
    { x, z, tick },
  );

test('draws the torch that the Warrior let fall as before', async ({ page }) => {
  const game = await openGame(page, `${SMALL}&atlas=2048`);
  await dropAndStepAway(game, -1, 1, 90);

  // After an intended change to the look, run `make e2e-update SPEC=torch` and give the reason in the
  // pull request. The limits are those of the torch room (docs/adr/0003).
  await expect(page.locator('canvas')).toHaveScreenshot('torch.png', {
    threshold: 0.02,
    maxDiffPixels: 10,
  });
});

/** How bright the floor is at a place after that, and the light level there. */
async function floorAt(page: Page, figures: 'models' | 'shapes', place: Point) {
  const game = await openGame(page, `${SMALL}&figures=${figures}&off=fog,bloom,occlusion,soft`);
  await dropAndStepAway(game, -1, 1, 60);
  const picture = await page.locator('canvas').screenshot();
  const [bright = 0] = await brightness(page, picture, await spotsOf(game, [place]));
  const level = await game.evaluate((hook, { x, y, z }) => hook.lightLevelAt(x, y, z), place);
  return { bright, level };
}

// While he holds it, he casts none from it (e2e/characters.spec.ts).
test('casts a shadow of the Warrior from the torch that he let fall', async ({ page }) => {
  // Beyond him, as the torch on the floor sees him. The plain shapes cast no shadow.
  const beyond = { x: 6.25, y: 0, z: 1.75 };
  const models = await floorAt(page, 'models', beyond);
  const shapes = await floorAt(page, 'shapes', beyond);
  console.table({ models, shapes });

  expect(models.bright).toBeLessThan(shapes.bright * 0.7);
  expect(models.level).toBe(shapes.level);
});

test('says why his shield is of no use while the torch is in his hand', async ({ page }) => {
  await openGame(page, 'room=catacomb&width=320&height=180&paused=1&seed=1&hud=1&off=soft');

  await expect(page.locator('[data-skill="guard"] small')).toHaveText('no hand free');
  // Paused, nothing is said of what F would do.
  await expect(page.locator('#vitals .hand')).toBeHidden();
});

test('names what F would do while the game runs', async ({ page }) => {
  const query = 'room=catacomb&width=320&height=180&seed=1&off=soft,fog,bloom,occlusion';
  const game = await openGame(page, query);
  const line = page.locator('#vitals .hand');
  const words = line.locator('span');
  const key = line.locator('kbd');
  await expect(line).toBeHidden();

  await page.keyboard.press('h');
  await expect(words).toHaveText('Pick up the torch');
  await expect(key).toHaveText('F');
  await expect(key).toBeVisible();

  const asked = await game.evaluate((hook) => hook.tick);
  await page.keyboard.press('f');
  // The work takes 36 ticks, which a busy machine draws in more than the 5 s of an assertion. So it
  // is waited for by the tick: a second of the game, however long that is on the clock.
  await page.waitForFunction((from) => (window.__mastema?.tick ?? 0) >= from + 60, asked);
  // It is in his hand again, so there is no shield to raise and nothing to pick up. The line is
  // hidden as soon as the work starts, so the guard says when it is done.
  await expect(page.locator('[data-skill="guard"] small')).toHaveText('no hand free');
  await expect(line).toBeHidden();

  // The torch fell, for the line offers it: an `h` that did nothing would say so instead.
  await page.keyboard.press('h');
  await expect(words).toHaveText('Pick up the torch');
  await page.keyboard.press('t');
  await expect(words).toHaveText('No torch in hand');
  // It is no key's doing that is told, so no key is shown.
  await expect(key).toBeHidden();
});

// The swap takes 30 ticks, which a busy machine draws in more than the 5 s of an assertion: each is
// waited for by the tick, as above.
test('puts his torch away with G and takes it again, dark, for his flint', async ({ page }) => {
  const query = 'room=catacomb&width=320&height=180&seed=1&off=soft,fog,bloom,occlusion';
  const game = await openGame(page, query);
  const swap = async () => {
    const asked = await game.evaluate((hook) => hook.tick);
    await page.keyboard.press('g');
    await page.waitForFunction((from) => (window.__mastema?.tick ?? 0) >= from + 60, asked);
  };
  const torch = page.locator('#vitals [data-skill="torch"]');
  const guard = page.locator('[data-skill="guard"] small');
  const line = page.locator('#vitals .hand');
  await expect(guard).toHaveText('no hand free');
  await expect(torch.locator('kbd')).toHaveText('G');
  await expect(torch).toHaveAttribute('data-in-use');

  await swap();
  await expect(torch.locator('small')).toHaveText('put away');
  await expect(torch).not.toHaveAttribute('data-in-use');
  await expect(guard).toHaveText('');
  await expect(line).toBeHidden();

  await swap();
  await expect(torch.locator('small')).toHaveText(/^dark\s+F lights it$/);
  await expect(line.locator('span')).toHaveText('Light your dark torch with your flint');
  await expect(line.locator('kbd')).toHaveText('F');
  await expect(guard).toHaveText('no hand free');
});

/** The parts of the HUD that the sign that he sneaks lies over, at least in part. */
const underTheSign = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const sign = document.querySelector('#vitals .sneaking')?.getBoundingClientRect();
    if (!sign) throw new Error('There is no sign');
    if (sign.left < 0 || sign.bottom > innerHeight) return ['outside the page'];
    const others = '#vitals > .bar, #vitals .effects, #vitals .skill, #vitals > .hand';
    return [...document.querySelectorAll(others)].flatMap((other) => {
      const box = other.getBoundingClientRect();
      const apart =
        box.width === 0 ||
        box.right <= sign.left ||
        box.left >= sign.right ||
        box.bottom <= sign.top ||
        box.top >= sign.bottom;
      return apart ? [] : [other.className];
    });
  });

// He sneaks and is told that it is of no use with the torch (docs/design/senses.md).
test('warns one who sneaks that the lit torch in his hand gives him away', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const game = await openGame(page, `${SMALL}&hud=1&off=soft`);
  const sign = page.locator('#vitals .sneaking');
  const says = (words: string) => expect(sign).toHaveText(words, { useInnerText: true });
  const on = (ticks: number) => game.evaluate((hook, more) => hook.frame(hook.tick + more), ticks);
  await expect(sign).toBeHidden();

  await page.keyboard.press('c');
  await on(1);
  await says('C Sneaking, but your torch gives you away G hides it');
  expect(await underTheSign(page)).toEqual([]);

  // Put away, it is out, and the warning is gone.
  await page.keyboard.press('g');
  await on(60);
  await says('C Sneaking');

  await page.keyboard.press('c');
  await on(1);
  await expect(sign).toBeHidden();
});
