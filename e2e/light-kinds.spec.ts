import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { expect, type JSHandle } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import { boxesOf } from '../apps/game/src/world/pieces';
import type { Camera, Room, RoomLight } from '../contracts/src/index';
import type { Point } from '../packages/sim/src/index';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';
import { brightness, openGame, spotsOf } from './game';
import { test } from './test';

// The room has one bay for each kind of light source, and no light reaches the bay of another.
// Drawn for measuring (`calibration=1`), the picture has to agree with the light level.

// Twice the usual size: at the rim of the beam the light changes within a few pixels.
const SIZE = { width: 1280, height: 720 };
test.use({ viewport: SIZE });
const QUERY = `room=light-kinds&width=${String(SIZE.width)}&height=${String(SIZE.height)}&paused=1&seed=1`;

/** A tick at which no flame flares up: a light level stops at 1, and the picture does not. */
const CALM = 53;

/** How far the picture may be from the light level: decision 28 of docs/milestones/m2.md. */
const QUARTER = 1.25;

// Read as files: a browser test cannot import a module that imports content.
const read = async (file: string): Promise<unknown> =>
  JSON.parse(await readFile(resolve(import.meta.dirname, '../content', file), 'utf8'));

const readRoom = async (): Promise<Room> => (await read('rooms/light-kinds.json')) as Room;

/** The floor of the bay that a light stands in, looked at every 20 cm, clear of the walls. */
function floorAround({ position }: RoomLight): Point[] {
  const middle = { x: Math.round(position.x / 4.8) * 4.8, z: position.z < 0 ? -2.8 : 2.4 };
  const places: Point[] = [];
  for (let x = -2.1; x <= 2.11; x += 0.2) {
    for (let z = -2.5; z <= 2.51; z += 0.2) {
      // A little above the floor: on it, a point would count as inside it.
      places.push({ x: middle.x + x, y: 0.01, z: middle.z + z });
    }
  }
  return places;
}

/** The point and four around it: an edge of a shadow between them would blur the measurement. */
const around = ({ x, y, z }: Point): Point[] =>
  [
    [0, 0],
    [0.25, 0],
    [-0.25, 0],
    [0, 0.25],
    [0, -0.25],
  ].map(([dx = 0, dz = 0]) => ({ x: x + dx, y, z: z + dz }));

/** The light level at the point and around it, for each point. */
const levelsAt = (game: JSHandle<DebugHook>, places: readonly Point[]): Promise<number[][]> =>
  game.evaluate(
    (hook, all) => all.map((some) => some.map(({ x, y, z }) => hook.lightLevelAt(x, y, z))),
    places.map(around),
  );

/** How squarely the light falls on the floor there. The light level does not count that. */
function squareness({ position }: RoomLight, { x, y, z }: Point): number {
  const up = position.y - y;
  return up / Math.hypot(position.x - x, up, position.z - z);
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)];
  if (middle === undefined) throw new Error('There is nothing to take the median of');
  return middle;
}

const apart = (a: number, b: number): number => Math.max(a, b) / Math.min(a, b);

test('looks as bright as the light level says, for every kind of light', async ({ page }) => {
  const room = await readRoom();
  // Nobody plays in this room, so the camera stands still.
  const { eye } = ((await read('cameras/standard.json')) as Camera).still;
  const game = await openGame(page, `${QUERY}&calibration=1`);
  await game.evaluate((hook, tick) => hook.frame(tick), CALM);
  const picture = await page.locator('canvas').screenshot();
  // What is drawn at a light hides the floor behind it, though the simulation does not know it.
  const drawn = room.lights.map(({ position }) => ({
    centre: position,
    size: { x: 1.9, y: 2.4, z: 1.9 },
  }));
  // It throws if the room ever gets a piece: this file cannot import those.
  const seen = new FakeWorld([...boxesOf(room, {}), ...drawn]);

  const kinds = [];
  for (const light of room.lights) {
    const places = floorAround(light).filter((place) =>
      around(place).every((point) => seen.lineOfSight(eye, point)),
    );
    const levels = await levelsAt(game, places);
    const bright = await brightness(page, picture, await spotsOf(game, places), {
      side: 3,
      linear: true,
    });
    const measured = places.map((place, i) => {
      const [level = 0, ...near] = levels[i] ?? [];
      return {
        level,
        near,
        light: bright[i] ?? 0,
        // What the picture makes of a level of 1, by what it shows here.
        gain: (bright[i] ?? 0) / squareness(light, place) / level,
      };
    });
    const lit = measured.filter(
      ({ level, near }) => level > 0.04 && level < 1 && near.every((value) => value > 0),
    );
    const dark = measured.filter(
      ({ level, near }) => level === 0 && near.every((value) => value < 0.01),
    );
    const levelsLit = lit.map(({ level }) => level);
    kinds.push({
      kind: light.source,
      lit: lit.length,
      from: Math.min(...levelsLit),
      to: Math.max(...levelsLit),
      gain: median(lit.map(({ gain }) => gain)),
      least: Math.min(...lit.map(({ gain }) => gain)),
      most: Math.max(...lit.map(({ gain }) => gain)),
      dark: dark.length,
      darkest: Math.max(...dark.map((place) => place.light)),
    });
  }
  console.table(
    kinds.map((kind) =>
      Object.fromEntries(
        Object.entries(kind).map(([name, value]) => [
          name,
          typeof value === 'number' ? Number(value.toFixed(4)) : value,
        ]),
      ),
    ),
  );

  const usual = median(kinds.map(({ gain }) => gain));
  expect(kinds).toHaveLength(6);
  for (const [index, { kind, lit, gain, least, most, dark, darkest }] of kinds.entries()) {
    expect.soft(lit, `${kind}: lit places`).toBeGreaterThanOrEqual(5);
    expect.soft(dark, `${kind}: dark places`).toBeGreaterThanOrEqual(3);
    // Whatever gives the light, and at every place: so half the level looks half as bright too.
    for (const other of kinds.slice(index + 1)) {
      expect.soft(apart(gain, other.gain), `${kind} and ${other.kind}`).toBeLessThan(QUARTER);
    }
    expect.soft(apart(least, usual), `${kind}, where it looks darkest`).toBeLessThan(QUARTER);
    expect.soft(apart(most, usual), `${kind}, where it looks brightest`).toBeLessThan(QUARTER);
    expect.soft(darkest / usual, `${kind}, where no light comes`).toBeLessThan(0.01);
  }
});

/** Where the spare fire is lit, in the bay of the rune, clear of the sign and its stone. */
const SPARE = { x: 3.6, y: 1.25, z: 1.4 };

test('looks as bright as the light level says under a spare fire, and dark once it is out', async ({
  page,
}) => {
  const room = await readRoom();
  const brazier = room.lights.find(({ source }) => source === 'brazier');
  if (!brazier) throw new Error('The room has no brazier');
  const { eye } = ((await read('cameras/standard.json')) as Camera).still;
  const spare: RoomLight = { ...brazier, position: SPARE };
  const fungus = room.lights.find(({ source }) => source === 'fungus');
  if (!fungus) throw new Error('The room has no fungus');
  const drawn = [...room.lights.map(({ position }) => position), SPARE].map((centre) => ({
    centre,
    size: { x: 1.9, y: 2.4, z: 1.9 },
  }));
  const seen = new FakeWorld([...boxesOf(room, {}), ...drawn]);
  const visible = (places: readonly Point[]): Point[] =>
    places.filter((place) => around(place).every((point) => seen.lineOfSight(eye, point)));
  const braziers = visible(floorAround(brazier));
  // Its own bay, and the one beside it, behind a wall.
  const own = visible(floorAround(spare));
  const beside = visible(floorAround(fungus));
  const places = [...braziers, ...own, ...beside];
  const look = async (game: JSHandle<DebugHook>, tick: number) => {
    await game.evaluate((hook, to) => hook.frame(to), tick);
    const picture = await page.locator('canvas').screenshot();
    return brightness(page, picture, await spotsOf(game, places), { side: 3, linear: true });
  };

  // The room without a spare fire, at the tick at which it will be out again: flames flicker.
  const plain = await openGame(page, `${QUERY}&calibration=1`);
  const never = await look(plain, CALM + 1);
  const neverLit = await levelsAt(plain, places);

  const game = await openGame(page, `${QUERY}&calibration=1&fires=1`);
  const before = await levelsAt(game, places);
  await game.evaluate((hook, at) => hook.fire(0, at), SPARE);
  const under = await look(game, CALM);
  const after = await levelsAt(game, places);
  await game.evaluate((hook) => hook.fire(0, null));
  const out = await look(game, CALM + 1);
  const gone = await levelsAt(game, places);

  /** What the picture makes of a level of 1, at each place from `first` on that only `light` lights. */
  const gains = (light: RoomLight, some: readonly Point[], first: number, alone: boolean) =>
    some.flatMap((place, i) => {
      const [level = 0, ...near] = after[first + i] ?? [];
      const [was = 0] = before[first + i] ?? [];
      const lit = level > 0.04 && level < 1 && near.every((value) => value > 0);
      if (!lit || (alone && was > 0)) return [];
      return [(under[first + i] ?? 0) / squareness(light, place) / level];
    });
  const usual = median(gains(brazier, braziers, 0, false));
  const spared = gains(spare, own, braziers.length, true);
  console.log(
    `brazier ${usual.toFixed(4)}, spare ${median(spared).toFixed(4)} from ${Math.min(...spared).toFixed(4)} to ${Math.max(...spared).toFixed(4)} over ${String(spared.length)} places`,
  );
  expect(spared.length).toBeGreaterThanOrEqual(5);
  expect(apart(median(spared), usual)).toBeLessThan(QUARTER);
  expect(apart(Math.min(...spared), usual)).toBeLessThan(QUARTER);
  expect(apart(Math.max(...spared), usual)).toBeLessThan(QUARTER);
  // Behind the wall it adds nothing, to the level and to the picture alike.
  const hidden = beside.flatMap((_, i) => {
    const at = braziers.length + own.length + i;
    const dark = (after[at] ?? []).every((value) => value < 0.01);
    return dark ? [under[at] ?? 0] : [];
  });
  expect(hidden.length).toBeGreaterThanOrEqual(3);
  expect(Math.max(...hidden) / usual).toBeLessThan(0.01);
  // Out again, the level and the picture are as in the room that never had it.
  expect(gone).toEqual(neverLit);
  const off = out.map((light, i) => Math.abs(light - (never[i] ?? 0)) / usual);
  expect(Math.max(...off)).toBeLessThan(0.02);
});

/** Where the flame of the barrel is that the shot `fire-burning` sets alight first. */
const BARREL = { x: 1, y: 1.6, z: 2 };
/** A tick on which its flames stand, and one long after it is burnt: the other two are not lit. */
const [ALIGHT, BURNT_OUT] = [330, 1100];

test('looks as bright as the light level says under a burning barrel, and nothing of it once it is burnt', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { eye } = ((await read('cameras/standard.json')) as Camera).still;
  // The gain of the picture, read under the brazier of the room of light.
  const lamps = await readRoom();
  const brazier = lamps.lights.find(({ source }) => source === 'brazier');
  if (!brazier) throw new Error('The room has no brazier');
  const seen = new FakeWorld([
    ...boxesOf(lamps, {}),
    ...lamps.lights.map(({ position }) => ({ centre: position, size: { x: 1.9, y: 2.4, z: 1.9 } })),
  ]);
  const under = floorAround(brazier).filter((place) =>
    around(place).every((point) => seen.lineOfSight(eye, point)),
  );
  const plain = await openGame(page, `${QUERY}&calibration=1`);
  await plain.evaluate((hook, tick) => hook.frame(tick), CALM);
  const brazierLevels = await levelsAt(plain, under);
  const brazierLit = await brightness(
    page,
    await page.locator('canvas').screenshot(),
    await spotsOf(plain, under),
    { side: 3, linear: true },
  );
  const usual = median(
    under.flatMap((place, i) => {
      const [level = 0, ...near] = brazierLevels[i] ?? [];
      const lit = level > 0.04 && level < 1 && near.every((value) => value > 0);
      return lit ? [(brazierLit[i] ?? 0) / squareness(brazier, place) / level] : [];
    }),
  );

  // Twice the same run, but that in the second his hand is not told to set the barrel alight. What
  // differs between the two pictures of a tick is the fire of the barrel, and nothing else.
  const script = SHOTS['fire-burning']?.script ?? [];
  const catches = script.filter(({ command }) => command.kind === 'interact')[1];
  if (!catches) throw new Error('The shot sets no barrel alight');
  // Up to where he stands at it: he goes no further.
  const stands = script.filter(({ at }) => at <= catches.at);
  /** The floor before the barrel, towards the camera, clear of the Warrior's shadow from it. */
  const places: Point[] = [];
  for (let x = -0.2; x <= 3.41; x += 0.3) {
    for (let z = 3.2; z <= 4.71; z += 0.3) places.push({ x, y: 0.01, z });
  }
  const look = async (commands: typeof script) => {
    const game = await openGame(
      page,
      `room=fire&width=${String(SIZE.width)}&height=${String(SIZE.height)}&paused=1&seed=1&calibration=1`,
    );
    for (const { at, command } of commands) {
      await game.evaluate(
        async (hook, [tick, told]) => {
          await hook.run(tick);
          await hook.play([told]);
        },
        [at, command] as const,
      );
    }
    const at = async (tick: number) => {
      await game.evaluate(async (hook, to) => {
        await hook.run(to);
        await hook.frame(to);
      }, tick);
      const picture = await page.locator('canvas').screenshot();
      return {
        levels: await levelsAt(game, places),
        light: await brightness(page, picture, await spotsOf(game, places), {
          side: 3,
          linear: true,
        }),
        stages: await game.evaluate((hook) => hook.burnables()?.map(({ stage }) => stage)),
      };
    };
    return { alight: await at(ALIGHT), out: await at(BURNT_OUT) };
  };
  const lit = await look(stands);
  const dark = await look(stands.filter((line) => line !== catches));

  expect(lit.alight.stages?.[2]).toBe('burning');
  expect(lit.out.stages?.[2]).toBe('burnt');
  expect(dark.alight.stages?.[2]).toBe('whole');
  const gains = places.flatMap((place, i) => {
    const [level = 0, ...near] = lit.alight.levels[i] ?? [];
    const [without = 0, ...darkNear] = dark.alight.levels[i] ?? [];
    const added = level - without;
    const clear = near.every((value, n) => value < 1 && value - (darkNear[n] ?? 0) > 0);
    if (added <= 0.04 || level >= 1 || !clear) return [];
    const shown = (lit.alight.light[i] ?? 0) - (dark.alight.light[i] ?? 0);
    return [shown / squareness({ ...brazier, position: BARREL }, place) / added];
  });
  console.log(
    `brazier ${usual.toFixed(4)}, barrel ${median(gains).toFixed(4)} from ${Math.min(...gains).toFixed(4)} to ${Math.max(...gains).toFixed(4)} over ${String(gains.length)} places`,
  );
  expect(gains.length).toBeGreaterThanOrEqual(5);
  expect(apart(median(gains), usual)).toBeLessThan(QUARTER);
  expect(apart(Math.min(...gains), usual)).toBeLessThan(QUARTER);
  expect(apart(Math.max(...gains), usual)).toBeLessThan(QUARTER);
  // Burnt, it adds nothing of its own, to the level and to the picture alike. But it has fallen apart,
  // and the torch in his hand now lights the floor that the whole barrel keeps in its shadow.
  const changes = places.map((_, i) => {
    const now = lit.out.levels[i] ?? [];
    const rises = now.map((level, n) => level - (dark.out.levels[i]?.[n] ?? 0));
    return { rises, shown: ((lit.out.light[i] ?? 0) - (dark.out.light[i] ?? 0)) / usual };
  });
  const same = changes.filter(({ rises }) => rises.every((rise) => rise === 0));
  const opened = changes.filter(({ rises }) => rises.every((rise) => rise > 0.1));
  console.log(
    `burnt: ${String(same.length)} places as before, ${String(opened.length)} out of its shadow, by ${Math.min(...opened.map(({ shown }) => shown)).toFixed(3)} at the least`,
  );
  expect(Math.min(...changes.flatMap(({ rises }) => rises))).toBeGreaterThanOrEqual(0);
  expect(same.length).toBeGreaterThanOrEqual(5);
  expect(Math.max(...same.map(({ shown }) => Math.abs(shown)))).toBeLessThan(0.02);
  expect(opened.length).toBeGreaterThanOrEqual(5);
  expect(Math.min(...opened.map(({ shown }) => shown))).toBeGreaterThan(0.02);
});

test('shows the shaft in the fog, and nothing beside it', async ({ page }) => {
  const room = await readRoom();
  const shaft = room.lights.find(({ source }) => source === 'shaft');
  if (!shaft) throw new Error('The room has no shaft');
  const game = await openGame(page, QUERY);
  await game.evaluate((hook) => hook.frame(1));
  const picture = await page.locator('canvas').screenshot();

  // Half way up, over the dark beyond the room.
  const { x, z } = shaft.position;
  const [within = 0, beside = 0] = await brightness(
    page,
    picture,
    await spotsOf(game, [
      { x, y: 3, z },
      { x: x - 1.5, y: 3, z: z + 1.5 },
    ]),
  );

  expect(within).toBeGreaterThan(beside + 12);
  expect(beside).toBeLessThan(6);
});
