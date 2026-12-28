// The line top left of a running game, and the benchmark that walks the way of a shot
// (docs/adr/0007).
import { expect, type Page } from '@playwright/test';

import { countDraws } from './draws';
import { openGame } from './game';
import { test } from './test';

/** A dungeon is slow to draw in software: small shadows, and hard ones. */
const QUICK = 'width=640&height=360&atlas=2048&off=soft';

/** The whole line. Its one group is the draw calls. */
const LINE =
  /^tick \d+ \| [\d.]+ ms a frame, [\d.]+ the longest \| [\d.]+ ms of work, [\d.]+ the longest, [\d.]+ the longest tick \| ([\d,]+) draws$/;

/**
 * The draw calls of one frame of a running game, counted from WebGPU. The engine asks for its next
 * frame as it begins one, so each of these calls comes after the engine's in its frame.
 */
const drawsOfAFrame = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        requestAnimationFrame(() => {
          window.__draws?.start();
          requestAnimationFrame(() => {
            const frame = window.__draws?.stop();
            if (frame) resolve(frame.all.draws);
            else reject(new Error('The page does not count'));
          });
        });
      }),
  );

test('says what a frame costs, with the draw calls that WebGPU is given', async ({ page }) => {
  test.setTimeout(180_000);
  await countDraws(page);
  await openGame(page, `dungeon=1&readout=1&${QUICK}`);
  const readout = page.locator('#readout');
  await expect(readout).toHaveText(LINE, { timeout: 60_000 });

  const counted = await drawsOfAFrame(page);

  expect(counted).toBeGreaterThan(100);
  // The line tells of the frame before the one that it is written in.
  await expect
    .poll(async () => Number(LINE.exec(await readout.innerText())?.[1]?.replace(',', '')), {
      timeout: 30_000,
    })
    .toBe(counted);
  console.log(await readout.innerText());
});

test('walks the way of a shot while the benchmark measures it', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, `shot=dungeon-nave&bench=1&${QUICK}`);
  const line = page.locator('#bench');
  await expect(line).toContainText('Measuring');
  await expect(page.locator('#readout')).toHaveText(LINE, { timeout: 60_000 });

  // Up the first stair: a square on the floor of the entrance never gets him there.
  await expect
    .poll(() => game.evaluate((hook) => hook.state().characters[0]?.position.y ?? 0), {
      timeout: 120_000,
    })
    .toBeGreaterThan(1);

  await expect(line).toContainText('median', { timeout: 180_000 });
  expect(await game.evaluate((hook) => hook.bench()?.valid)).toBe(true);
});
