// What must hold in content/, beyond what its schemas can say.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { createSim, type IWorldQuery, lightLevelAt, type Point, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import type { Room, RoomBox, Spawn } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { CHARACTERS, CONTENT, entry, LIGHT_SOURCES, ROOMS } from '../src/content';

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
  for (const { id, boxes } of Object.values(ROOMS)) expect(boxes, id).not.toEqual([]);
});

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

function bodyOf({ character }: Spawn): { radius: number; height: number } {
  return entry(CHARACTERS, character);
}

describe.each(Object.values(ROOMS))('the room $id', ({ boxes, spawns }: Room) => {
  const floors = boxes.filter(({ stone }) => stone === 'floor');

  // In between, sight would slip along the plane two boxes share.
  it('has boxes that overlap by 5 cm or more where they meet, and stand clear otherwise', () => {
    const depths = boxes.flatMap((a, i) => boxes.slice(i + 1).map((b) => depth(a, b)));

    expect(depths.filter((value) => value > -0.05 + ROUNDING && value < 0.05 - ROUNDING)).toEqual(
      [],
    );
  });

  it('has no box that floats: each reaches into the floor', () => {
    const floating = boxes.filter(
      (box) =>
        box.stone !== 'floor' && !floors.some((floor) => depth(box, floor) >= 0.05 - ROUNDING),
    );

    expect(floating).toEqual([]);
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

/** The light level at each point over ten seconds of flicker, for several seeds. */
function levelsOver(room: Room, points: readonly Point[]): number[][] {
  const world: IWorldQuery = new FakeWorld(room.boxes);
  const levels: number[][] = points.map(() => []);
  for (const seed of [1, 2, 3, 4, 5]) {
    const sim = createSim({
      seed,
      world,
      lights: room.lights.map(({ source, position, lit }) => ({
        source: entry(LIGHT_SOURCES, source),
        position,
        lit,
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

    expect(new FakeWorld(room.boxes).lineOfSight(eyes, middle(warrior))).toBe(false);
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
