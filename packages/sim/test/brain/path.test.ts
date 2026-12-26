// The way round walls: when a brain asks for one, what it keeps of it, and how it walks it.
import { describe, expect, it } from 'vitest';

import {
  type Box,
  createPaths,
  createSim,
  hashSim,
  type PathQuery,
  type Sim,
  simOf,
  step,
  type Waypoint,
  WAYPOINTS,
} from '../../src';
import { ASK_EVERY, createRoute, isTurn, waypointTo } from '../../src/brain/path';
import { createView } from '../../src/brain/view';
import { createCharacter } from '../../src/characters';
import { createAwareness } from '../../src/senses';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, GOBLIN_SKILLS, placed, RULES, WARRIOR } from '../combat/fixtures';
import { box, BRUTE } from '../paths/scenes';
import { decisionOf, GOBLINS, mindOf, ordersOf, viewOf } from './scenes';

/** A wall across the way from the origin to x = 6, from z = -3 to 3. */
const WALL = [box(2, 3, -3, 3)];
/** A cup that is open to the far side of the place: one who only steers stays in it. */
const CUP = [box(2, 2.5, -2.5, 2.5), box(-1, 2.5, -2.5, -2), box(-1, 2.5, 2, 2.5)];
/** Turns every sixth tick: 0.1 s. */
const PERSONALITY = { ...GOBLINS, decideEvery: 0.1 };
const EVERY = 6;

/** How one walks straight in a world of these boxes, as the real paths say. */
const straightIn = (boxes: readonly Box[]): PathQuery['straight'] => {
  const paths = createPaths(new FakeWorld(boxes), boxes, [GOBLIN]);
  return (body, from, to) => paths.straight(body, from, to);
};

/** Paths that answer with a way round the end of `WALL`, and note each question. */
function spy(answer: (to: Waypoint, out: Waypoint[]) => number = round) {
  const asked: { tick: number; x: number; z: number }[] = [];
  let tick = 0;
  const paths: PathQuery = {
    holds: () => true,
    untilFire: () => 1,
    burnsAt: () => false,
    straight: straightIn(WALL),
    route: (_radius, _from, to, out) => {
      asked.push({ tick, x: to.x, z: to.z });
      return answer(to, out);
    },
  };
  const at = (now: number): void => {
    tick = now;
  };
  return { paths, asked, at };
}

function round({ x, z }: Waypoint, out: Waypoint[]): number {
  Object.assign(out[0] ?? {}, { x: 0, z: 4 });
  Object.assign(out[1] ?? {}, { x, z });
  return 2;
}

/** One who stands at the origin and asks for its way, without a run around it. */
function standing(boxes: readonly Box[], paths: PathQuery) {
  const character = createCharacter(placed({ stats: GOBLIN }), 0);
  const view = createView(
    character,
    [],
    PERSONALITY,
    RULES,
    new FakeWorld(boxes),
    createAwareness,
    { ...paths, straight: straightIn(boxes) },
  );
  return { character, view, route: createRoute() };
}

/** Calls `waypointTo` on each tick from `from` for `ticks` ticks. */
function going(
  { view, route }: ReturnType<typeof standing>,
  ticks: number,
  goal: (tick: number) => Waypoint,
  {
    seen = false,
    from = 1,
    at,
  }: { seen?: boolean; from?: number; at?: (tick: number) => void } = {},
): (Waypoint | null)[] {
  return Array.from({ length: ticks }, (_, index) => {
    view.tick = from + index;
    at?.(view.tick);
    const by = waypointTo(view, route, goal(view.tick), seen);
    return by && { ...by };
  });
}

const still = (x: number, z: number) => () => ({ x, y: 0, z });

describe('when it asks for a way', () => {
  it('asks when the straight way is not clear, though it sees the place', () => {
    const { paths, asked, at } = spy();

    going(standing(WALL, paths), EVERY, still(6, 0), { seen: true, at });

    expect(asked).toHaveLength(1);
  });

  it('asks when a fire is in the straight way, though it sees the place', () => {
    const { paths, asked } = spy();

    going(standing([], { ...paths, untilFire: () => 0.5 }), EVERY, still(6, 0), { seen: true });

    expect(asked).toHaveLength(1);
  });

  it('does not ask for a place that it sees with nothing in the way', () => {
    const { paths, asked } = spy();

    const made = going(standing([], paths), 2 * ASK_EVERY, still(9, 0), { seen: true });

    expect(asked).toEqual([]);
    expect(made.every((by) => by === null)).toBe(true);
  });

  it.each([
    [3.1, 1],
    [2.9, 0],
  ])('asks for a place out of sight that is %d m off %d times', (far, times) => {
    const { paths, asked } = spy();

    going(standing([], paths), 2 * ASK_EVERY, still(far, 0));

    expect(asked).toHaveLength(times);
  });

  it('asks on its own turn only', () => {
    const { paths, asked, at } = spy();
    const one = standing(WALL, paths);

    going(one, 3 * ASK_EVERY, (tick) => ({ x: 6, y: 0, z: tick % 4 < 2 ? 2 : -2 }), { at });

    expect(asked.length).toBeGreaterThan(1);
    for (const { tick } of asked) {
      one.view.tick = tick;
      expect(isTurn(one.view), `tick ${String(tick)}`).toBe(true);
      expect(tick % EVERY).toBe(0);
    }
  });

  it.each([
    [0.9, 1],
    [1.1, 2],
  ])('asks again when the goal has moved %d m: %d times in all', (moved, times) => {
    const { paths, asked } = spy();

    going(standing(WALL, paths), 4 * ASK_EVERY, (tick) => ({
      x: 6,
      y: 0,
      z: tick > 2 * ASK_EVERY ? moved : 0,
    }));

    expect(asked).toHaveLength(times);
  });

  it('never asks more than once in 30 ticks, however its goal jumps about', () => {
    const { paths, asked, at } = spy();

    going(standing(WALL, paths), 600, (tick) => ({ x: 6, y: 0, z: tick % 4 < 2 ? 2 : -2 }), { at });

    expect(asked.length).toBeGreaterThan(10);
    const gaps = asked.slice(1).map(({ tick }, index) => tick - (asked[index]?.tick ?? 0));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(ASK_EVERY);
  });

  it('does not ask again for a place to which there is no way', () => {
    const { paths, asked } = spy(() => 0);

    const made = going(standing(WALL, paths), 6 * ASK_EVERY, still(6, 0));

    expect(asked).toHaveLength(1);
    expect(made.every((by) => by === null)).toBe(true);
  });

  it('goes on from the last waypoint of a way that was cut short', () => {
    // Every waypoint is where it stands, so it has passed them all at once.
    const { paths, asked } = spy((_to, out) => {
      for (const point of out) Object.assign(point, { x: 0, z: 0 });
      return WAYPOINTS;
    });

    going(standing(WALL, paths), 3 * ASK_EVERY, still(6, 0));

    expect(asked).toHaveLength(3);
  });
});

describe('what it keeps of the way', () => {
  const two = spy();

  it('goes straight for where the goal now is when the way is the straight way', () => {
    const { paths, asked } = spy((to, out) => {
      Object.assign(out[0] ?? {}, { x: to.x, z: to.z });
      return 1;
    });

    // It does not see the place, so it asks. The place then moves by less than asks for a new way.
    const made = going(standing([], paths), 2 * ASK_EVERY, (tick) => ({
      x: 6,
      y: 0,
      z: tick / 100,
    }));

    expect(asked).toHaveLength(1);
    expect(made.every((by) => by === null)).toBe(true);
  });

  it('makes for each waypoint until it is there, and then for the next', () => {
    const one = standing(WALL, two.paths);
    const [first] = going(one, EVERY, still(6, 0)).slice(-1);
    expect(first).toEqual({ x: 0, y: 0, z: 4 });

    one.character.position.z = 3.9;
    expect(going(one, 1, still(6, 0), { from: EVERY + 1 })).toEqual([{ x: 0, y: 0, z: 4 }]);
    one.character.position.z = 3.96;
    expect(going(one, 1, still(6, 0), { from: EVERY + 2 })).toEqual([{ x: 6, y: 0, z: 0 }]);
  });

  it('leaves out a waypoint once the one after it is straight ahead', () => {
    const one = standing(WALL, two.paths);
    going(one, EVERY, still(6, 0));

    // Past the end of the wall, the last is in the clear, but not the goal that has moved on.
    one.character.position.x = 1;
    one.character.position.z = 5;
    one.route.points[1] = { x: 4, y: 0, z: 4 };
    const made = going(one, EVERY, still(6, 0), { from: EVERY + 1 });

    expect(made.at(-1)).toEqual({ x: 4, y: 0, z: 4 });
  });

  it('asks again when a wall has come between it and its waypoint', () => {
    const { paths, asked } = spy();
    const one = standing([...WALL, box(-3, -1, 1, 2)], paths);
    going(one, 2 * ASK_EVERY, still(6, 0));
    expect(asked).toHaveLength(1);

    one.character.position.x = -4;
    going(one, EVERY, still(6, 0), { from: 2 * ASK_EVERY + 1 });

    expect(asked).toHaveLength(2);
  });

  it('forgets a way that it has not gone by for a while', () => {
    const { paths, asked } = spy();
    const one = standing(WALL, paths);
    going(one, EVERY, still(6, 0));

    going(one, EVERY, still(6, 0), { from: EVERY + ASK_EVERY });
    expect(asked).toHaveLength(1);
    going(one, EVERY, still(6, 0), { from: 3 * ASK_EVERY });

    expect(asked).toHaveLength(2);
  });
});

/** A goblin at the origin and a Warrior far out of sight and earshot, in a world of these boxes. */
function scene(
  boxes: readonly Box[],
  { withPaths = true, ally }: { withPaths?: boolean; ally?: Waypoint } = {},
): Sim {
  return createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    ...(withPaths ? { boxes } : {}),
    lights: [],
    rules: RULES,
    characters: [
      placed({ stats: WARRIOR, x: 400 }),
      {
        ...placed({ stats: GOBLIN, skills: GOBLIN_SKILLS, control: 'brain' }),
        personality: PERSONALITY,
      },
      // One of its own side, who stands where he is put.
      ...(ally ? [placed({ stats: GOBLIN, ...ally })] : []),
    ],
  });
}

/** Makes character `id` believe that it heard character `about` at a place, and steps once. */
function believing(
  sim: Sim,
  id: number,
  about: number,
  place: Waypoint,
  stage: 'searching' | 'alerted' = 'searching',
): void {
  const { now, ring } = (sim as RunningSim).senses[id] ?? { now: [], ring: [] };
  for (const known of [now, ...ring]) {
    const at = { x: place.x, y: 0, z: place.z };
    Object.assign(known[about] ?? {}, {
      stage,
      sense: 'hearing',
      tick: sim.tick,
      place: at,
    });
  }
  step(sim);
}

const placeOf = (sim: Sim, id = 1) => {
  const { x, z } = sim.characters[id]?.position ?? { x: NaN, z: NaN };
  return { x, z };
};

/** The tick on which the goblin is within 0.5 m of the place, or `NaN` if not in ten seconds. */
function walksTo(sim: Sim, place: Waypoint): number {
  while (sim.tick < 600) {
    believing(sim, 1, 0, place);
    const { x, z } = placeOf(sim);
    if (Math.hypot(x - place.x, z - place.z) <= 0.5) return sim.tick;
  }
  return NaN;
}

describe('one who walks to what it heard', () => {
  const BEYOND = { x: 5, y: 0, z: 0 };

  it('gets out of a cup that steering alone stays in', () => {
    expect(walksTo(scene(CUP, { withPaths: false }), BEYOND)).toBeNaN();
    expect(walksTo(scene(CUP), BEYOND)).toBeGreaterThan(0);
  });

  // The corner that it makes for first, and places round it.
  it.each([
    [0, 0],
    [-0.4, 0],
    [0.4, 0],
    [0, 0.4],
    [0, -0.4],
    [-0.8, 0],
    [0, 0.8],
  ])('gets past an ally who stands %d, %d m from a corner of its way', (dx, dz) => {
    const corner = { x: 1.625, y: 0, z: 3.375 };
    const sim = scene(WALL, { ally: { x: corner.x + dx, y: 0, z: corner.z + dz } });
    believing(sim, 1, 0, BEYOND);
    for (let tick = 0; tick < EVERY; tick += 1) believing(sim, 1, 0, BEYOND);
    expect(Math.abs(mindOf(sim, 1).route.points[0]?.z ?? 0)).toBe(corner.z);
    const alone = walksTo(scene(WALL), BEYOND);

    expect(walksTo(sim, BEYOND)).toBeLessThan(alone + 120);
  });

  it('goes by its way to an enemy too', () => {
    const near = (sim: Sim): number => {
      let least = Infinity;
      for (let tick = 0; tick < 600; tick += 1) {
        believing(sim, 1, 0, BEYOND, 'alerted');
        const { x, z } = placeOf(sim);
        least = Math.min(least, Math.hypot(x - BEYOND.x, z - BEYOND.z));
      }
      return least;
    };

    expect(near(scene(CUP, { withPaths: false }))).toBeGreaterThan(2.5);
    expect(near(scene(CUP))).toBeLessThan(2.5);
  });

  it('lists none once it goes no way, though it keeps the last for a while', () => {
    const sim = scene(CUP);
    for (let tick = 0; tick < 2 * EVERY; tick += 1) believing(sim, 1, 0, BEYOND);
    expect(decisionOf(sim, 1).waypoints.length).toBeGreaterThan(1);

    // It stands where it wants to be, so it asks for no way.
    const { x, z } = placeOf(sim);
    for (let tick = 0; tick < 3; tick += 1) believing(sim, 1, 0, { x, y: 0, z });

    expect(mindOf(sim, 1).route.count).toBeGreaterThan(0);
    expect(decisionOf(sim, 1).waypoints).toEqual([]);
  });

  it('lists the waypoints that it has yet to pass', () => {
    const sim = scene(CUP);
    for (let tick = 0; tick < 2 * EVERY; tick += 1) believing(sim, 1, 0, BEYOND);

    const { waypoints } = decisionOf(sim, 1);

    expect(waypoints.length).toBeGreaterThan(1);
    expect(waypoints.at(-1)).toEqual(BEYOND);
    // A copy: what the hook hands out changes nothing.
    expect(waypoints[0]).not.toBe(mindOf(sim, 1).route.points[0]);
  });

  it('counts the way it keeps as part of the state of the run', () => {
    const sim = scene(CUP);
    for (let tick = 0; tick < 2 * EVERY; tick += 1) believing(sim, 1, 0, BEYOND);
    const before = hashSim(sim);

    const point = mindOf(sim, 1).route.points[0];
    if (point) point.x += 1;

    expect(hashSim(sim)).not.toBe(before);
  });

  it.each([
    [
      'paths that know no way',
      (): PathQuery => ({
        holds: () => true,
        route: () => 0,
        straight: straightIn(CUP),
        untilFire: () => 1,
        burnsAt: () => false,
      }),
    ],
    [
      'paths that do not hold its radius',
      (): PathQuery => createPaths(new FakeWorld(CUP), CUP, [BRUTE]),
    ],
  ])('steers as before with %s', (_what, make) => {
    const before = scene(CUP, { withPaths: false });
    const without = scene(CUP);
    viewOf(without, 1).paths = make();

    for (let tick = 0; tick < 300; tick += 1) {
      believing(before, 1, 0, BEYOND);
      believing(without, 1, 0, BEYOND);
      expect(ordersOf(without)).toEqual(ordersOf(before));
      expect(placeOf(without)).toEqual(placeOf(before));
    }
  });

  it('goes by where it believes the other is, not by where he is', () => {
    const acted = scene(CUP);
    const stood = scene(CUP);
    for (let tick = 0; tick < 120; tick += 1) {
      believing(acted, 1, 0, BEYOND);
      believing(stood, 1, 0, BEYOND);
      const [warrior] = (acted as RunningSim).characters;
      if (warrior) warrior.position.z += 0.5;

      expect(mindOf(acted, 1).route).toEqual(mindOf(stood, 1).route);
    }
  });
});

it('it never asks twice in a tick', () => {
  const characters = [
    placed({ stats: WARRIOR, x: 400 }),
    ...[-1, 0, 1].map((z) => ({
      ...placed({ stats: GOBLIN, skills: GOBLIN_SKILLS, control: 'brain', z: z * 1.2 }),
      personality: PERSONALITY,
    })),
  ];
  const sim = createSim({
    seed: 1,
    world: new FakeWorld(WALL),
    boxes: WALL,
    lights: [],
    rules: RULES,
    characters,
  });
  const { paths, asked, at } = spy();
  for (const id of [1, 2, 3]) viewOf(sim, id).paths = paths;

  for (let tick = 1; tick <= 300; tick += 1) {
    at(tick);
    const { senses } = sim as RunningSim;
    for (const id of [1, 2, 3]) {
      const { now, ring } = senses[id] ?? { now: [], ring: [] };
      for (const known of [now, ...ring]) {
        const place = { x: 6, y: 0, z: tick % 60 < 30 ? 2 : -2 };
        Object.assign(known[0] ?? {}, { stage: 'searching', sense: 'hearing', tick, place });
      }
    }
    step(sim);
  }

  expect(asked.length).toBeGreaterThan(10);
  expect(new Set(asked.map(({ tick }) => tick)).size).toBe(asked.length);
});

it('builds the paths of a recorded fight from its boxes', () => {
  const characters = [placed({ stats: WARRIOR, x: 6 })];
  const setup = { seed: 1, boxes: WALL, lights: [], rules: RULES, characters };

  const { paths } = simOf(setup, new FakeWorld(WALL)) as RunningSim;

  expect(paths?.holds(WARRIOR.radius)).toBe(true);
});

describe('a few centimetres short of a waypoint', () => {
  // The way goes by the end of the wall with a centimetre to spare, and it is 2 cm nearer to it.
  const way = (_: Waypoint, out: Waypoint[]): number => {
    Object.assign(out[0] ?? {}, { x: 0, y: 0, z: 3.32 });
    Object.assign(out[1] ?? {}, { x: 6, y: 0, z: 3.32 });
    return 2;
  };
  const beside = (z: number) => {
    const { paths } = spy(way);
    const one = standing(WALL, paths);
    one.character.position.z = z;
    return going(one, EVERY, () => ({ x: 6, y: 0, z: 3.32 })).at(-1);
  };

  it('goes on to it while it cannot walk from where it is to the next', () => {
    expect(beside(3.3)).toEqual({ x: 0, y: 0, z: 3.32 });
  });

  it('has passed it where it can', () => {
    expect(beside(3.33)).toEqual({ x: 6, y: 0, z: 3.32 });
  });
});

describe('over several floors', () => {
  /** A ledge of 75 cm ahead, on a floor, with no stair. */
  const LEDGE = [box(-20, 20, -20, 20, -0.3, 0), box(1.5, 4, -2, 2, 0, 0.75)];

  /** The waypoints that a way of one and then one at `to.y` would be: up at `height`. */
  const above = (height: number) => (to: Waypoint, out: Waypoint[]) => {
    Object.assign(out[0] ?? {}, { x: 0, y: height, z: 0 });
    Object.assign(out[1] ?? {}, to);
    return 2;
  };

  it('has not passed a waypoint under or over it, further off than a step', () => {
    const { paths } = spy(above(3));
    const made = going(standing(WALL, paths), EVERY, still(6, 0));

    expect(made.at(-1)).toEqual({ x: 0, y: 3, z: 0 });
  });

  it('has passed a waypoint within a step of its height', () => {
    const { paths } = spy(above(0.3));
    const made = going(standing(WALL, paths), EVERY, still(6, 0));

    expect(made.at(-1)).toEqual({ x: 6, y: 0, z: 0 });
  });

  it('asks again at its own height when there is no way to that of what it goes to', () => {
    const heights: number[] = [];
    const { paths } = spy((to, out) => {
      heights.push(to.y);
      return to.y === 0 ? round(to, out) : 0;
    });
    const made = going(standing(WALL, paths), EVERY, () => ({ x: 6, y: 0.75, z: 0 }));

    expect(heights).toEqual([0.75, 0]);
    expect(made.at(-1)).toEqual({ x: 0, y: 0, z: 4 });
  });

  it('asks anew when its goal has gone to another floor, though not across', () => {
    const { paths, asked } = spy();
    const one = standing(WALL, paths);
    going(one, 3 * ASK_EVERY, (tick) => ({ x: 6, y: tick > ASK_EVERY ? 3 : 0, z: 0 }));

    expect(asked).toHaveLength(2);
  });

  it('asks for the way to a thing over its head, though one walks straight to under it', () => {
    const gallery = [box(-20, 20, -20, 20, -0.3, 0), box(1.5, 4, -2, 2, 2.7, 3)];
    const { paths, asked } = spy(() => 0);
    going(standing(gallery, paths), EVERY, () => ({ x: 2, y: 3, z: 0 }), { seen: true });

    expect(asked.length).toBeGreaterThan(0);
  });

  it('asks for the way to a thing on a ledge, though it sees it close before it', () => {
    const { paths, asked } = spy(() => 0);
    going(standing(LEDGE, paths), EVERY, () => ({ x: 2, y: 0.75, z: 0 }), { seen: true });

    expect(asked.length).toBeGreaterThan(0);
  });
});
