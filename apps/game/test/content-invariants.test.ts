// What must hold in content/, beyond what its schemas can say.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import {
  createSim,
  type IWorldQuery,
  type LightPlacement,
  lightLevelAt,
  type Point,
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
} from '../src/content';
import { boxesOf } from '../src/world/pieces';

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

/** Every solid box of a room, those of its pieces too. */
const solid = (room: Room): readonly RoomBox[] => boxesOf(room, PIECES);

/** How deep two boxes reach into each other: 0 where they touch, less where they are apart. */
function depth(a: RoomBox, b: RoomBox): number {
  return Math.min(
    ...(['x', 'y', 'z'] as const).map(
      (axis) => (a.size[axis] + b.size[axis]) / 2 - Math.abs(a.centre[axis] - b.centre[axis]),
    ),
  );
}

/** How far a point on the floor is from the outline of a box seen from above; 0 inside it. */
function distanceTo({ centre, size }: RoomBox, { x, z }: Point): number {
  const dx = Math.max(0, Math.abs(x - centre.x) - size.x / 2);
  const dz = Math.max(0, Math.abs(z - centre.z) - size.z / 2);
  return Math.sqrt(dx * dx + dz * dz);
}

const top = ({ centre, size }: RoomBox): number => centre.y + size.y / 2;
const bottom = ({ centre, size }: RoomBox): number => centre.y - size.y / 2;

/** A rounding error in the content's decimals is not a gap. */
const ROUNDING = 1e-9;

/**
 * Whether a box is a floor: its top is at height 0. How it is drawn does not say so, for under
 * slabs of stone the floor itself is not drawn.
 */
const isFloor = (box: RoomBox): boolean => Math.abs(top(box)) < ROUNDING;

/** The boxes that do meet, deep enough that nothing slips along the plane between them. */
const joined = (a: RoomBox, b: RoomBox): boolean => depth(a, b) >= 0.05 - ROUNDING;

/** The pairs that meet by less than 5 cm or stand less than 5 cm apart, by their places. */
function loosePairs(boxes: readonly RoomBox[]): string[] {
  return boxes.flatMap((a, i) =>
    boxes.slice(i + 1).flatMap((b, j) => {
      const clear = depth(a, b) <= -0.05 + ROUNDING;
      return clear || joined(a, b) ? [] : [`${String(i)} and ${String(i + j + 1)}`];
    }),
  );
}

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

describe.each(Object.values(ROOMS))('the room $id', (room: Room) => {
  const { spawns } = room;
  const boxes = solid(room);
  const floors = boxes.filter(isFloor);

  // In between, sight would slip along the plane two boxes share.
  it('has boxes that overlap by 5 cm or more where they meet, and stand clear otherwise', () => {
    expect(loosePairs(boxes)).toEqual([]);
  });

  it('has no box of its own that floats: each reaches into the floor', () => {
    const own = room.boxes.filter((box) => !isFloor(box));

    expect(own.filter((box) => !floors.some((floor) => joined(box, floor)))).toEqual([]);
  });

  it('has no piece that floats: its boxes hold together and reach into the floor', () => {
    for (const piece of room.pieces) {
      expect(floating(solid({ ...room, boxes: [], pieces: [piece] }), floors), piece.piece).toEqual(
        [],
      );
    }
  });

  it('puts every spawn on the floor', () => {
    for (const spawn of spawns) {
      const { position } = spawn;
      expect(position.y, spawn.character).toBe(0);
      expect(
        floors.some((floor) => distanceTo(floor, position) === 0),
        spawn.character,
      ).toBe(true);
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
});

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
  const floors = solid(room).filter(isFloor);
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

  /** Every place of a grid of 10 cm that a body can walk to from its spawn. */
  function walkedBy({ character, position }: Spawn): Set<string> {
    const { radius, height } = entry(CHARACTERS, character);
    const hit = { fraction: 0, normalX: 0, normalZ: 0 };
    const at = (i: number, j: number): Point => ({ x: i / 10, y: 0, z: j / 10 });
    const start: [number, number] = [Math.round(position.x * 10), Math.round(position.z * 10)];
    const found = new Set([start.join()]);
    const open = [start];
    for (let next = open.pop(); next; next = open.pop()) {
      const [i, j] = next;
      for (const [k, l] of [
        [i + 1, j],
        [i - 1, j],
        [i, j + 1],
        [i, j - 1],
      ] as const) {
        if (found.has([k, l].join()) || Math.abs(k) > 150 || Math.abs(l) > 120) continue;
        if (world.sweep({ radius, height }, at(i, j), at(k, l), hit)) continue;
        found.add([k, l].join());
        open.push([k, l]);
      }
    }
    return found;
  }

  it.each([warrior, goblin])(
    'lets the $character walk to every open place, and to none outside',
    (spawn) => {
      const { radius, height } = entry(CHARACTERS, spawn.character);
      const walked = walkedBy(spawn);
      const hit = { fraction: 0, normalX: 0, normalZ: 0 };
      const shut: string[] = [];
      for (let i = -99; i <= 99; i += 1) {
        for (let j = -69; j <= 69; j += 1) {
          const at = { x: i / 10, y: 0, z: j / 10 };
          if (world.sweep({ radius, height }, at, at, hit) || walked.has([i, j].join())) continue;
          shut.push([i, j].join());
        }
      }
      const outside = [...walked].filter((place) => {
        const [i = NaN, j = NaN] = place.split(',').map(Number);
        return Math.abs(i) > 100 || Math.abs(j) > 70;
      });

      expect(shut).toEqual([]);
      expect(outside).toEqual([]);
      expect(walked.size).toBeGreaterThan(15_000);
    },
  );
});
