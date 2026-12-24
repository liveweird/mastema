import { expect, type Page } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import { openGame } from './game';
import { test } from './test';

// The named shots (`shot=<name>`) and the benchmark (`bench=1`), docs/milestones/m2.md.

const NAME = 'practice-marking';
const QUERY = `shot=${NAME}&width=320&height=180`;

async function pictureOfTheShot(page: Page): Promise<Buffer> {
  const game = await openGame(page, QUERY);
  await game.evaluate((hook) => hook.frame(hook.tick));
  return page.locator('#view').screenshot();
}

test('plays a shot to its tick and holds it, with no HUD and no panel', async ({ page }) => {
  const shot = SHOTS[NAME];
  if (!shot) throw new Error(`There is no shot ${NAME}`);
  const game = await openGame(page, `${QUERY}&room=duel&seed=5`);

  const held = await game.evaluate(async (hook) => {
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    const { tick } = hook;
    return { tick, frames: hook.framesDrawn() };
  });

  // Its own room, not the URL's: the practice room has its dummy beside the Warrior.
  expect(await game.evaluate((hook) => hook.state().characters[1]?.position.x)).toBe(-1);
  expect(held).toEqual({ tick: shot.tick, frames: 1 });
  await expect(page.locator('#hud')).toBeHidden();
  await expect(page.locator('#readout')).toBeHidden();
  await expect(page.locator('.lil-gui')).toHaveCount(0);
});

test('knows what happened while the shot was played', async ({ page }) => {
  const game = await openGame(page, QUERY);

  const events = await game.evaluate((hook) => hook.events());

  // The Cleave is all that the script of this shot asks for.
  expect(events).toContainEqual(
    expect.objectContaining({ kind: 'skillStarted', character: 0, skill: 'cleave', tick: 1 }),
  );
});

test('gives the same picture for two runs of one shot', async ({ page }) => {
  const first = await pictureOfTheShot(page);

  expect((await pictureOfTheShot(page)).equals(first)).toBe(true);
});

test('measures with bench=1 while the Warrior walks, and knows a hidden tab', async ({ page }) => {
  await page.goto('/?room=duel&bench=1&width=320&height=180');
  await page.waitForFunction(() => window.__mastema !== undefined);
  const line = page.locator('#bench');
  await expect(line).toContainText('Measuring');
  // Read together: on a slow machine the walk may be well under way by now.
  const start = await page.evaluate(() => ({
    tick: window.__mastema?.tick ?? 0,
    position: window.__mastema?.state().characters[0]?.position,
  }));
  // What a browser does when another tab comes to the front.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  });
  await page.waitForFunction((tick) => (window.__mastema?.tick ?? 0) >= tick, start.tick + 30);
  expect(await page.evaluate(() => window.__mastema?.state().characters[0]?.position)).not.toEqual(
    start.position,
  );

  await page.waitForFunction(() => window.__mastema?.bench() !== null, undefined, {
    timeout: 45_000,
  });

  const bench = await page.evaluate(() => window.__mastema?.bench());
  console.log(`bench at 320x180: ${String(await line.textContent())}`);
  expect(bench?.frames).toBeGreaterThan(0);
  expect(bench?.median).toBeGreaterThan(0);
  expect(bench?.percentile99).toBeGreaterThanOrEqual(bench?.median ?? Infinity);
  expect(bench?.finishedPerSecond).toBeGreaterThan(0);
  expect(bench?.valid).toBe(false);
  await expect(line).toContainText('INVALID: the tab was hidden');
});
