import { test as base, expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { test } from './test';

/** Where to look on the canvas, as fractions of its width and height. */
interface Spot {
  readonly x: number;
  readonly y: number;
}

// The floor next to the flame reads about 110, the floor where the two far walls meet about 3.
const BESIDE_THE_FLAME: Spot = { x: 0.56, y: 0.64 };
const FAR_CORNER: Spot = { x: 0.445, y: 0.24 };
/** Where the camera sees `FLOOR_HALF_LIT`. */
const HALF_LIT: Spot = { x: 0.57, y: 0.824 };

/** Where to ask the simulation, in metres. The torch burns at (1, 1.7, 0.6). */
const FLOOR_BESIDE_THE_TORCH = [1.8, 0, 1.2] as const;
const FLOOR_IN_THE_FAR_CORNER = [6, 0, -5] as const;
/** 5 m from the flame, half its reach. */
const FLOOR_HALF_LIT = [4.5, 0, 3.7] as const;
const FLOOR_BEHIND_THE_PILLAR = [-3, 0, -2.3] as const;

/** Opens the game and waits for its first frame. */
async function openGame(page: Page, query: string): Promise<JSHandle<DebugHook>> {
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => window.__mastema !== undefined);
  const hook = await page.evaluateHandle(() => {
    if (!window.__mastema) throw new Error('The debug hook is missing');
    return window.__mastema;
  });
  await hook.evaluate((game) => game.ready);
  return hook;
}

/** The simulation's light levels at those three places. */
function levels(game: JSHandle<DebugHook>): Promise<number[]> {
  return game.evaluate((hook, places) => places.map(([x, y, z]) => hook.lightLevelAt(x, y, z)), [
    FLOOR_BESIDE_THE_TORCH,
    FLOOR_IN_THE_FAR_CORNER,
    FLOOR_BEHIND_THE_PILLAR,
  ] as const);
}

/** Mean brightness, from 0 to 255, of a small square of a picture at each spot. */
async function brightness(page: Page, picture: Buffer, spots: readonly Spot[]): Promise<number[]> {
  const png = picture.toString('base64');
  return page.evaluate(
    async ({ png, spots }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const copy = document.createElement('canvas');
      copy.width = image.width;
      copy.height = image.height;
      const context = copy.getContext('2d');
      if (!context) throw new Error('2D canvas is not available');
      context.drawImage(image, 0, 0);
      const side = 8;
      return spots.map((spot) => {
        const { data } = context.getImageData(
          Math.round(spot.x * image.width - side / 2),
          Math.round(spot.y * image.height - side / 2),
          side,
          side,
        );
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          sum +=
            0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0);
        }
        return sum / (side * side);
      });
    },
    { png, spots },
  );
}

test('boots a room lit by one torch on WebGPU', async ({ page }) => {
  await page.goto('/?room=torch-room&width=640&height=360&paused=1');
  await page.waitForFunction(() => window.__mastema !== undefined);

  const run = await page.evaluate(async () => {
    const hook = window.__mastema;
    if (!hook) throw new Error('The debug hook is missing');
    const firstFrameMs = await hook.ready;
    const frames = 10;
    const start = performance.now();
    for (let tick = 1; tick <= frames; tick++) await hook.frame(tick);
    const msPerFrame = (performance.now() - start) / frames;
    const adapter = await navigator.gpu.requestAdapter();
    return {
      backend: hook.backend,
      adapter: adapter
        ? `${adapter.info.vendor} ${adapter.info.architecture} (${adapter.info.description})`
        : 'none',
      firstFrameMs,
      msPerFrame,
    };
  });
  // Recorded in docs/adr/0003, from this line in the logs of each machine.
  console.log(
    `adapter: ${run.adapter}; first frame: ${run.firstFrameMs.toFixed(0)} ms; ` +
      `per frame: ${run.msPerFrame.toFixed(0)} ms`,
  );
  expect(run.backend).toBe('webgpu');

  const picture = await page.locator('canvas').screenshot();
  const [besideTheFlame, farCorner] = await brightness(page, picture, [
    BESIDE_THE_FLAME,
    FAR_CORNER,
  ]);
  expect(besideTheFlame).toBeGreaterThan(60);
  expect(farCorner).toBeLessThan(8);
});

test('computes the light in the simulation: bright, dim and none', async ({ page }) => {
  const game = await openGame(page, 'room=torch-room&width=320&height=180&paused=1&seed=1');
  await game.evaluate((hook) => hook.frame(1));

  const [beside, farCorner, behindThePillar] = await levels(game);

  expect(beside).toBeGreaterThan(0.6);
  expect(farCorner).toBeGreaterThan(0.05);
  expect(farCorner).toBeLessThan(0.3);
  expect(behindThePillar).toBe(0);
});

test('shows a place that counts as half lit as half lit', async ({ page }) => {
  const game = await openGame(page, 'room=torch-room&width=640&height=360&paused=1&seed=1');
  await game.evaluate((hook) => hook.frame(120));

  const level = await game.evaluate(
    (hook, [x, y, z]) => hook.lightLevelAt(x, y, z),
    FLOOR_HALF_LIT,
  );
  expect(level).toBeGreaterThan(0.4);
  expect(level).toBeLessThan(0.7);

  const picture = await page.locator('canvas').screenshot();
  const [beside = 0, halfLit = 0] = await brightness(page, picture, [BESIDE_THE_FLAME, HALF_LIT]);
  // About 0.47. With the engine's own fade it was 0.23.
  expect(halfLit / beside).toBeGreaterThan(0.38);
  expect(halfLit / beside).toBeLessThan(0.7);
});

test('gives the same light for the same seed and tick after a reload', async ({ page }) => {
  const levelsAt = async (seed: number): Promise<number[]> => {
    const game = await openGame(
      page,
      `room=torch-room&width=320&height=180&paused=1&seed=${String(seed)}`,
    );
    await game.evaluate((hook) => hook.frame(90));
    return levels(game);
  };

  const first = await levelsAt(7);

  expect(await levelsAt(7)).toEqual(first);
  expect(await levelsAt(8)).not.toEqual(first);
});

test('draws the light of the tick it was asked for, in that very frame', async ({ page }) => {
  // The far corner is never fully lit, so its level follows the flicker.
  const scout = await openGame(page, 'room=torch-room&width=160&height=90&paused=1&seed=1');
  const trace = await scout.evaluate(async (hook, [x, y, z]) => {
    const seen: number[] = [];
    for (let tick = 1; tick <= 90; tick++) {
      await hook.frame(tick);
      seen.push(hook.lightLevelAt(x, y, z));
    }
    return seen;
  }, FLOOR_IN_THE_FAR_CORNER);
  // The dimmest tick of the first 45, and the brightest after it.
  const dimmest = trace.indexOf(Math.min(...trace.slice(0, 45))) + 1;
  const brightest = trace.indexOf(Math.max(...trace.slice(dimmest)), dimmest) + 1;

  const game = await openGame(page, 'room=torch-room&width=640&height=360&paused=1&seed=1');
  const pictureOf = async (tick: number): Promise<Buffer> => {
    await game.evaluate((hook, tick) => hook.frame(tick), tick);
    return page.locator('canvas').screenshot();
  };
  const dim = await pictureOf(dimmest);
  const bright = await pictureOf(brightest);
  const brightAgain = await pictureOf(brightest);

  // A light that lagged a frame behind would make the first of these two differ from the second.
  expect(bright.equals(brightAgain)).toBe(true);
  const [dimFloor = 0] = await brightness(page, dim, [BESIDE_THE_FLAME]);
  const [brightFloor = 0] = await brightness(page, bright, [BESIDE_THE_FLAME]);
  expect(brightFloor - dimFloor).toBeGreaterThan(5);
});

test('draws only the frames it is asked for while paused', async ({ page }) => {
  const game = await openGame(page, 'room=torch-room&width=320&height=180&paused=1');

  const drawn = await game.evaluate(async (hook) => {
    const first = hook.framesDrawn();
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    const idle = { frames: hook.framesDrawn(), tick: hook.tick };
    await hook.frame(30);
    return { first, idle, asked: { frames: hook.framesDrawn(), tick: hook.tick } };
  });

  expect(drawn).toEqual({
    first: 1,
    idle: { frames: 1, tick: 0 },
    asked: { frames: 2, tick: 30 },
  });
});

test('refuses to go back to an earlier tick', async ({ page }) => {
  const game = await openGame(page, 'room=torch-room&width=320&height=180&paused=1');

  const after = await game.evaluate(async (hook) => {
    await hook.frame(30);
    const refusal = await hook.frame(29).then(
      () => 'drawn',
      (error: unknown) => String(error),
    );
    return { refusal, frames: hook.framesDrawn(), tick: hook.tick };
  });

  expect(after).toEqual({
    refusal: 'Error: A run only goes forward: it is at tick 30, and tick 29 is past',
    frames: 2,
    tick: 30,
  });
});

test('keeps drawing, and the run keeps time, when it is not paused', async ({ page }) => {
  await page.goto('/?room=torch-room&width=320&height=180');
  await page.waitForFunction(() => {
    const game = window.__mastema;
    return game !== undefined && game.framesDrawn() >= 3 && game.tick >= 10;
  });
});

test('boots the duel room when the URL names none, lit at one end and dark at the other', async ({
  page,
}) => {
  const game = await openGame(page, 'width=640&height=360&paused=1&seed=1');
  await game.evaluate((hook) => hook.frame(1));

  // The middle of each body where it starts.
  const [atTheGoblin, atTheWarrior] = await game.evaluate((hook) => [
    hook.lightLevelAt(-4, 0.6, -3.5),
    hook.lightLevelAt(7, 0.9, 0),
  ]);
  expect(atTheGoblin).toBeGreaterThan(0.6);
  expect(atTheWarrior).toBeLessThan(0.05);

  // The floor where the goblin starts, and the floor in the middle of the picture, at the Warrior.
  const picture = await page.locator('canvas').screenshot();
  const [floorAtTheGoblin = 0, floorAtTheWarrior = 0] = await brightness(page, picture, [
    { x: 0.3, y: 0.211 },
    { x: 0.5, y: 0.5 },
  ]);
  expect(floorAtTheGoblin).toBeGreaterThan(40);
  expect(floorAtTheWarrior).toBeLessThan(8);
});

test('boots the practice room, lit where the two stand', async ({ page }) => {
  const game = await openGame(page, 'room=practice&width=320&height=180&paused=1');
  await game.evaluate((hook) => hook.frame(1));

  const level = await game.evaluate((hook) => hook.lightLevelAt(0, 0.9, 0));
  expect(level).toBeGreaterThan(0.4);
});

// Without the fixture above: this one expects the page to report an error.
base('tells the player when the browser has no WebGPU', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined });
  });
  await page.goto('/?room=torch-room&width=320&height=180');
  await expect(page.getByRole('alert')).toHaveText('Mastema needs WebGPU: use a current Chrome');
});

base('tells the player when the physics cannot start', async ({ page }) => {
  await page.addInitScript(() => {
    // Jolt is the only WebAssembly in the game.
    Object.defineProperty(WebAssembly, 'instantiate', {
      value: () => Promise.reject(new Error('No WebAssembly today')),
    });
  });
  await page.goto('/?room=torch-room&width=320&height=180');
  await expect(page.getByRole('alert')).toHaveText('Mastema could not start its physics');
});
