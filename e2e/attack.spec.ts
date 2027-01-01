// Fights in the practice room, scripted tick by tick: a Warrior two metres from a dummy that only
// repeats its attacks, a stab at tick 120, a lunge at tick 240, and so on.
import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { brightness, openGame, type Spot } from './game';
import { test } from './test';

const WARRIOR = 0;
const DUMMY = 1;

const PRACTICE = 'room=practice&width=640&height=360&paused=1';
/** Paused, the HUD shows only when the URL asks for it. */
const WITH_HUD = `${PRACTICE}&hud=1&seed=1`;

/** Where the camera shows the middle of the dummy at the start, on a 640 by 360 window. */
const AT_THE_DUMMY = { x: 283, y: 152 };
/** Floor inside the Warrior's Cleave, as he starts, clear of both figures. */
const IN_HIS_CLEAVE: Spot = { x: 0.441, y: 0.503 };
/** Floor inside the dummy's stab, and floor beside it, once the Warrior has stepped back. */
const IN_THE_STAB: Spot = { x: 0.426, y: 0.439 };
const BESIDE_THE_STAB: Spot = { x: 0.39, y: 0.475 };

/** Aims at the dummy and asks for the skill on the next tick. */
const use = (game: JSHandle<DebugHook>, skill: string): Promise<void> =>
  game.evaluate((hook, skill) => {
    return hook.play([
      { kind: 'aim', character: 0, x: -1, z: 0 },
      { kind: 'use', character: 0, skill },
    ]);
  }, skill);

const run = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.run(to), tick);

const frame = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.frame(to), tick);

const character = (game: JSHandle<DebugHook>, id: number) =>
  game.evaluate((hook, id) => {
    const found = hook.state().characters[id];
    if (!found) throw new Error(`There is no character ${String(id)}`);
    return found;
  }, id);

/** The kinds of the events of one character, with the skill where there is one. */
const deeds = (game: JSHandle<DebugHook>, id: number) =>
  game.evaluate((hook, id) => {
    return hook.events().flatMap((event) => {
      // A fight's end, a noticing and an arrow that struck stone happen to no character.
      if (event.kind === 'ended' || event.kind === 'noticed' || event.kind === 'struck') return [];
      if (event.kind === 'burntThrough' || event.kind === 'fellApart') return [];
      if (event.character !== id) return [];
      return ['skill' in event ? `${event.kind} ${String(event.skill)}` : event.kind];
    });
  }, id);

const picture = (page: Page): Promise<Buffer> => page.locator('canvas').screenshot();

const slot = (page: Page, skill: string) => page.locator(`[data-skill="${skill}"]`);

test('a Cleave takes 20 health from the dummy, and the bars show it', async ({ page }) => {
  const game = await openGame(page, WITH_HUD);
  await frame(game, 1);
  await expect(page.locator('[data-foe]')).toBeHidden();

  await use(game, 'cleave');
  await frame(game, 45);

  expect((await character(game, DUMMY)).combat.health).toBe(40);
  expect((await character(game, WARRIOR)).combat.energy).toBeLessThan(100);
  await expect(page.getByRole('meter', { name: 'health' })).toHaveText('100');
  await expect(page.getByRole('meter', { name: 'energy' })).not.toHaveText('100');
  await expect(page.locator('[data-foe]')).toBeVisible();
  await expect(page.locator('[data-foe] i')).toHaveAttribute('style', /width: 66\.7%/);
  await expect(slot(page, 'cleave')).toHaveAttribute('data-in-use', '');
});

test('a held left button shows where the Cleave would land, and letting go strikes', async ({
  page,
}) => {
  /** The picture of tick 40, with the button held or not. Only the outline can tell them apart. */
  const at40 = async (holds: boolean) => {
    const game = await openGame(page, WITH_HUD);
    await page.mouse.move(AT_THE_DUMMY.x, AT_THE_DUMMY.y);
    await run(game, 10);
    if (holds) await page.mouse.down();
    await frame(game, 40);
    return { game, picture: await picture(page) };
  };
  const without = await at40(false);
  const again = await at40(false);
  expect(again.picture.equals(without.picture)).toBe(true);

  const { game, picture: held } = await at40(true);
  expect(await deeds(game, WARRIOR)).toEqual([]);
  expect(held.equals(without.picture)).toBe(false);

  await page.mouse.up();
  await run(game, 80);
  expect(await deeds(game, WARRIOR)).toContain('committed cleave');
});

test('the left button cleaves, Q bashes, E smashes and the right button feints', async ({
  page,
}) => {
  const game = await openGame(page, WITH_HUD);
  await page.mouse.move(AT_THE_DUMMY.x, AT_THE_DUMMY.y);
  await run(game, 2);

  await page.mouse.down();
  await page.mouse.up();
  await run(game, 70);
  await page.keyboard.press('KeyQ');
  await frame(game, 125);
  await expect(slot(page, 'shield-bash')).toHaveAttribute('data-unusable', '');
  await expect(slot(page, 'shield-bash').locator('small')).toHaveText(/^\d\.\d s$/);
  // Its light comes back as the cooldown runs out.
  await expect(slot(page, 'shield-bash')).toHaveAttribute('data-cooling', '');
  await expect(slot(page, 'shield-bash')).toHaveAttribute('style', /--left: 0\.\d+/);
  await page.keyboard.press('KeyE');
  await run(game, 130);
  await page.mouse.down({ button: 'right' });
  await run(game, 131);
  await page.mouse.up({ button: 'right' });

  expect(await deeds(game, WARRIOR)).toEqual([
    'skillStarted cleave',
    'committed cleave',
    'skillStarted shield-bash',
    'committed shield-bash',
    'skillStarted overhead-smash',
    'feinted overhead-smash',
  ]);
});

test('the mouse reaches the game through the bars', async ({ page }) => {
  const game = await openGame(page, WITH_HUD);
  await run(game, 1);

  const bar = await page.getByRole('meter', { name: 'health' }).boundingBox();
  if (!bar) throw new Error('There is no health bar');
  await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await run(game, 3);

  expect(await deeds(game, WARRIOR)).toEqual(['skillStarted cleave']);
});

test('a Warrior who stands still dies; the end screen shows, and R fights the same again', async ({
  page,
}) => {
  const game = await openGame(page, WITH_HUD);
  const end = page.getByRole('dialog');
  await run(game, 600);
  const hash = await game.evaluate((hook) => hook.hash());
  // While the fight goes on, R does nothing.
  await page.keyboard.press('KeyR');
  expect(await game.evaluate((hook) => hook.tick)).toBe(600);
  await expect(end).toBeHidden();

  await frame(game, 900);

  expect((await character(game, WARRIOR)).dead).toBe(true);
  await expect(end).toBeVisible();
  await expect(end).toContainText('You have died');
  await expect(end).toContainText('Seed 1');
  await expect(end).toContainText('Wins 0 · Deaths 1');
  await expect(page.getByRole('meter', { name: 'health' })).toHaveText('0');
  await expect(slot(page, 'cleave')).toHaveAttribute('data-unusable', '');

  await page.keyboard.press('KeyR');

  await expect(end).toBeHidden();
  expect(await game.evaluate((hook) => hook.tick)).toBe(0);
  await run(game, 600);
  expect(await game.evaluate((hook) => hook.hash())).toBe(hash);
  expect(new URL(page.url()).searchParams.get('seed')).toBe('1');
  // The tally goes on over the restart.
  await frame(game, 900);
  await expect(end).toContainText('Wins 0 · Deaths 2');
});

test('N starts a new seed and writes it into the URL, without a reload', async ({ page }) => {
  const game = await openGame(page, WITH_HUD);
  await run(game, 600);
  const hash = await game.evaluate((hook) => hook.hash());
  await frame(game, 900);

  await page.keyboard.press('KeyN');

  const seed = new URL(page.url()).searchParams.get('seed');
  expect(seed).toMatch(/^\d+$/);
  expect(seed).not.toBe('1');
  // The hook of the same page still answers: nothing was loaded again.
  expect(await game.evaluate((hook) => hook.tick)).toBe(0);
  await run(game, 600);
  expect(await game.evaluate((hook) => hook.hash())).not.toBe(hash);

  // The button does what R does, and keeps the new seed.
  await frame(game, 900);
  await expect(page.getByRole('dialog')).toContainText(`Seed ${String(seed)}`);
  await page.getByRole('button', { name: 'Fight again' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await game.evaluate((hook) => hook.tick)).toBe(0);
  expect(new URL(page.url()).searchParams.get('seed')).toBe(seed);
});

test('the dummy can be killed, which is a victory', async ({ page }) => {
  const game = await openGame(page, WITH_HUD);
  // A Cleave takes 66 ticks, and the dummy's Stab staggers him from tick 144 to 156.
  for (const tick of [1, 70, 160]) {
    await run(game, tick);
    await use(game, 'cleave');
  }

  await frame(game, 280);

  expect((await character(game, DUMMY)).dead).toBe(true);
  await expect(page.getByRole('dialog')).toContainText('Victory');
  await expect(page.getByRole('dialog')).toContainText('Wins 1 · Deaths 0');
  await expect(page.locator('[data-foe]')).toBeHidden();
});

/**
 * How bright the spot is at each tick, each drawn in turn. The torch flickers, so what two runs show
 * is compared tick for tick.
 */
async function brightnessAt(
  page: Page,
  game: JSHandle<DebugHook>,
  spot: Spot,
  ticks: readonly number[],
): Promise<number[]> {
  const seen: number[] = [];
  for (const tick of ticks) {
    await frame(game, tick);
    const [level = 0] = await brightness(page, await picture(page), [spot]);
    seen.push(level);
  }
  return seen;
}

test('marks the floor where he strikes, and not once nothing can be hit', async ({ page }) => {
  // Committed, then the blow, then late in the recovery, when the blade is up again.
  const ticks = [23, 27, 50];
  const idle = await openGame(page, `${PRACTICE}&seed=1`);
  const bare = await brightnessAt(page, idle, IN_HIS_CLEAVE, ticks);

  const game = await openGame(page, `${PRACTICE}&seed=1`);
  await use(game, 'cleave');
  const struck = await brightnessAt(page, game, IN_HIS_CLEAVE, ticks);

  const [committed = 0, blow = 0, recovering = 0] = struck.map(
    (level, i) => level / (bare[i] ?? 1),
  );
  expect(committed).toBeGreaterThan(1.05);
  expect(blow).toBeGreaterThan(1.4);
  expect(recovering).toBeCloseTo(1, 2);
});

test('draws how he holds himself: a feint shows, and then he stands as before', async ({
  page,
}) => {
  /** The same ticks of the same fight, with or without a feint in it. Neither has a marking then. */
  const pictures = async (feints: boolean): Promise<Buffer[]> => {
    const game = await openGame(page, `${PRACTICE}&seed=1`);
    await game.evaluate((hook) => hook.play([{ kind: 'aim', character: 0, x: -1, z: 0 }]));
    if (feints) await use(game, 'cleave');
    await run(game, 10);
    if (feints) {
      await game.evaluate((hook) => hook.play([{ kind: 'guard', character: 0, up: true }]));
    }
    await frame(game, 13);
    const during = await picture(page);
    await game.evaluate((hook) => hook.play([{ kind: 'guard', character: 0, up: false }]));
    await frame(game, 60);
    return [during, await picture(page)];
  };

  const [feinting, after] = await pictures(true);
  const [standing, still] = await pictures(false);

  if (!feinting || !after || !standing || !still) throw new Error('A picture is missing');
  expect(feinting.equals(standing)).toBe(false);
  expect(after.equals(still)).toBe(true);
});

test('marks an enemy’s stab faintly on a lit floor', async ({ page }) => {
  const game = await openGame(page, `${PRACTICE}&seed=1`);
  // He steps back out of the dummy's reach, so that nothing hides its marking.
  await game.evaluate((hook) =>
    hook.play([{ kind: 'move', character: 0, x: 1, z: 0, pace: 'walk' }]),
  );
  await run(game, 33);
  await game.evaluate((hook) =>
    hook.play([{ kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }]),
  );
  const marked = async (tick: number): Promise<number> => {
    await frame(game, tick);
    const [inside = 0, beside = 1] = await brightness(page, await picture(page), [
      IN_THE_STAB,
      BESIDE_THE_STAB,
    ]);
    return inside / beside;
  };

  const before = await marked(119);
  const striking = await marked(145);

  // Dried blood darkens the floor.
  expect(striking).toBeLessThan(before * 0.9);
  expect(striking).toBeGreaterThan(before * 0.3);
});

test('keeps the HUD out of a paused picture, and shows it while the game runs', async ({
  page,
}) => {
  const game = await openGame(page, `${PRACTICE}&seed=1`);
  await frame(game, 1);
  await expect(page.locator('#hud')).toBeHidden();

  await openGame(page, 'room=practice&width=320&height=180');
  await expect(page.locator('#hud')).toBeVisible();
  await expect(slot(page, 'overhead-smash')).toContainText('Overhead Smash');
});

test('has no HUD in a room without a player', async ({ page }) => {
  await openGame(page, 'room=torch-room&width=320&height=180&paused=1&hud=1');

  await expect(page.locator('#hud')).toBeHidden();
});
