// The characters in the light and in the dark. The plain shapes cast no shadow, so a picture of them
// shows the floor without any.
import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Point } from '../packages/sim/src/index';
import { brightness, openGame, spotsOf } from './game';
import { test } from './test';

const WARRIOR = 0;
const GOBLIN = 1;
const SMALL = 'width=640&height=360&paused=1&seed=1';

/** How bright the floor is at a place, with the figures of this kind, and the light level there. */
async function floorAt(page: Page, query: string, place: Point) {
  const game = await openGame(page, `${query}&${SMALL}&off=fog,bloom,occlusion,soft`);
  await game.evaluate((hook) => hook.frame(1));
  const picture = await page.locator('canvas').screenshot();
  const [bright = 0] = await brightness(page, picture, await spotsOf(game, [place]));
  const level = await game.evaluate((hook, { x, y, z }) => hook.lightLevelAt(x, y, z), place);
  return { bright, level };
}

test('casts a shadow of the Warrior that the light level does not count', async ({ page }) => {
  // Behind him, as the torch on the wall of the practice room sees him.
  const behind = { x: 1.25, y: 0, z: 0.9 };
  const models = await floorAt(page, 'room=practice', behind);
  const shapes = await floorAt(page, 'room=practice&figures=shapes', behind);
  console.table({ models, shapes });

  expect(models.bright).toBeLessThan(shapes.bright * 0.5);
  expect(models.level).toBe(shapes.level);
  expect(models.level).toBeGreaterThan(0.4);
});

test('casts none of him from the torch in his own hand', async ({ page }) => {
  // Behind his back. The torch hangs before his shoulder.
  const behind = { x: 9.1, y: 0, z: -0.4 };
  const models = await floorAt(page, 'room=catacomb', behind);
  const shapes = await floorAt(page, 'room=catacomb&figures=shapes', behind);
  console.table({ models, shapes });

  expect(models.bright).toBeGreaterThan(shapes.bright * 0.8);
});

/** Walks both to their places, looking at each other. */
const walk = (game: JSHandle<DebugHook>, places: readonly { x: number; z: number }[], to: number) =>
  game.evaluate(
    async (hook, { places, to }) => {
      while (hook.tick < to) {
        const all = hook.state().characters;
        await hook.play(
          places.flatMap((place, character) => {
            const [me, other] = [all[character]?.position, all[1 - character]?.position];
            if (!me || !other) return [];
            const [x, z] = [place.x - me.x, place.z - me.z];
            const there = Math.hypot(x, z) < 0.12;
            return [
              { kind: 'move', character, x: there ? 0 : x, z: there ? 0 : z, pace: 'walk' },
              { kind: 'aim', character, x: other.x, z: other.z },
            ] as const;
          }),
        );
        await hook.run(hook.tick + 1);
      }
      await hook.frame(to);
    },
    { places, to },
  );

test('draws the flame of a running torch no frame late', async ({ page }) => {
  const game = await openGame(page, `room=catacomb&${SMALL}&off=cone,soft`);
  await game.evaluate(async (hook) => {
    while (hook.tick < 40) {
      await hook.play([{ kind: 'move', character: 0, x: -1, z: 0, pace: 'run' }]);
      // Only the last two are drawn: a frame of this room takes a second on a slow machine.
      const next = hook.tick + 1;
      await (next < 39 ? hook.run(next) : hook.frame(next));
    }
  });
  const running = await page.locator('canvas').screenshot();
  // The same tick once more: a flame that took the place of the hand a frame late would catch up.
  await game.evaluate((hook) => hook.frame(hook.tick));

  expect((await page.locator('canvas').screenshot()).equals(running)).toBe(true);
});

/** Runs a fight up to a moment and draws it. The same each time. */
type Scene = (hook: DebugHook) => Promise<void>;

/**
 * How far the flame of the Warrior's torch is drawn from the light of it and from his hand, in
 * pixels. A picture without flames tells which pixels are the flame's.
 */
async function flameFrom(page: Page, scene: Scene) {
  const draw = async (off: string) => {
    const game = await openGame(
      page,
      `room=catacomb&${SMALL}&off=cone,fog,bloom,specks,soft${off}`,
    );
    await game.evaluate(scene);
    return { game, picture: await page.locator('canvas').screenshot() };
  };
  const { picture: without } = await draw(',flames');
  const { game, picture } = await draw('');
  const torch = await game.evaluate((hook) => hook.torches()?.[0]);
  if (!torch) throw new Error('He never had a torch');
  const [light, hand] = await spotsOf(game, [torch.light, torch.hand ?? torch.light]);
  if (!light || !hand) throw new Error('The torch is not in the picture');

  // A square of 41 pixels about the light.
  const around = Array.from({ length: 41 * 41 }, (_, i) => ({
    x: light.x + ((i % 41) - 20) / 640,
    y: light.y + (Math.floor(i / 41) - 20) / 360,
  }));
  const one = { side: 1, linear: false };
  const plain = await brightness(page, without, around, one);
  const flame = await brightness(page, picture, around, one);
  const seen = around.filter((_, i) => (flame[i] ?? 0) - (plain[i] ?? 0) > 40);
  const mean = (key: 'x' | 'y') => seen.reduce((all, spot) => all + spot[key], 0) / seen.length;
  const to = (spot: { x: number; y: number }) =>
    Math.hypot((mean('x') - spot.x) * 640, (mean('y') - spot.y) * 360);
  return {
    pixels: seen.length,
    carriedBy: torch.carriedBy,
    light: to(light),
    hand: torch.hand && to(hand),
  };
}

test('draws the flame of a torch at the hand that runs with it', async ({ page }) => {
  const alive = await flameFrom(page, async (hook) => {
    await hook.play([{ kind: 'move', character: 0, x: -1, z: 0, pace: 'run' }]);
    await hook.frame(40);
  });
  console.table({ alive });

  expect(alive.pixels).toBeGreaterThan(10);
  expect(alive.hand).toBeLessThan(2);
  expect(alive.light).toBeGreaterThan(3);
});

test('draws the flame of a torch at its light on the floor when he has died', async ({ page }) => {
  const dead = await flameFrom(page, async (hook) => {
    for (;;) {
      const [me, other] = hook.state().characters;
      if (!me || !other) throw new Error('Somebody is missing');
      if (me.dead) break;
      const [x, z] = [other.position.x - me.position.x, other.position.z - me.position.z];
      const near = Math.hypot(x, z) < 1.5;
      await hook.play([
        { kind: 'move', character: 0, x: near ? 0 : x, z: near ? 0 : z, pace: 'walk' },
        { kind: 'aim', character: 0, x: other.position.x, z: other.position.z },
      ]);
      await hook.run(hook.tick + 1);
    }
    // The torch has come to rest, and the goblin has not yet come to stamp it out.
    await hook.frame(hook.tick + 20);
  });
  console.table({ dead });

  expect(dead.carriedBy).toBeNull();
  expect(dead.hand).toBeNull();
  expect(dead.pixels).toBeGreaterThan(5);
  expect(dead.light).toBeLessThan(8);
});

test('casts no shadow of a character in a picture for measuring', async ({ page }) => {
  const behind = { x: 1.25, y: 0, z: 0.9 };
  const models = await floorAt(page, 'room=practice&calibration=1', behind);
  const shapes = await floorAt(page, 'room=practice&calibration=1&figures=shapes', behind);

  expect(models.bright).toBeGreaterThan(shapes.bright * 0.95);
  expect(models.bright).toBeLessThan(shapes.bright * 1.05);
});

/** The brightest pixels around the head of the goblin, and how many are brighter than that. */
async function headOf(page: Page, game: JSHandle<DebugHook>) {
  const { x, z, level } = await game.evaluate((hook, id) => {
    const { x = 0, z = 0 } = hook.state().characters[id]?.position ?? {};
    return { x, z, level: hook.lightLevelAt(x, 0.6, z) };
  }, GOBLIN);
  const spots = await spotsOf(game, [{ x, y: 1.05, z }]);
  const [spot] = spots;
  if (!spot) throw new Error('It is not in the picture');
  // Every other pixel of a square of 40 about its head, which it holds out ahead of its feet.
  const around = Array.from({ length: 400 }, (_, i) => ({
    x: spot.x + ((i % 20) * 2 - 19) / 640,
    y: spot.y + (Math.floor(i / 20) * 2 - 19) / 360,
  }));
  const picture = await page.locator('canvas').screenshot();
  const all = await brightness(page, picture, around, { side: 2, linear: false });
  return { level, brightest: Math.max(...all), over: all.filter((each) => each > 60).length };
}

test('shows of a goblin in the dark little but its eyes', async ({ page }) => {
  // The mark over its head is brighter than any eye, and would be taken for one.
  const game = await openGame(page, `room=duel&${SMALL}&off=cone,noticed`);
  await walk(
    game,
    [
      { x: 6.5, z: 0.5 },
      { x: 5.2, z: 2 },
    ],
    340,
  );
  expect(await game.evaluate((hook, id) => hook.shown()?.[id]?.share, GOBLIN)).toBe(1);
  expect(await game.evaluate((hook, id) => hook.state().characters[id]?.dead, WARRIOR)).toBe(false);
  const { level, brightest, over } = await headOf(page, game);

  expect(level).toBeLessThan(0.05);
  expect(brightest).toBeGreaterThan(60);
  expect(over).toBeLessThan(12);
});
