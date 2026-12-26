// What must hold in content/, beyond what its schemas can say.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import {
  CLEARANCE,
  createSim,
  footingAt,
  type IWorldQuery,
  type LightPlacement,
  lightLevelAt,
  type Point,
  STEP,
  step,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import type { Room, RoomBox, RoomPiece, Spawn } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  CAMERAS,
  CHARACTERS,
  CONTENT,
  entry,
  LIGHT_SOURCES,
  PIECES,
  ROOMS,
  SKILLS,
  TEMPLATES,
} from '../src/content';
import {
  DOORWAY_RULES,
  distanceTo,
  joined,
  loosePairs,
  ROUNDING,
  solid,
  top,
  bottom,
} from './room-rules';
import { heightsOf, placeKey, walkedFrom } from './standing';

const root = resolve(import.meta.dirname, '../../../content');

describe('the tables of content.ts', () => {
  const folders = readdirSync(root, { withFileTypes: true })
    .filter((item) => item.isDirectory() && item.name !== 'node_modules')
    .map(({ name }) => name);

  it('are one for each folder of content/', () => {
    expect(Object.keys(CONTENT).sort()).toEqual(folders.sort());
  });

  it.each(folders)('hold every file of %s/ and nothing else', (folder) => {
    const files = Object.fromEntries(
      readdirSync(join(root, folder))
        .filter((file) => file.endsWith('.json'))
        .map((file) => [
          file.slice(0, -'.json'.length),
          JSON.parse(readFileSync(join(root, folder, file), 'utf8')) as unknown,
        ]),
    );

    expect(CONTENT[folder as keyof typeof CONTENT]).toEqual(files);
  });

  it('refuse a name they do not hold', () => {
    expect(() => entry(ROOMS, 'constructor')).toThrow("content/ has no 'constructor'");
  });
});

it('give every character a skill and every room a box', () => {
  for (const { id, skills } of Object.values(CHARACTERS)) expect(skills, id).not.toEqual([]);
  for (const room of Object.values(ROOMS)) expect(solid(room), room.id).not.toEqual([]);
});

/**
 * Whether the top of a box is at height 0, as the floor of most rooms is. How it is drawn does not
 * say so, for under slabs of stone the floor itself is not drawn.
 */
const atNought = (box: RoomBox): boolean => Math.abs(top(box)) < ROUNDING;

/** Those of these boxes that neither reach into the floor nor hang on one that does. */
function floating(boxes: readonly RoomBox[], floors: readonly RoomBox[]): RoomBox[] {
  let held = floors;
  let left = [...boxes];
  while (held.length > 0) {
    const next = left.filter((box) => held.some((other) => joined(box, other)));
    left = left.filter((box) => !next.includes(box));
    held = next;
  }
  return left;
}

function bodyOf({ character }: Spawn): { radius: number; height: number } {
  return entry(CHARACTERS, character);
}

/** The body that gets to the most places: it fits wherever another does. */
const SMALLEST = Object.values(CHARACTERS).reduce((a, b) => (b.radius < a.radius ? b : a));
const WIDEST = Math.max(...Object.values(CHARACTERS).map(({ radius }) => radius));

/** Where the smallest body gets to from the spawns, or in a room without any from its floor. */
function stoodIn(room: Room, world: IWorldQuery): Point[] {
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  const swept = { radius: SMALLEST.radius + CLEARANCE, height: SMALLEST.height };
  const onTheFloor = steps(-12, 12, 1)
    .flatMap((x) => steps(-12, 12, 1).map((z) => ({ x, y: 0, z })))
    .filter((place) => world.ground(0, place) === 0 && !world.sweep(swept, place, place, hit));
  const from = room.spawns.length > 0 ? room.spawns.map(({ position }) => position) : onTheFloor;
  return walkedFrom(world, SMALLEST, from);
}

/**
 * The boxes of a room's own that a body stands on: a floor is any top that is stood on, at whatever
 * height.
 */
function floorsOf(room: Room, stood: readonly Point[]): RoomBox[] {
  return room.boxes.filter((box) =>
    stood.some((place) => Math.abs(place.y - top(box)) < ROUNDING && distanceTo(box, place) === 0),
  );
}

/** Whether two boxes are alike along an axis: as long, and in the same place. */
const alike = (a: RoomBox, b: RoomBox, axis: 'x' | 'z'): boolean =>
  Math.abs(a.centre[axis] - b.centre[axis]) < ROUNDING &&
  Math.abs(a.size[axis] - b.size[axis]) < ROUNDING;

/**
 * The treads of the stairs, as the rise and the run from each to the next: two boxes that meet,
 * alike across the way that the stair goes and as long along it, the second a step or less higher.
 */
function treadsOf(boxes: readonly RoomBox[]): { rise: number; run: number }[] {
  return boxes.flatMap((low) =>
    boxes.flatMap((high) =>
      (['x', 'z'] as const).flatMap((along) => {
        const across = along === 'x' ? 'z' : 'x';
        const rise = top(high) - top(low);
        const run = Math.abs(high.centre[along] - low.centre[along]);
        const next =
          alike(low, high, across) &&
          Math.abs(low.size[along] - high.size[along]) < ROUNDING &&
          run > ROUNDING &&
          run < low.size[along] &&
          rise > ROUNDING &&
          rise <= STEP + ROUNDING;
        return next ? [{ rise, run }] : [];
      }),
    ),
  );
}

/** Those treads that a body of some size cannot climb (decision 11 of docs/milestones/m4.md). */
const tooSteep = (boxes: readonly RoomBox[]): { rise: number; run: number }[] =>
  treadsOf(boxes).filter(
    ({ rise, run }) => Math.floor(STEP / rise + ROUNDING) * run < WIDEST + CLEARANCE - ROUNDING,
  );

/** The narrowest that a gap in a floor may be, in metres. */
const SLIT = 0.5;

/** The places along an axis where a box begins or ends. Between two of them nothing changes. */
const facesOf = (boxes: readonly RoomBox[], axis: 'x' | 'z'): number[] =>
  [
    ...new Set(
      boxes.flatMap(({ centre, size }) => [
        centre[axis] - size[axis] / 2,
        centre[axis] + size[axis] / 2,
      ]),
    ),
  ].sort((a, b) => a - b);

/**
 * The gaps narrower than `SLIT` between two places of a floor that are within a step of each other,
 * along x and along z. `stood` are the heights of the floors. Higher than a step is a wall, not a gap.
 */
function slitsOf(boxes: readonly RoomBox[], stood: readonly number[]): string[] {
  const world = new FakeWorld(boxes);
  const stands = { y: 0 };
  const slits = new Set<string>();
  for (const [along, across] of [
    ['x', 'z'],
    ['z', 'x'],
  ] as const) {
    const cells = facesOf(boxes, along);
    const lines = facesOf(boxes, across);
    for (let line = 1; line < lines.length; line += 1) {
      const beside = ((lines[line - 1] ?? 0) + (lines[line] ?? 0)) / 2;
      /** The height of the floor that was last passed over, and how wide the gap after it is. */
      let floor: number | null = null;
      let gap = 0;
      for (let cell = 1; cell < cells.length; cell += 1) {
        const [start = 0, end = 0] = [cells[cell - 1], cells[cell]];
        const place = { x: 0, y: floor ?? 0, z: 0 };
        place[along] = (start + end) / 2;
        place[across] = beside;
        const highest = Math.max(
          -Infinity,
          ...boxes.filter((box) => distanceTo(box, place) === 0).map(top),
        );
        if (floor !== null && highest <= world.ground(0, place) + ROUNDING) {
          if (footingAt(world, 0, place, floor, stands) !== 'ground') {
            gap += end - start;
            continue;
          }
          if (gap > 0 && gap < SLIT - ROUNDING) {
            slits.add(
              `along ${along} at ${across} = ${beside.toFixed(2)}, up to ${start.toFixed(2)}`,
            );
          }
        }
        floor = stood.includes(Math.round(highest * 1000) / 1000 + 0) ? highest : null;
        gap = 0;
      }
    }
  }
  return [...slits];
}

describe.each(Object.values(ROOMS))('the room $id', (room: Room) => {
  const { spawns } = room;
  const boxes = solid(room);
  const world = new FakeWorld(boxes);
  const stood = stoodIn(room, world);
  const floors = floorsOf(room, stood);

  // In between, sight would slip along the plane two boxes share.
  it('has boxes that overlap by 5 cm or more where they meet, and stand clear otherwise', () => {
    expect(loosePairs(boxes)).toEqual([]);
  });

  it('has no box of its own that floats: each is a floor or reaches into one', () => {
    const own = room.boxes.filter((box) => !floors.includes(box));

    expect(own.filter((box) => !floors.some((floor) => joined(box, floor)))).toEqual([]);
  });

  // A floor that is higher up hangs on those below it, by a stair or by what it stands on.
  it('has boxes that all hold to the floor at 0 or below', () => {
    const ground = floors.filter((floor) => top(floor) < ROUNDING);

    expect(
      floating(
        room.boxes.filter((box) => !ground.includes(box)),
        ground,
      ),
    ).toEqual([]);
  });

  it('has no piece that floats: its boxes hold together and reach into the floor', () => {
    for (const piece of room.pieces) {
      expect(floating(solid({ ...room, boxes: [], pieces: [piece] }), floors), piece.piece).toEqual(
        [],
      );
    }
  });

  it('puts every spawn on the ground under it', () => {
    for (const { character, position } of spawns) {
      expect(position.y, character).toBe(world.ground(0, position));
    }
  });

  it('puts every spawn clear of the boxes', () => {
    for (const spawn of spawns) {
      const { radius, height } = bodyOf(spawn);
      // The floor is under the feet, not in the way: its top is at their height.
      const inTheWay = boxes.filter(
        (box) => top(box) > spawn.position.y + ROUNDING && bottom(box) < spawn.position.y + height,
      );
      for (const box of inTheWay) {
        expect(distanceTo(box, spawn.position), spawn.character).toBeGreaterThan(radius);
      }
    }
  });

  it('puts every spawn clear of the others', () => {
    for (const [index, a] of spawns.entries()) {
      for (const b of spawns.slice(index + 1)) {
        const dx = a.position.x - b.position.x;
        const dz = a.position.z - b.position.z;
        expect(Math.sqrt(dx * dx + dz * dz)).toBeGreaterThan(bodyOf(a).radius + bodyOf(b).radius);
      }
    }
  });

  // docs/milestones/m4-doors.md, slice 15a.
  it.each(Object.entries(DOORWAY_RULES))('holds that %s', (_, rule) => {
    expect(rule(room, [])).toEqual([]);
  });

  it('has no stair that a body cannot climb', () => {
    expect(tooSteep(boxes)).toEqual([]);
  });

  it('has no floor with a slit narrower than half a metre', () => {
    expect(slitsOf(boxes, heightsOf(stood))).toEqual([]);
  });

  // So that nothing becomes a stair by accident (decision 12).
  it('can be stood on at these heights and no other', () => {
    expect(heightsOf(stood)).toEqual(STOOD[room.id]);
  });
});

describe('a stair that a body cannot climb', () => {
  /** A tread from `x` that is as long as its run and 5 cm, up to `top`. */
  const tread = (x: number, run: number, top: number): RoomBox => ({
    stone: 'floor',
    centre: { x: x + (run + 0.05) / 2, y: top / 2, z: 0 },
    size: { x: run + 0.05, y: top, z: 2 },
  });
  const flight = (rise: number, run: number): RoomBox[] =>
    Array.from({ length: 4 }, (_, index) => tread(index * run, run, (index + 1) * rise));

  it('would be caught, and one of 12.5 cm on 30 cm is not', () => {
    expect(tooSteep(flight(0.25, 0.3))).toHaveLength(3);
    expect(tooSteep(flight(0.125, 0.25))).toHaveLength(3);
    expect(treadsOf(flight(0.125, 0.3))).toHaveLength(3);
    expect(tooSteep(flight(0.125, 0.3))).toEqual([]);
  });
});

describe('a slit in a floor', () => {
  const half = (from: number, to: number, top = 0): RoomBox => ({
    stone: 'floor',
    centre: { x: (from + to) / 2, y: top - 0.5, z: 0 },
    size: { x: to - from, y: 1, z: 4 },
  });

  it('would be caught, and a pit of half a metre or a step down is none', () => {
    expect(slitsOf([half(-5, 0), half(0.3, 5)], [0])).not.toEqual([]);
    expect(slitsOf([half(-5, 0), half(0.3, 5), half(-5, 5, -2)], [-2, 0])).not.toEqual([]);
    expect(slitsOf([half(-5, 0), half(0.5, 5), half(-5, 5, -2)], [-2, 0])).toEqual([]);
    expect(slitsOf([half(-5, 0), half(0.3, 5), half(-5, 5, -0.25)], [-0.25, 0])).toEqual([]);
  });

  it('is none where a wall stands in the gap', () => {
    expect(slitsOf([half(-5, 0), half(0.3, 5), half(-0.05, 0.35, 2)], [0])).toEqual([]);
  });
});

describe('the room of the heights', () => {
  const room = entry(ROOMS, 'heights');
  const world = new FakeWorld(solid(room));
  const [player] = room.spawns;
  if (!player) throw new Error('The room has no player');
  const walked = walkedFrom(world, entry(CHARACTERS, player.character), [player.position]);

  it('has three stairs: of 24 treads, of 6 and of 16', () => {
    expect(treadsOf(solid(room))).toHaveLength(23 + 5 + 15);
  });

  it.each(Object.values(CHARACTERS))('lets the $id walk up and down all of it', (character) => {
    const reached = walkedFrom(world, character, [player.position]);

    expect(heightsOf(reached)).toEqual(STOOD['heights']);
  });

  it('has a way out of every pit', () => {
    const bottom = walked.find(({ y }) => y === -2);
    if (!bottom) throw new Error('Nobody gets to the floor of the pit');
    const back = walkedFrom(world, entry(CHARACTERS, player.character), [bottom]);

    expect(new Set(back.map(placeKey))).toEqual(new Set(walked.map(placeKey)));
  });
});

/** A rule of doorways, broken in the room of the doors: what it says of that. */
describe('a room of doorways that breaks a rule', () => {
  const room = entry(ROOMS, 'doors');
  const [first, second] = room.doorways;
  const [near, far] = room.areas;
  const [warrior] = room.spawns;
  const [, brazier] = room.lights;
  if (!first || !second || !near || !far || !warrior || !brazier) {
    throw new Error('The room of the doors lacks something');
  }
  const broken = (rule: string, changed: Partial<Room>, marks: readonly Point[] = []) =>
    DOORWAY_RULES[rule]?.({ ...room, ...changed }, marks);
  const doorway = (changed: Partial<typeof first>): Partial<Room> => ({
    doorways: [{ ...first, ...changed }, second],
  });
  const sized = (z: number): Partial<Room> => doorway({ size: { ...first.size, z } });

  it('would be caught with a doorway that does not join two areas', () => {
    const rule = 'every doorway joins two areas of its room';

    expect(broken(rule, {})).toEqual([]);
    expect(broken(rule, doorway({ between: [0, 0] }))).toEqual(['doorway 0']);
    expect(broken(rule, doorway({ between: [0, 2] }))).toEqual(['doorway 0']);
    // In the low wall towards +x, beside one area only.
    expect(broken(rule, doorway({ centre: { ...first.centre, x: 4 } }))).toEqual(['doorway 0']);
  });

  it('would be caught with a doorway as thick one way as the other', () => {
    const rule = 'a doorway is thicker one way than the other';

    expect(broken(rule, sized(0.3))).toEqual(['doorway 0']);
  });

  it('would be caught with a doorway that its walls or its floor do not hold', () => {
    const rule = "a doorway's box overlaps the walls beside it and the floor by 5 cm or more";

    // It only touches the walls, and then stands clear of them.
    expect(broken(rule, sized(2))).toContain('doorway 0 meets a box loosely');
    expect(broken(rule, sized(1.9))).toEqual([
      'doorway 0 has no wall at its least z',
      'doorway 0 has no wall at its most z',
    ]);
    const [, ...walls] = room.boxes;
    expect(broken(rule, { boxes: walls })).toContain('doorway 0 has no floor');
    // A wall lower than the doorway is none that holds it.
    const low = room.boxes.map((box) =>
      box.centre.z === -5.025
        ? { ...box, centre: { ...box.centre, y: 0.35 }, size: { ...box.size, y: 1.3 } }
        : box,
    );
    expect(broken(rule, { boxes: low })).toEqual(['doorway 0 has no wall at its least z']);
  });

  it('would be caught with areas that overlap', () => {
    const rule = 'no two areas of a room overlap';
    const wide = { ...far, size: { ...far.size, x: far.size.x + 0.5 } };

    expect(broken(rule, { areas: [near, wide] })).toEqual(['areas 0 and 1']);
  });

  it('would be caught with an area that no doorway leads to', () => {
    const rule = 'every area is reached from every other through doorways';
    const apart = { ...far, centre: { ...far.centre, x: -40 } };

    expect(broken(rule, { areas: [near, far, apart] })).toEqual(['area 2']);
  });

  it('would be caught with a spawn, a light or a mark in a doorway', () => {
    const rule = 'nobody starts in a doorway, and no light and no mark stands in one';
    const beside = { x: first.centre.x + 0.7, y: 0, z: first.centre.z };

    expect(broken(rule, { spawns: [{ ...warrior, position: beside }] })).toEqual([
      'spawn 0 in doorway 0',
    ]);
    expect(broken(rule, { lights: [{ ...brazier, position: { ...beside, y: 1 } }] })).toEqual([
      'light 0 in doorway 0',
    ]);
    expect(broken(rule, {}, [beside, { ...beside, x: beside.x + 0.2 }])).toEqual([
      'mark 0 in doorway 0',
    ]);
  });

  it('would be caught with areas and no doorways', () => {
    const rule = 'a room without doorways has no areas';

    expect(broken(rule, { doorways: [] })).toEqual(['2 areas']);
  });

  it('would be caught with a door that no hand gets to from one side', () => {
    const rule = 'every door can be worked from both sides by every body';
    // A slab close before the door, on the side of the Warrior.
    const slab: RoomBox = {
      stone: 'wall',
      centre: { x: 0.8, y: 1.35, z: first.centre.z },
      size: { x: 0.5, y: 3.3, z: 3 },
    };
    const smallest = broken(rule, { boxes: [...room.boxes, slab] });

    expect(smallest?.length).toBeGreaterThan(0);
    expect(smallest?.filter((name) => !name.startsWith('door 0 from +x'))).toEqual([]);
    // One without a door needs no hand.
    expect(broken(rule, { ...doorway({ door: 'none' }), boxes: [...room.boxes, slab] })).toEqual(
      [],
    );
  });
});

/** The heights at which a body can stand in each room, in metres. */
const STOOD: Readonly<Record<string, readonly number[]>> = {
  // Up on a heap of `rubble-a`, which was walked through: one here and two in the catacomb.
  bay: [0, 0.198],
  catacomb: [0, 0.198],
  doors: [0],
  duel: [0],
  fade: [0],
  // The pit of 2 m, the floor, the ledge of 75 cm and the gallery at 3 m, by stairs of 12.5 cm.
  heights: Array.from({ length: 41 }, (_, tread) => -2 + tread * 0.125),
  'light-kinds': [0],
  practice: [0],
  'torch-room': [0],
};

describe('a room of pieces', () => {
  const floor: RoomBox = {
    stone: 'floor',
    centre: { x: 0, y: -0.15, z: 0 },
    size: { x: 20, y: 0.3, z: 20 },
  };
  const built = (...pieces: RoomPiece[]): readonly RoomBox[] =>
    solid({ ...entry(ROOMS, 'torch-room'), boxes: [floor], pieces });
  const standing = (
    piece: string,
    x: number,
    z: number,
    turn: RoomPiece['turn'] = 0,
    y = 0,
  ): RoomPiece => ({ piece, position: { x, y, z }, turn });

  it('has walls that overlap at their module of 2 m, whichever way they are turned', () => {
    for (const turn of [0, 180] as const) {
      expect(loosePairs(built(standing('wall-a', 0, 0), standing('niche', 2, 0, turn)))).toEqual(
        [],
      );
    }
    for (const turn of [90, 270] as const) {
      const boxes = built(standing('wall-a', 0, 0, turn), standing('gate', 0, 2, turn));
      expect(loosePairs(boxes)).toEqual([]);
    }
  });

  it('would be caught with a gap between two of them', () => {
    expect(loosePairs(built(standing('wall-a', 0, 0), standing('wall-b', 2.12, 0)))).toEqual([
      '1 and 2',
    ]);
    expect(
      loosePairs(built(standing('wall-a', 0, 0, 90), standing('wall-b', 0, 2.12, 90))),
    ).toEqual(['1 and 2']);
  });

  it.each(Object.values(PIECES))('can hold $id, which stands in the floor as one', ({ id }) => {
    const [, ...boxes] = built(standing(id, 0, 0));

    expect(floating(boxes, [floor])).toEqual([]);
  });

  it('would be caught holding one that floats', () => {
    const [, ...boxes] = built(standing('gate', 0, 0, 0, 0.1));

    expect(floating(boxes, [floor])).toEqual(boxes);
  });
});

// A door comes and goes, and the boxes of a piece that is placed are solid for ever.
it('no room and no template places a door leaf', () => {
  const { id } = entry(PIECES, 'door-leaf');
  const placed = [
    ...Object.values(ROOMS).flatMap(({ pieces }) => pieces),
    ...Object.values(TEMPLATES).flatMap(({ pieces, sockets }) => [
      ...pieces,
      ...sockets.flatMap(({ plug }) => plug.pieces),
    ]),
  ];

  expect(placed).not.toEqual([]);
  expect(placed.filter(({ piece }) => piece === id)).toEqual([]);
});

it('no camera stands straight above what it follows, for then no way is up the screen', () => {
  for (const { id, eye, still } of Object.values(CAMERAS)) {
    expect(Math.hypot(eye.x, eye.z), id).toBeGreaterThan(0);
    const { eye: from, target } = still;
    expect(Math.hypot(from.x - target.x, from.z - target.z), id).toBeGreaterThan(0);
  }
});

/** The player's spawn and the other one. */
function fighters({ spawns }: Room): [Spawn, Spawn] {
  const player = spawns.find(({ control }) => control === 'player');
  const other = spawns.find(({ control }) => control === 'brain');
  if (!player || !other || spawns.length !== 2) throw new Error('This room is for two fighters');
  return [player, other];
}

/** A point at a share of a spawned character's height. */
function above(spawn: Spawn, height: number): Point {
  return { x: spawn.position.x, y: spawn.position.y + height, z: spawn.position.z };
}

const middle = (spawn: Spawn): Point => above(spawn, bodyOf(spawn).height / 2);

/** The degrees between where a spawn faces and a point, seen from above. */
function angleTo({ position, facing }: Spawn, { x, z }: Point): number {
  const radians = (facing * Math.PI) / 180;
  const dx = x - position.x;
  const dz = z - position.z;
  const cosine = (Math.cos(radians) * dx + Math.sin(radians) * dz) / Math.hypot(dx, dz);
  return (Math.acos(Math.min(1, Math.max(-1, cosine))) * 180) / Math.PI;
}

function distance(a: Spawn, b: Spawn): number {
  return Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
}

/** Where a light is at the start: in the hand of the one who carries it, or at its own place. */
function heldAt({ spawns }: Room, { position, carriedBy }: Room['lights'][number]): Point {
  const carrier = carriedBy === null ? undefined : spawns[carriedBy];
  if (!carrier) return position;
  const { forward, left, height } = entry(CHARACTERS, carrier.character).carry;
  const radians = (carrier.facing * Math.PI) / 180;
  const [ahead, side] = [Math.cos(radians), Math.sin(radians)];
  return {
    x: carrier.position.x + ahead * forward + side * left,
    y: height,
    z: carrier.position.z + side * forward - ahead * left,
  };
}

/** The light level at each point over ten seconds of flicker, for several seeds. */
function levelsOver(room: Room, points: readonly Point[]): number[][] {
  const world: IWorldQuery = new FakeWorld(solid(room));
  const levels: number[][] = points.map(() => []);
  for (const seed of [1, 2, 3, 4, 5]) {
    const sim = createSim({
      seed,
      world,
      lights: room.lights.map((light) => ({
        source: entry(LIGHT_SOURCES, light.source),
        position: heldAt(room, light),
        lit: light.lit,
        towards: light.towards,
      })),
    });
    for (let tick = 0; tick < 600; tick++) {
      for (const [index, point] of points.entries()) {
        levels[index]?.push(lightLevelAt(sim, point, world));
      }
      step(sim);
    }
  }
  return levels;
}

describe.each(Object.values(CHARACTERS))('the character $id', (character) => {
  it('sees at least as far in the light as in the dark, and no less close around it', () => {
    const { lit, dark, around } = character.sight;
    expect(lit).toBeGreaterThanOrEqual(dark);
    expect(dark).toBeGreaterThanOrEqual(around);
  });

  // So a light in its hand is never inside a wall.
  it('carries a light nearer to its middle than the radius of its body', () => {
    const { forward, left } = character.carry;
    expect(Math.hypot(forward, left)).toBeLessThan(character.radius);
  });

  it('has its eyes within its body', () => {
    expect(character.eyeHeight).toBeLessThanOrEqual(character.height);
  });

  it('is invulnerable for no longer than its dodge lasts', () => {
    expect(character.dodge.invulnerable).toBeLessThanOrEqual(character.dodge.duration);
  });

  it('runs faster than it walks, and walks faster than it sneaks', () => {
    const { sneak, walk, run } = character.speed;
    expect(walk).toBeGreaterThan(sneak);
    expect(run).toBeGreaterThan(walk);
  });
});

describe.each(Object.values(CHARACTERS))('what the character $id can do', (character) => {
  const skills = character.skills.map((id) => entry(SKILLS, id));

  it('has a shield for every skill that needs one', () => {
    const needs = skills.filter(({ needsShield }) => needsShield).map(({ id }) => id);

    expect(character.shield ? [] : needs).toEqual([]);
  });

  it('carries arrows exactly when it shoots, and a bandage when it can dress a wound', () => {
    const shoots = skills.some(({ ammunition }) => ammunition !== null);
    const treats = skills.some((skill) => skill.treats);

    expect(character.supplies.arrows > 0).toBe(shoots);
    expect(treats && character.supplies.bandages === 0).toBe(false);
  });
});

it('give a channel to every channelled skill, and to no other', () => {
  for (const { id, timing, channel, active } of Object.values(SKILLS)) {
    expect(channel !== null, id).toBe(timing === 'channelled');
    expect(channel?.every ?? 0, `${id} works while it is active`).toBeLessThanOrEqual(active);
  }
});

it('name a kind of harm exactly where there is damage, and arrows exactly for a line', () => {
  for (const { id, harm, damage, aim, ammunition } of Object.values(SKILLS)) {
    expect(harm === 'none', id).toBe(damage === 0);
    expect(ammunition !== null, id).toBe(aim.kind === 'line');
  }
});

it('light none that cannot be put out', () => {
  for (const { id, putOut, kindle } of Object.values(LIGHT_SOURCES)) {
    expect(kindle !== null && putOut === null, id).toBe(false);
  }
});

/** The level that one light of a room adds at a point, at its brightest, in the given world. */
function addedBy(room: Room, index: number, world: IWorldQuery): (point: Point) => number {
  const light = room.lights[index];
  if (!light) throw new Error('No such light');
  const source = entry(LIGHT_SOURCES, light.source);
  const { brightness, flicker } = source;
  const peak = { ...source, brightness: brightness * (1 + flicker.amount) };
  const steady: LightPlacement = {
    source: { ...peak, flicker: { amount: 0, perSecond: 0 } },
    position: light.position,
    towards: light.towards,
  };
  const sim = createSim({ seed: 1, world, lights: [steady] });
  return (point) => lightLevelAt(sim, point);
}

/** The whole steps of `by` from `from` up to and with `to`. */
function steps(from: number, to: number, by: number): number[] {
  return Array.from(
    { length: Math.floor((to - from) / by + ROUNDING) + 1 },
    (_, i) => from + i * by,
  );
}

/** Points over the floor of a room, at these heights, within `around` of a point seen from above. */
function overTheFloor(
  room: Room,
  { x, z }: Point,
  around: number,
  heights: readonly number[],
): Point[] {
  const floors = solid(room).filter(atNought);
  const by = 0.2;
  return steps(x - around, x + around, by).flatMap((px) =>
    steps(z - around, z + around, by)
      .filter((pz) => floors.some((floor) => distanceTo(floor, { x: px, y: 0, z: pz }) === 0))
      .flatMap((pz) => heights.map((py) => ({ x: px, y: py, z: pz }))),
  );
}

/** The lowest height looked at, in metres: on the floor itself a point would count as inside it. */
const JUST_ABOVE = 0.01;

const within = ({ centre, size }: RoomBox, point: Point): boolean =>
  (['x', 'y', 'z'] as const).every(
    (axis) => Math.abs(point[axis] - centre[axis]) <= size[axis] / 2,
  );

/**
 * The lights without a shadow that a box hides somewhere where they would add 0.03 or more to the
 * light level. The picture cannot shade such a light, so there it would look lit and count as dark
 * (decision 11 of docs/milestones/m2.md).
 */
function shiningThrough(room: Room): string[] {
  const world = new FakeWorld(solid(room));
  const open = new FakeWorld([]);
  const boxes = solid(room);
  return room.lights.flatMap((light, index) => {
    const { castsShadows, reach } = entry(LIGHT_SOURCES, light.source);
    if (castsShadows) return [];
    const unhidden = addedBy(room, index, open);
    const { position } = light;
    const points = overTheFloor(room, position, reach, steps(JUST_ABOVE, position.y + reach, 0.2));
    // Without a place to look at, the test would say nothing.
    if (points.length === 0) throw new Error(`The room ${room.id} has no floor by its light`);
    const found = points.some(
      (point) =>
        unhidden(point) >= 0.03 &&
        !world.lineOfSight(position, point) &&
        !boxes.some((box) => within(box, point)),
    );
    return found ? [`light ${String(index)}, a ${light.source}`] : [];
  });
}

describe('a light without a shadow', () => {
  it.each(Object.values(ROOMS))('shines through no box in $id', (room) => {
    expect(shiningThrough(room)).toEqual([]);
  });

  it('would be caught shining through a wall', () => {
    const room = entry(ROOMS, 'light-kinds');
    const fungus = room.lights.find(({ source }) => source === 'fungus');
    if (!fungus) throw new Error('The room has no fungus');
    const { x, z } = fungus.position;
    const wall = {
      stone: 'wall' as const,
      centre: { x: x + 0.5, y: 0.5, z },
      size: { x: 0.2, y: 1.2, z: 2 },
    };

    expect(shiningThrough({ ...room, boxes: [...room.boxes, wall], lights: [fungus] })).toEqual([
      'light 0, a fungus',
    ]);
  });

  it('would be caught shining through a slab that hides only the floor behind it', () => {
    const room = entry(ROOMS, 'light-kinds');
    const fungus = room.lights.find(({ source }) => source === 'fungus');
    if (!fungus) throw new Error('The room has no fungus');
    const { x, z } = fungus.position;
    const low = { ...fungus, position: { x, y: 0.3, z } };
    const slab = {
      stone: 'wall' as const,
      centre: { x: x + 0.5, y: 0.09, z },
      size: { x: 0.2, y: 0.18, z: 4 },
    };
    const floor = {
      stone: 'floor' as const,
      centre: { x, y: -0.15, z },
      size: { x: 8, y: 0.3, z: 8 },
    };

    expect(shiningThrough({ ...room, boxes: [floor], lights: [low] })).toEqual([]);
    expect(shiningThrough({ ...room, boxes: [floor, slab], lights: [low] })).toEqual([
      'light 0, a fungus',
    ]);
  });
});

describe('the room of the light kinds', () => {
  const room = entry(ROOMS, 'light-kinds');

  it('has one light of each kind of light source', () => {
    expect(room.lights.map(({ source }) => source).sort()).toEqual(
      Object.keys(LIGHT_SOURCES).sort(),
    );
  });

  it('gives each a bay of its own: no point of the floor is reached by two', () => {
    const world = new FakeWorld(solid(room));
    const lights = room.lights.map((_, index) => addedBy(room, index, world));
    const floor = overTheFloor(room, { x: 0, y: 0, z: 0 }, 8, [0]);
    const reached = floor.map((point) => lights.filter((added) => added(point) > 0).length);

    expect(Math.max(...reached)).toBe(1);
    for (const [index, added] of lights.entries()) {
      expect(
        floor.some((point) => added(point) > 0.1),
        room.lights[index]?.source,
      ).toBe(true);
    }
  });
});

describe('the duel room', () => {
  const room = entry(ROOMS, 'duel');
  const [warrior, goblin] = fighters(room);

  it('starts the Warrior in the dark and the goblin in the light', () => {
    const [atWarrior = [], atGoblin = []] = levelsOver(room, [middle(warrior), middle(goblin)]);

    expect(Math.max(...atWarrior)).toBeLessThan(0.05);
    expect(Math.min(...atGoblin)).toBeGreaterThan(0.6);
  });

  it('starts them 11 to 13 m apart', () => {
    expect(distance(warrior, goblin)).toBeGreaterThanOrEqual(11);
    expect(distance(warrior, goblin)).toBeLessThanOrEqual(13);
  });

  it('starts the Warrior outside the sight cone of the goblin', () => {
    const { sight } = entry(CHARACTERS, goblin.character);

    expect(angleTo(goblin, warrior.position)).toBeGreaterThan(sight.cone / 2);
  });

  it('puts a pillar between them', () => {
    const eyes = above(goblin, entry(CHARACTERS, goblin.character).eyeHeight);

    expect(new FakeWorld(solid(room)).lineOfSight(eyes, middle(warrior))).toBe(false);
  });

  it('turns the goblin to a torch and the Warrior to −x', () => {
    expect(Math.min(...room.lights.map(({ position }) => angleTo(goblin, position)))).toBeLessThan(
      1,
    );
    expect(warrior.facing).toBe(180);
  });
});

// docs/milestones/m4-doors.md, slice 15a: what the slices after it build on.
describe('the room of the doors', () => {
  const room = entry(ROOMS, 'doors');
  const [warrior, goblin] = fighters(room);
  const eyes = (spawn: Spawn): Point => above(spawn, entry(CHARACTERS, spawn.character).eyeHeight);
  /** The world of the room with the boxes of these doorways in it. */
  const filled = (...places: number[]): IWorldQuery =>
    new FakeWorld([
      ...solid(room),
      ...room.doorways.flatMap(({ centre, size }, i) =>
        places.includes(i) ? [{ stone: 'none' as const, centre, size }] : [],
      ),
    ]);

  it('lets the two see each other through doorway 0 and by no other way', () => {
    expect(filled().lineOfSight(eyes(goblin), middle(warrior))).toBe(true);
    expect(filled(1).lineOfSight(eyes(goblin), middle(warrior))).toBe(true);
    expect(filled(0).lineOfSight(eyes(goblin), middle(warrior))).toBe(false);
  });

  it.each([0, 1])('lets the widest body through the gap that is left by doorway %i', (shut) => {
    const widest = Object.values(CHARACTERS).reduce((a, b) => (b.radius > a.radius ? b : a));
    const through = walkedFrom(filled(shut), widest, [warrior.position]);

    expect(through.some(({ x }) => x < -1)).toBe(true);
    expect(walkedFrom(filled(0, 1), widest, [warrior.position]).some(({ x }) => x < -1)).toBe(
      false,
    );
  });
});

describe('the practice room', () => {
  const room = entry(ROOMS, 'practice');
  const [warrior, dummy] = fighters(room);

  it('puts the Warrior and the dummy 2 m apart, face to face', () => {
    expect(dummy.personality).toBe('training-dummy');
    expect(distance(warrior, dummy)).toBe(2);
    expect(angleTo(warrior, dummy.position)).toBeLessThan(1);
    expect(angleTo(dummy, warrior.position)).toBeLessThan(1);
  });

  it('is lit where they stand', () => {
    for (const levels of levelsOver(room, [middle(warrior), middle(dummy)])) {
      expect(Math.min(...levels)).toBeGreaterThan(0.4);
    }
  });
});

describe('the catacomb', () => {
  const room = entry(ROOMS, 'catacomb');
  const [warrior, goblin] = fighters(room);
  const world = new FakeWorld(solid(room));
  const shadowed = room.lights.filter(({ source }) => entry(LIGHT_SOURCES, source).castsShadows);

  /** The highest thing straight under a point, from the floor up. */
  const under = ({ x, z }: Point): number =>
    Math.max(
      0,
      ...solid(room).flatMap((box) => (distanceTo(box, { x, y: 0, z }) > 0 ? [] : top(box))),
    );

  it('has lights of all six kinds', () => {
    expect(new Set(room.lights.map(({ source }) => source))).toEqual(
      new Set(Object.keys(LIGHT_SOURCES)),
    );
  });

  // The picture draws the shadows of 8 lights at once (decision 22 of docs/milestones/m2.md).
  it('has 8 lit lights that cast shadows, and 2 more that could be lit', () => {
    expect(shadowed.filter(({ lit }) => lit)).toHaveLength(8);
    expect(shadowed).toHaveLength(10);
  });

  it('gives the Warrior a torch in his hand', () => {
    const carried = room.lights.filter(({ carriedBy }) => carriedBy !== null);

    expect(carried).toMatchObject([
      { source: 'torch', lit: true, mount: 'hand', carriedBy: room.spawns.indexOf(warrior) },
    ]);
  });

  it('starts the Warrior and the goblin in the light', () => {
    for (const levels of levelsOver(room, [middle(warrior), middle(goblin)])) {
      expect(Math.min(...levels)).toBeGreaterThan(0.6);
    }
  });

  // The one furthest from every fire that burns.
  it('is dark in its darkest corner, however the lights flicker', () => {
    const [levels = []] = levelsOver(room, [{ x: -9.3, y: JUST_ABOVE, z: 6.3 }]);

    expect(Math.max(...levels)).toBeLessThan(0.02);
  });

  it('is lit by each shaft where it falls', () => {
    const shafts = room.lights.flatMap(({ source, towards }, index) =>
      source === 'shaft' && towards ? [{ index, towards }] : [],
    );
    expect(shafts).toHaveLength(2);
    for (const { index, towards } of shafts) {
      const spot = { ...towards, y: under(towards) + JUST_ABOVE };
      expect(addedBy(room, index, world)(spot), String(index)).toBeGreaterThan(0.4);
    }
  });

  it('is nowhere lit by fungus alone to more than 0.3', () => {
    const fungi = room.lights.flatMap(({ source }, index) => (source === 'fungus' ? [index] : []));
    const added = fungi.map((index) => addedBy(room, index, world));
    const near = fungi.flatMap((index) => {
      const { position } = room.lights[index] ?? { position: { x: 0, y: 0, z: 0 } };
      // All that one of them reaches, on the floor and at the height of its light.
      return overTheFloor(room, position, 2.5, [JUST_ABOVE, position.y]);
    });
    const levels = near.map((point) => added.reduce((sum, level) => sum + level(point), 0));

    expect(fungi).toHaveLength(7);
    expect(Math.max(...levels)).toBeLessThan(0.3);
  });

  it('starts them 13 to 15 m apart, with the Warrior outside the sight cone of the goblin', () => {
    const { sight } = entry(CHARACTERS, goblin.character);

    expect(distance(warrior, goblin)).toBeGreaterThanOrEqual(13);
    expect(distance(warrior, goblin)).toBeLessThanOrEqual(15);
    expect(angleTo(goblin, warrior.position)).toBeGreaterThan(sight.cone / 2);
  });

  it('turns the goblin to a torch that burns', () => {
    const torches = room.lights.filter(({ source, lit }) => source === 'torch' && lit);

    expect(Math.min(...torches.map(({ position }) => angleTo(goblin, position)))).toBeLessThan(2);
  });

  it.each([warrior, goblin])(
    'lets the $character walk to every open place, and to none outside',
    (spawn) => {
      const { radius, height } = entry(CHARACTERS, spawn.character);
      const places = walkedFrom(world, { radius, height }, [spawn.position]);
      // Seen from above: on a heap of rubble or on the floor.
      const walked = new Set(
        places.map(({ x, z }) => [Math.round(x * 10), Math.round(z * 10)].join()),
      );
      const swept = { radius: radius + CLEARANCE, height };
      const hit = { fraction: 0, normalX: 0, normalZ: 0 };
      const shut: string[] = [];
      for (let i = -99; i <= 99; i += 1) {
        for (let j = -69; j <= 69; j += 1) {
          // Open to one who comes along the floor.
          const at = { x: i / 10, y: 0, z: j / 10 };
          if (world.sweep(swept, at, at, hit) || walked.has([i, j].join())) continue;
          shut.push([i, j].join());
        }
      }
      const outside = places.filter(({ x, z }) => Math.abs(x) > 10 || Math.abs(z) > 7);

      expect(shut).toEqual([]);
      expect(outside).toEqual([]);
      expect(walked.size).toBeGreaterThan(15_000);
    },
  );
});
