// The paths over several floors (decisions 27 to 29 of docs/milestones/m4.md): a cell holds every
// height at which a body can stand, two are neighbours where the movement goes between them, and a
// route goes only where a body walks.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type Body,
  type Box,
  CLEARANCE,
  createPaths,
  createSim,
  type PathQuery,
  type Point,
  STEP,
  step,
  type Waypoint,
} from '../../src';
import { frameOf, MARGIN } from '../../src/paths/grid';
import { layersOf } from '../../src/paths/layers';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, GOBLIN as GOBLIN_STATS, RULES, RUNS, spawn, WARRIOR } from '../fixtures';
import { slab, stair } from '../walks';
import { unwalkedLegs, walkedTo } from './on-foot';
import { BRUTE, GOBLIN, lengthOf, lineOf } from './scenes';
import { follow } from './walking';

/** The treads of the stairs here, which the plan asks a brute to get up and down. */
const RISE = 0.125;
const RUN = 0.3;
const FLOOR = slab(-30, 30, -30, 30, 0);
/** The height of the gallery floors, in metres. */
const STOREY = 3;

/** A box by its ends along x and z and along y. */
const solid = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): Box => ({
  centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
  size: { x: x1 - x0, y: y1 - y0, z: z1 - z0 },
});

const stand = (x: number, y: number, z: number): Point => ({ x, y, z });

/**
 * A stair up toward +x that ends at x = `top` and the height `height`, `width` wide about `z`. Each
 * tread is solid down to the floor.
 */
function flight(top: number, z: number, height: number, width = 2): Box[] {
  const count = Math.round(height / RISE) - 1;
  return Array.from({ length: count }, (_, index) => {
    const from = top - (count - index) * RUN;
    return solid(from, from + RUN + 0.05, z - width / 2, z + width / 2, 0, (index + 1) * RISE);
  });
}

/** A platform from x = `x` to x + 4 m about `z`, `height` high, with a stair up its near side. */
function terrace(x: number, z: number, height: number, stairs: boolean): Box[] {
  return [solid(x, x + 4, z - 2, z + 2, 0, height), ...(stairs ? flight(x, z, height) : [])];
}

/** What walks here, with the stats that a run knows. */
const WALKERS = [
  { body: GOBLIN, stats: { ...GOBLIN_STATS, ...GOBLIN } },
  { body: BRUTE, stats: { ...WARRIOR, ...BRUTE } },
];

/** How near a body must come to a waypoint, across and in height, to go on to the next. */
const PASSED = 0.05;

/**
 * Walks the way in a run of the rules, by the commands of a player, and returns where the body ends:
 * short of the last waypoint if something holds it.
 */
function marched(
  boxes: readonly Box[],
  { stats }: (typeof WALKERS)[number],
  from: Point,
  way: readonly Waypoint[],
): Point {
  const start = spawn(stats, from.x, from.z);
  const sim = createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    lights: [],
    rules: RULES,
    characters: [{ ...start, position: { ...from } }],
  });
  const own = sim.characters[0];
  if (!own) throw new Error('nobody to walk');
  for (const next of way) {
    // Twice as long as the walk takes, and time to get round a corner that it slides on.
    const long = Math.hypot(next.x - own.position.x, next.z - own.position.z);
    let ticks = Math.ceil((120 * long) / stats.speed.walk) + 60;
    for (; ticks > 0; ticks -= 1) {
      const x = next.x - own.position.x;
      const z = next.z - own.position.z;
      const length = Math.hypot(x, z);
      if (length <= PASSED && Math.abs(own.position.y - next.y) <= STEP) break;
      step(sim, [{ kind: 'move', character: 0, x: x / length, z: z / length, pace: 'walk' }]);
    }
  }
  return { ...own.position };
}

/** Whether the body walks every leg of the way, both by the rule and in a run. */
function arrives(
  boxes: readonly Box[],
  walker: (typeof WALKERS)[number],
  from: Point,
  way: readonly Waypoint[],
): boolean {
  const end = way.at(-1);
  if (!end) return false;
  if (unwalkedLegs(new FakeWorld(boxes), walker.body, from, way).length > 0) return false;
  const came = marched(boxes, walker, from, way);
  return Math.hypot(came.x - end.x, came.z - end.z) <= 2 * PASSED && came.y === end.y;
}

/** The way there, both ends counted, or `null`. */
const wayOf = (paths: PathQuery, body: Body, from: Point, to: Point) =>
  lineOf(paths, body, from, to);

const stands = (boxes: readonly Box[], { radius, height }: Body, at: Point): boolean => {
  const world = new FakeWorld(boxes);
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  return (
    world.ground(0, at) === at.y &&
    !world.sweep({ radius: radius + CLEARANCE, height }, at, at, hit)
  );
};

/**
 * Terraces side by side, each with a height in steps and a stair or none, and some walls; and places
 * on the floor and on the terraces.
 */
const heights = fc.integer({ min: 2, max: 12 }).map((steps) => steps * RISE);
const terraces = fc
  .tuple(
    fc.array(fc.record({ height: heights, stairs: fc.integer({ min: 0, max: 4 }).map(Boolean) }), {
      minLength: 2,
      maxLength: 3,
    }),
    fc.array(fc.record({ x: between(-6, 14), z: between(3, 7), across: fc.boolean() }), {
      maxLength: 3,
    }),
  )
  .map(([platforms, walls]) => ({
    platforms,
    boxes: [
      FLOOR,
      ...platforms.flatMap(({ height, stairs }, index) => terrace(9 * index, 0, height, stairs)),
      ...walls.map(({ x, z, across }) =>
        solid(x, x + (across ? 4 : 0.5), z, z + (across ? 0.5 : 4), 0, 3),
      ),
    ],
  }));

/** A place on the floor or on one of the terraces. */
const spot = fc.record({
  on: fc.integer({ min: 0, max: 5 }),
  x: between(0, 1),
  z: between(0, 1),
});

function placeOf(
  platforms: readonly { height: number }[],
  { on, x, z }: { on: number; x: number; z: number },
): Point {
  const platform = platforms[on];
  return platform
    ? stand(9 * on + 0.7 + 2.6 * x, platform.height, -1.3 + 2.6 * z)
    : stand(-6 + 30 * x, 0, -5 + 12 * z);
}

const asked = fc.record({ terraces, from: spot, to: spot, walker: fc.constantFrom(...WALKERS) });

describe('over random terraces with stairs', () => {
  it('a body that walks a route by the rules arrives', async () => {
    let found = 0;
    let climbed = 0;
    await fc.assert(
      fc.property(asked, ({ terraces: { platforms, boxes }, from, to, walker }) => {
        const a = placeOf(platforms, from);
        const b = placeOf(platforms, to);
        fc.pre(stands(boxes, walker.body, a) && stands(boxes, walker.body, b));
        const way = wayOf(
          createPaths(new FakeWorld(boxes), boxes, [walker.body]),
          walker.body,
          a,
          b,
        );
        if (!way) return;
        found += 1;
        if (way.some(({ y }) => y !== a.y)) climbed += 1;

        expect(way.at(-1)).toEqual(b);
        expect(arrives(boxes, walker, a, way.slice(1))).toBe(true);
      }),
      { ...RUNS, numRuns: 150 },
    );

    expect(found).toBeGreaterThan(75);
    expect(climbed).toBeGreaterThan(20);
  });

  it('a route back is as long as the route there', async () => {
    await fc.assert(
      fc.property(asked, ({ terraces: { platforms, boxes }, from, to, walker }) => {
        const a = placeOf(platforms, from);
        const b = placeOf(platforms, to);
        fc.pre(stands(boxes, walker.body, a) && stands(boxes, walker.body, b));
        const paths = createPaths(new FakeWorld(boxes), boxes, [walker.body]);
        const there = wayOf(paths, walker.body, a, b);
        const back = wayOf(paths, walker.body, b, a);

        expect(back === null).toBe(there === null);
        expect(lengthOf(back ?? [])).toBeCloseTo(lengthOf(there ?? []), 9);
      }),
      { ...RUNS, numRuns: 300 },
    );
  });
});

/** A stair up toward +x from x = `foot`, `count` treads of which each is solid down to the floor. */
const treads = (foot: number, count: number, z0: number, z1: number): Box[] =>
  Array.from({ length: count }, (_, tread) => {
    const from = foot + tread * RUN;
    return solid(from, from + 0.35, z0, z1, 0, (tread + 1) * RISE);
  });

/** A floor from -7.5 to 7.5 m each way with a pit of 1.5 m in it. */
const pitted = (x0: number, x1: number, z0: number, z1: number): Box[] => [
  slab(-7.5, x0, -7.5, 7.5, 0),
  slab(x1, 7.5, -7.5, 7.5, 0),
  slab(x0, x1, -7.5, z0, 0),
  slab(x0, x1, z1, 7.5, 0),
  slab(x0, x1, z0, z1, -1.5),
];

describe('beside a stair', () => {
  it('takes no step from the floor to a tread that stands on it without walking it', () => {
    const boxes = [slab(-7.5, 7.5, -7.5, 7.5, 0), ...treads(-5.17, 4, 2.35, 4.35)];
    const from = stand(-4.875, 0.125, 2.375);
    const to = stand(-4.875, 0, 1.875);

    const way = wayOf(createPaths(new FakeWorld(boxes), boxes, [GOBLIN]), GOBLIN, from, to);

    expect(way).not.toBeNull();
    expect(unwalkedLegs(new FakeWorld(boxes), GOBLIN, from, (way ?? []).slice(1))).toEqual([]);
    expect(follow(boxes, GOBLIN, from, to)).toMatchObject({ arrived: true });
  });

  // Nodes lie on the line of its side.
  it('leaves no body short of a way that runs along its open side', () => {
    const boxes = [
      slab(-7.5, 7.5, -7.5, 7.5, 0),
      ...treads(-4, 16, -0.375, 1.625),
      solid(0.8, 4, -0.375, 1.625, 0, 2.125),
    ];

    const walked = follow(boxes, GOBLIN, stand(-1.85, 0, -1.51), stand(3.31, 2.125, -0.37));

    expect(walked).toMatchObject({ arrived: true, fell: false });
    expect(walked?.share).toBeLessThan(1.5);
  });
});

describe('at the rim of a pit', () => {
  const PIT = pitted(2.375, 4.375, 0.625, 2.125);
  const paths = createPaths(new FakeWorld(PIT), PIT, [GOBLIN, BRUTE]);

  it.each(WALKERS)(
    'a route keeps off the rim, and is walked at once, at $body.radius m',
    (walker) => {
      const { body } = walker;
      for (const [from, to] of [
        [stand(0, 0, 1), stand(7, 0, 0.8)],
        [stand(7, 0, 0.8), stand(0, 0, 1)],
      ] as const) {
        const way = wayOf(paths, body, from, to)?.slice(1) ?? [];

        for (const { x, z } of way.slice(0, -1)) {
          const off = Math.max(2.375 - x, x - 4.375, 0.625 - z, z - 2.125);
          expect(off).toBeGreaterThanOrEqual(MARGIN);
        }
        expect(follow(PIT, body, from, to)?.share).toBeLessThan(1.5);
      }
    },
  );

  // One whose middle is over the pit hangs on the rim: no walk takes a body there.
  it('ends a way short of a goal that hangs on it, and leads away from there', () => {
    const hanging = stand(2.4, 0, 1.4);
    const open = stand(-2, 0, 1.4);
    const world = new FakeWorld(PIT);

    const there = wayOf(paths, GOBLIN, open, hanging)?.slice(1) ?? [];
    const back = wayOf(paths, GOBLIN, hanging, open)?.slice(1) ?? [];

    expect(there.length).toBeGreaterThan(0);
    expect(unwalkedLegs(world, GOBLIN, open, there)).toEqual([]);
    expect(back.at(-1)).toEqual(open);
    expect(unwalkedLegs(world, GOBLIN, hanging, back)).toEqual([]);
  });
});

/**
 * A gallery at 3 m along +x from x = 0, over its own stair's foot to the west. Its floor is a slab,
 * so that one can stand under it.
 */
const GALLERY = [FLOOR, solid(0, 8, -3, 3, STOREY - 0.3, STOREY), ...flight(0, 0, STOREY)];
const ON_GALLERY = stand(6, STOREY, 1);
const UNDER_IT = stand(6, 0, 1);

describe('with a gallery', () => {
  const paths = createPaths(new FakeWorld(GALLERY), GALLERY, [GOBLIN, BRUTE]);

  it.each(WALKERS)('a route to a gallery goes by its stair, at $body.radius m', (walker) => {
    const from = stand(5, 0, -5);
    const way = wayOf(paths, walker.body, from, ON_GALLERY) ?? [];

    // Past the foot of the stair, 6.9 m out, and on to the far end.
    expect(Math.min(...way.map(({ x }) => x))).toBeLessThan(-5);
    expect(way.at(-1)).toEqual(ON_GALLERY);
    expect(arrives(GALLERY, walker, from, way.slice(1))).toBe(true);
    // And down again.
    const down = wayOf(paths, walker.body, ON_GALLERY, from) ?? [];
    expect(down.at(-1)).toEqual(from);
    expect(arrives(GALLERY, walker, ON_GALLERY, down.slice(1))).toBe(true);
  });

  // Straight from in front of the stair to the goal the body passes beside the stair and arrives
  // under the gallery: at the right place along x and z, and on the wrong floor.
  it('is not cut short by a straight leg that arrives under its place', () => {
    const wide = [FLOOR, solid(0, 8, -9, 9, 1.7, 2), ...flight(0, 0, 2, 1)];
    const from = stand(-8, 0, 0);
    const to = stand(1, 2, 8);

    const way = wayOf(createPaths(new FakeWorld(wide), wide, [GOBLIN]), GOBLIN, from, to);

    expect(way?.at(-1)).toEqual(to);
    expect(unwalkedLegs(new FakeWorld(wide), GOBLIN, from, (way ?? []).slice(1))).toEqual([]);
  });

  it('is gone under as if it were not there, and its floor is another', () => {
    const under = wayOf(paths, GOBLIN, stand(3, 0, -5), stand(3, 0, 5));
    expect(under).toEqual([stand(3, 0, -5), stand(3, 0, 5)]);

    // The place above is a long way round, for all that it is 3 m off.
    const up = wayOf(paths, GOBLIN, UNDER_IT, ON_GALLERY) ?? [];
    expect(lengthOf(up)).toBeGreaterThan(14);
    expect(lengthOf(wayOf(paths, GOBLIN, ON_GALLERY, UNDER_IT) ?? [])).toBeCloseTo(lengthOf(up), 9);

    // From above to below a place further on: one who walks straight there stays above.
    const [from, to] = [stand(3, STOREY, 1), stand(6, 0, 1)];
    const down = wayOf(paths, GOBLIN, from, to) ?? [];
    expect(down.at(-1)).toEqual(to);
    expect(arrives(GALLERY, WALKERS[0] ?? never(), from, down.slice(1))).toBe(true);
    expect(arrives(GALLERY, WALKERS[0] ?? never(), UNDER_IT, up.slice(1))).toBe(true);
  });
});

function never(): never {
  throw new Error('no walker');
}

/** The heights at which the cell about a place holds a node, from the lowest up. */
function heightsAt(boxes: readonly Box[], x: number, z: number): number[] {
  const frame = frameOf(boxes, [GOBLIN]);
  const { y, above } = layersOf(frame, boxes);
  const cell =
    Math.floor((z - frame.originZ) * 4) * frame.columns + Math.floor((x - frame.originX) * 4);
  const found: number[] = [];
  for (let node = cell; node >= 0; node = above[node] ?? -1) found.push(y[node] ?? NaN);
  return found;
}

describe('a cell', () => {
  it('holds each height at which one can stand, and one where there is one floor', () => {
    expect(heightsAt(GALLERY, 5, 0)).toEqual([0, STOREY]);
    expect(heightsAt(GALLERY, 5, -3.5)).toEqual([0]);
    // On the third tread of the stair, over a floor that is more than a step below.
    expect(heightsAt(GALLERY, -23 * RUN + 2.5 * RUN, 0)).toEqual([0, 3 * RISE]);
  });

  it('holds no height that the movement would leave at once', () => {
    // A rug on a floor, and a step on the rug: from the floor and the rug one goes up.
    const rug = [FLOOR, solid(-2, 2, -2, 2, 0, 0.2), solid(-1, 1, -1, 1, 0, 0.45)];

    expect(heightsAt(rug, 0.1, 0.1)).toEqual([0.45]);
  });
});

describe('with a ledge', () => {
  const LEDGE = [FLOOR, solid(0, 4, -2, 2, 0, 0.75)];
  const paths = createPaths(new FakeWorld(LEDGE), LEDGE, [GOBLIN, BRUTE]);

  it.each([GOBLIN, BRUTE])('a goal on a ledge without a stair gives 0, at $radius m', (body) => {
    expect(paths.route(body.radius, stand(-4, 0, 0), stand(2, 0.75, 0), [])).toBe(0);
    expect(paths.route(body.radius, stand(2, 0.75, 0), stand(-4, 0, 0), [])).toBe(0);
    // Against its foot, where nobody can stand, the way ends at the foot and not on the ledge.
    const out: Waypoint[] = [];
    const count = paths.route(body.radius, stand(-4, 0, 0), stand(-0.1, 0, 0), out);
    expect(count).toBeGreaterThan(0);
    expect(out[count - 1]?.y).toBe(0);
  });

  it('leads about on top for one who is on the ledge', () => {
    const [from, to] = [stand(0.5, 0.75, -1.5), stand(3.5, 0.75, 1.5)];
    const way = wayOf(paths, GOBLIN, from, to) ?? [];

    expect(way).toEqual([from, to]);
  });
});

/**
 * A tomb on a plinth of 23 cm, which shows 25 cm past each end of the upper tier, with a figure on
 * that. There is room to stand on those rims, and nobody can get there: the tier is over a step
 * above the floor.
 */
const TOMB = [
  FLOOR,
  solid(-1.1, 1.1, -0.65, 0.65, 0, 0.23),
  solid(-0.85, 0.85, -0.65, 0.65, 0, 0.52),
  solid(-0.3, 0.3, -0.3, 0.3, 0, 2),
];

it('leads to a place where nobody can stand by the floor, not by the rim of a tomb', () => {
  const paths = createPaths(new FakeWorld(TOMB), TOMB, [GOBLIN]);
  // In the figure, nearer to the rim than to the floor.
  const out: Waypoint[] = [];
  const count = paths.route(GOBLIN.radius, stand(-4, 0, 0), stand(-0.2, 0, 0), out);

  expect(count).toBeGreaterThan(0);
  expect(out[count - 1]?.y).toBe(0);
});

/** A passage of two walls 2 m apart, a stair of 12.5 cm on 30 cm in it, and a doorway 2 m wide. */
const PASSAGE = [
  ...stair(8, RISE, RUN),
  solid(-6, 12, -2, -1, 0, 4),
  solid(-6, 12, 1, 2, 0, 4),
  solid(-2.5, -2, -1.5, -1, 0, 4),
  solid(-2.5, -2, 1, 1.5, 0, 4),
];

it('a brute gets up and down a stair and through a doorway 2 m wide', () => {
  const walker = WALKERS[1] ?? never();
  const paths = createPaths(new FakeWorld(PASSAGE), PASSAGE, [BRUTE]);
  const low = stand(-5, 0, 0.3);
  const high = stand(5, 8 * RISE, -0.3);
  for (const [from, to] of [
    [low, high],
    [high, low],
  ] as const) {
    const way = wayOf(paths, BRUTE, from, to) ?? [];

    expect(way.at(-1)).toEqual(to);
    expect(arrives(PASSAGE, walker, from, way.slice(1))).toBe(true);
  }
});

it('a stair of 25 cm on 30 cm, which a body cannot climb, leads nowhere', () => {
  const steep = stair(4, 0.25, RUN);
  const paths = createPaths(new FakeWorld(steep), steep, [BRUTE]);

  expect(walkedTo(new FakeWorld(steep), BRUTE, stand(-3, 0, 0), stand(3, 0, 0))).toBeNaN();
  expect(paths.route(BRUTE.radius, stand(-3, 0, 0), stand(3, 1, 0), [])).toBe(0);
});

it('walks over no edge, however narrow', () => {
  // Two floors with a gap of 6 cm between them, far narrower than a cell, and a pillar in two
  // corners so that there is a grid over all of it.
  const halves = [
    slab(-6, -0.03, -6, 6, 0),
    slab(0.03, 6, -6, 6, 0),
    solid(-4, -3.5, -4, -3.5, 0, 2),
    solid(3.5, 4, 3.5, 4, 0, 2),
  ];
  const world = new FakeWorld(halves);
  const paths = createPaths(world, halves, [GOBLIN]);

  expect(walkedTo(world, GOBLIN, stand(-3, 0, 0), stand(3, 0, 0))).toBeNaN();
  expect(paths.route(GOBLIN.radius, stand(-3, 0, 0), stand(3, 0, 0), [])).toBe(0);
});

it('goes round a step under a beam, onto which there is no room to step', () => {
  // A dais of 25 cm under a beam at 1.35 m: a goblin of 1.2 m passes under it on the floor, and
  // has no room for its head on the dais.
  const boxes = [FLOOR, solid(-0.5, 0.5, -2, 2, 0, 0.25), solid(-0.5, 0.5, -2, 2, 1.35, 1.6)];
  const paths = createPaths(new FakeWorld(boxes), boxes, [GOBLIN]);
  const [from, to] = [stand(-3, 0, 0), stand(3, 0, 0)];
  const way = wayOf(paths, GOBLIN, from, to) ?? [];

  expect(way.at(-1)).toEqual(to);
  expect(lengthOf(way)).toBeGreaterThan(7);
  expect(arrives(boxes, WALKERS[0] ?? never(), from, way.slice(1))).toBe(true);
});

it('leads to what is under a goal that is off the ground', () => {
  const out: Waypoint[] = [];
  const paths = createPaths(new FakeWorld(GALLERY), GALLERY, [GOBLIN]);
  const count = paths.route(GOBLIN.radius, stand(3, 0, -5), stand(3, 1.5, 5), out);

  expect(out.slice(0, count)).toEqual([stand(3, 0, 5)]);
});
