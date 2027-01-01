// Brains among things that burn, at places that a seeded generator picks: none paces before a fire,
// and none stands where it could walk round. docs/design/ai.md says the same in words.
import { describe, expect, it } from 'vitest';

import { type BurnablePlacement, step } from '../../src';
import { createRng, type Rng } from '../../src/rng';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box, Point } from '../../src/world-query';
import { barrel, boxOf, FLOOR, kindle, SCORCHING } from '../combat/fire';
import { GOBLIN, WARRIOR } from '../combat/fixtures';
import { LIT, meeting, only, personalityOf, tell } from './scenes';

/** From the middle of the hall to its walls, in metres. */
const HALF = 8;
const wall = (x: number, z: number, wide: number, deep: number): Box => ({
  centre: { x, y: 2, z },
  size: { x: wide, y: 4, z: deep },
});
const HALL: readonly Box[] = [
  wall(0, -HALF - 0.25, 2 * HALF + 1, 0.5),
  wall(0, HALF + 0.25, 2 * HALF + 1, 0.5),
  wall(-HALF - 0.25, 0, 0.5, 2 * HALF),
  wall(HALF + 0.25, 0, 0.5, 2 * HALF),
];
/** The radii of the characters of the game. */
const RADII = [0.3, 0.3, 0.4, 0.55];
const TICKS = 600;

interface Setting {
  readonly radius: number;
  /** The walls inside the hall. */
  readonly inner: readonly Box[];
  readonly things: readonly BurnablePlacement[];
  readonly start: Point;
  readonly goal: Point;
  /** Whether a foe stands at the goal; else it searches there. */
  readonly forFoe: boolean;
}

const isIn = ({ centre, size }: Box, { x, z }: Point, grow: number): boolean =>
  Math.abs(x - centre.x) < size.x / 2 + grow && Math.abs(z - centre.z) < size.z / 2 + grow;

const isFree = (boxes: readonly Box[], place: Point, grow: number): boolean =>
  !boxes.some((box) => isIn(box, place, grow));

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

const between = (rng: Rng, from: number, to: number): number =>
  from + Math.round(rng.next() * (to - from) * 10) / 10;

const anywhere = (rng: Rng): Point => ({ x: between(rng, -6, 6), y: 0, z: between(rng, -6, 6) });

/** A place for a thing: most on the way, by the first thing or by a wall, where they matter. */
function spot(rng: Rng, { start, goal, inner, things }: Omit<Setting, 'radius' | 'forFoe'>): Point {
  const how = rng.next();
  const first = things[0]?.position;
  const [side] = inner;
  if (how < 0.4) {
    const along = 0.2 + rng.next() * 0.6;
    const x = start.x + (goal.x - start.x) * along + between(rng, -1, 1);
    return { x, y: 0, z: start.z + (goal.z - start.z) * along + between(rng, -1, 1) };
  }
  if (how < 0.7 && first) {
    return { x: first.x + between(rng, -1.5, 1.5), y: 0, z: first.z + between(rng, -1.5, 1.5) };
  }
  if (how < 0.85 && side) {
    const { centre, size } = side;
    const x = centre.x + between(rng, -size.x / 2 - 1, size.x / 2 + 1);
    return { x, y: 0, z: centre.z + between(rng, -size.z / 2 - 1, size.z / 2 + 1) };
  }
  return anywhere(rng);
}

/** A hall with up to two walls and three barrels, or `null` where the seed makes none. */
function settingOf(seed: number): Setting | null {
  const rng = createRng(seed);
  const radius = RADII[seed % RADII.length] ?? 0.3;
  const forFoe = seed % 8 >= RADII.length;
  const inner = Array.from({ length: Math.floor(rng.next() * 3) }, () => {
    const along = rng.next() < 0.5;
    const long = between(rng, 2, 8);
    const [x, z] = [between(rng, -3, 3), between(rng, -3, 3)];
    return wall(x, z, along ? long : 0.5, along ? 0.5 : long);
  });
  const walls = [...HALL, ...inner];
  const start = anywhere(rng);
  const goal = anywhere(rng);
  if (!isFree(walls, start, radius + 0.1) || !isFree(walls, goal, 0.6)) return null;
  if (apart(start, goal) < 2.5) return null;
  const things: BurnablePlacement[] = [];
  const wanted = 1 + Math.floor(rng.next() * 3);
  for (let made = 0; made < wanted; made += 1) {
    const at = spot(rng, { start, goal, inner, things });
    if (!isFree([...walls, ...things.map(boxOf)], at, 0.36)) continue;
    // To a goal in a fire it goes only as far as the rim.
    if (apart(at, start) < 0.9 + radius || apart(at, goal) < 1.5) continue;
    things.push(barrel(at.x, at.z, 0, { lasts: 60 }));
  }
  return things.length === 0 ? null : { radius, inner, things, start, goal, forFoe };
}

/** How far from its flame a body of this radius keeps, as the ways of these tests go. */
const keeps = (radius: number): number => Math.max(0.9, radius + 0.45) + 0.15;

/** Whether the floor leads from one place to within `near` of the goal, out of every fire. */
function leadsRound({ radius, inner, things, goal }: Setting, from: Point, near: number): boolean {
  const boxes = [...HALL, ...inner, ...things.map(boxOf)];
  const cell = 0.2;
  const count = Math.round((2 * HALF) / cell);
  const placeOf = (column: number, row: number): Point => ({
    x: -HALF + (column + 0.5) * cell,
    y: 0,
    z: -HALF + (row + 0.5) * cell,
  });
  const indexOf = (value: number) => Math.floor((value + HALF) / cell);
  const seen = new Set<number>();
  const queue: [number, number][] = [[indexOf(from.x), indexOf(from.z)]];
  for (let at = queue.pop(); at; at = queue.pop()) {
    const [column, row] = at;
    if (apart(placeOf(column, row), goal) <= near) return true;
    for (const [next, other] of [
      [column + 1, row],
      [column - 1, row],
      [column, row + 1],
      [column, row - 1],
    ] as const) {
      const key = next * count + other;
      if (next < 0 || other < 0 || next >= count || other >= count || seen.has(key)) continue;
      seen.add(key);
      const place = placeOf(next, other);
      if (!isFree(boxes, place, radius + 0.1)) continue;
      if (things.every(({ position }) => apart(place, position) >= keeps(radius))) {
        queue.push([next, other]);
      }
    }
  }
  return false;
}

/** Whether the way of the paths, which know of no fire that is only seen, leads out of every one. */
function isRouteOut(sim: RunningSim, { radius, things, goal }: Setting, from: Point): boolean {
  const points = Array.from({ length: 16 }, () => ({ x: 0, y: 0, z: 0 }));
  const count = sim.paths?.route(radius, from, goal, points) ?? 0;
  let at = from;
  for (const point of points.slice(0, count)) {
    for (let part = 0; part <= 40; part += 1) {
      const x = at.x + ((point.x - at.x) * part) / 40;
      const z = at.z + ((point.z - at.z) * part) / 40;
      const inFire = things.some(({ position }) => apart({ x, y: 0, z }, position) < keeps(radius));
      if (inFire) return false;
    }
    at = point;
  }
  return count > 0;
}

/** What goes wrong in a setting, in words, or `null`. */
function faultOf(setting: Setting): string | null {
  const { radius, inner, things, start, goal, forFoe } = setting;
  const boxes = [FLOOR, ...HALL, ...inner, ...things.map(boxOf)];
  const made = meeting({
    rules: SCORCHING,
    world: new FakeWorld(boxes),
    boxes,
    lights: LIT,
    burnables: things,
    goblin: {
      x: start.x,
      z: start.z,
      facing: 90,
      stats: { ...GOBLIN, radius, health: 500 },
    },
    warrior: forFoe
      ? { x: goal.x, z: goal.z, stats: { ...WARRIOR, health: 10_000 } }
      : { x: 15, z: 15 },
    personality: personalityOf({ weights: only('approach'), keepDistance: 1, lapses: 0 }),
  });
  const sim = made.sim as RunningSim;
  for (const thing of things.keys()) kindle(sim, thing, made.goblin);
  const body = sim.characters[made.goblin];
  if (!body) return 'no goblin';

  const near = forFoe ? 1.6 : 0.5;
  let arrived = false;
  let reversals: number[] = [];
  let last = { ...body.position };
  let way = { x: 0, z: 0 };
  /** Where it was in the last 3 s. */
  const lately: Point[] = [];
  for (let tick = 0; tick < TICKS; tick += 1) {
    tell(sim, forFoe ? 'alerted' : 'searching', goal, made.goblin, made.warrior);
    step(sim);
    const now = { ...body.position };
    const x = now.x - last.x;
    const z = now.z - last.z;
    if (Math.hypot(x, z) > 0.004) {
      const turned = x * way.x + z * way.z < 0;
      if (turned && things.some(({ position }) => apart(now, position) < 1.6)) reversals.push(tick);
      way = { x, z };
    }
    reversals = reversals.filter((each) => each > tick - 60);
    if (reversals.length > 3) return `paces at ${now.x.toFixed(1)}, ${now.z.toFixed(1)}`;
    arrived ||= apart(now, goal) <= near;
    lately.push(now);
    if (lately.length > 180) lately.shift();
    last = now;
  }
  const stands = !arrived && lately.every((place) => apart(place, last) < 0.4);
  if (!stands || !leadsRound(setting, last, near - 0.1)) return null;
  // Among walls it knows only the ways of the paths and its own turns: where both fail it stands.
  if (inner.length > 0 && !isRouteOut(sim, setting, last)) return null;
  return `stands at ${last.x.toFixed(1)}, ${last.z.toFixed(1)}`;
}

describe('a brain among things that burn, wherever they are', () => {
  it('neither paces before one nor stands where it could walk round', { timeout: 60_000 }, () => {
    const faults: string[] = [];
    let settings = 0;
    for (let seed = 1; seed <= 320; seed += 1) {
      const setting = settingOf(seed);
      if (!setting) continue;
      let fault: string | null;
      try {
        fault = faultOf(setting);
      } catch (error) {
        // A seed that puts a character into a wall makes no setting.
        if (!String(error).includes('no room to start')) throw error;
        continue;
      }
      settings += 1;
      if (fault !== null) faults.push(`seed ${String(seed)} ${fault}`);
    }

    expect(faults).toEqual([]);
    expect(settings).toBeGreaterThan(200);
  });
});
