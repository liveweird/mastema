// The page for taking pictures: the wheel that brings the camera closer, the key that hides the
// interface, and the camera mode over the halted game.
import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { openGame, spotsOf } from './game';
import { test } from './test';

const FEET = { x: 1, y: 0, z: 0 };
const HEAD = { x: 1, y: 1.8, z: 0 };

/** How high he stands in the picture, as a share of its height, and where his feet are. */
const standing = async (game: JSHandle<DebugHook>) => {
  const [feet, head] = await spotsOf(game, [FEET, HEAD]);
  if (!feet || !head) throw new Error('He is not in the picture');
  return { feet, high: feet.y - head.y };
};

const drawn = (game: JSHandle<DebugHook>): Promise<number> =>
  game.evaluate((hook) => hook.framesDrawn());

/** Waits until the camera has come to rest: its easing goes by the ticks. */
const atRest = async (page: Page, game: JSHandle<DebugHook>): Promise<void> => {
  const { tick } = await game.evaluate((hook) => ({ tick: hook.tick }));
  await page.waitForFunction((from) => (window.__mastema?.tick ?? 0) > from + 90, tick);
};

test('brings the camera closer by the wheel, hides the interface, and moves the camera over the halted game', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Nobody comes for him: he stands where he began.
  const game = await openGame(page, 'room=practice&width=320&height=180&off=soft');
  const hud = page.locator('#hud');
  const menu = page.getByRole('dialog', { name: 'Paused' });
  await expect(hud).toBeVisible();
  const middle = { x: 320, y: 180 };
  await page.mouse.move(middle.x, middle.y);
  await atRest(page, game);
  const usual = await standing(game);

  await page.mouse.wheel(0, -200);
  await page.mouse.wheel(0, -200);
  await atRest(page, game);
  const near = await standing(game);
  expect(near.high / usual.high).toBeGreaterThan(1.35);
  // For the next page as well.
  const stored = await page.evaluate(() => localStorage.getItem('mastema.settings') ?? '');
  expect(JSON.parse(stored)).toMatchObject({ zoom: 67 });

  // The key hides all that lies over the picture, and says how to bring it back.
  await page.keyboard.press('KeyU');
  await expect(hud).toBeHidden();
  await expect(page.getByText('U brings the interface back')).toBeVisible();
  await expect(page.getByText('U brings the interface back')).toBeHidden();
  // Halted there is no menu to see, and yet nothing moves on.
  await page.keyboard.press('KeyP');
  await expect(page.locator('#halt')).toHaveAttribute('open', '');
  await expect(menu).toBeHidden();
  const { tick } = await game.evaluate((hook) => ({ tick: hook.tick }));
  await page.keyboard.press('KeyU');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Resume' })).toBeFocused();
  await expect(hud).toBeVisible();

  // The wheel is the menu's while it is there.
  await page.mouse.wheel(0, -200);
  await menu.getByRole('button', { name: 'Camera' }).click();
  const camera = page.getByRole('dialog', { name: 'Camera' });
  await expect(camera).toBeVisible();
  await expect(camera.getByText('W A S D')).toBeVisible();
  await expect(menu).toBeHidden();
  await expect(hud).toBeHidden();
  const begun = await standing(game);
  expect(begun.high).toBeCloseTo(near.high, 5);
  expect(begun.feet.x).toBeCloseTo(near.feet.x, 5);

  const redrawn = async (act: () => Promise<void>) => {
    const before = await drawn(game);
    await act();
    await expect.poll(() => drawn(game)).toBeGreaterThan(before);
    return standing(game);
  };
  // Down, to look at him from the side; closer; and over to him.
  const drag = async (button: 'left' | 'right', right: number, down: number): Promise<void> => {
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down({ button });
    await page.mouse.move(middle.x + right, middle.y + down, { steps: 4 });
    await page.mouse.up({ button });
  };
  const level = await redrawn(() => drag('left', 0, -100));
  expect(level.high).toBeGreaterThan(begun.high * 1.2);
  const moved = await redrawn(() => drag('right', 64, 0));
  expect(moved.feet.x - level.feet.x).toBeCloseTo(0.1, 2);
  const closer = await redrawn(() => page.mouse.wheel(0, -200));
  expect(closer.high).toBeGreaterThan(moved.high * 1.15);
  /** Walks to the right until some frames have been drawn. */
  const walk = async (): Promise<void> => {
    const from = await drawn(game);
    await page.keyboard.down('KeyD');
    await expect.poll(() => drawn(game)).toBeGreaterThan(from + 3);
    await page.keyboard.up('KeyD');
  };
  const walked = await redrawn(walk);
  expect(walked.feet.x).toBeLessThan(closer.feet.x);

  // Nothing but the picture, and the line of help again.
  await page.keyboard.press('KeyU');
  await expect(camera.getByText('W A S D')).toBeHidden();
  // The keys still walk, though nothing is there to have the focus.
  expect((await redrawn(walk)).feet.x).toBeLessThan(walked.feet.x);
  await page.keyboard.press('KeyU');
  await expect(camera.getByText('W A S D')).toBeVisible();

  // One Escape leads back to the menu, and the camera to where the run has it.
  await page.keyboard.press('Escape');
  await expect(camera).toBeHidden();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Camera' })).toBeFocused();
  await expect.poll(async () => (await standing(game)).high).toBeCloseTo(near.high, 5);
  expect(await game.evaluate((hook) => hook.tick)).toBe(tick);

  await page.keyboard.press('Escape');
  await page.waitForFunction((from) => (window.__mastema?.tick ?? 0) > from, tick);
  await expect(hud).toBeVisible();
});

test('leaves the marks out of the picture with the interface', async ({ page }) => {
  const game = await openGame(page, 'room=duel&width=640&height=360&paused=1&hud=1');
  const frame = (tick: number) => game.evaluate((hook, to) => hook.frame(to), tick);
  const picture = () => page.locator('#view').screenshot();
  await frame(1);
  const marked = await picture();

  await page.keyboard.press('KeyU');
  await expect(page.locator('#hud')).toBeHidden();
  await frame(1);
  const bare = await picture();
  expect(bare.equals(marked)).toBe(false);

  await page.keyboard.press('KeyU');
  await frame(1);
  expect((await picture()).equals(marked)).toBe(true);
});
