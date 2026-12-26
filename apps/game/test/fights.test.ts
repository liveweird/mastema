// The fights of content/fights: who stands where, and which of them the measure fights.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Fight } from '@mastema/contracts';
import { createPaths, type Point, secondsToTicks, type Waypoint } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import {
  CHARACTERS,
  entry,
  FIGHTS,
  LIGHT_SOURCES,
  PERSONALITIES,
  PIECES,
  ROOMS,
} from '../src/content';
import { createFight, roomOf } from '../src/duel';
import { boxesOf } from '../src/world/pieces';
import {
  KINDS,
  ONE_GOBLIN,
  ORC_BRUTE,
  ORC_WARRIOR,
  THREE_GOBLINS,
  TWO_GOBLINS,
} from './difficulty/kinds';

/** Nearer than this, the middles of two who start a fight may not be, in metres. */
const APART = 1;

/** The pairs of spawns that start too near each other. */
function crowded({ spawns }: Fight): string[] {
  return spawns.flatMap(({ position }, i) =>
    spawns.slice(i + 1).flatMap((other, j) => {
      const x = other.position.x - position.x;
      const z = other.position.z - position.z;
      return Math.sqrt(x * x + z * z) < APART ? [`${String(i)} and ${String(i + 1 + j)}`] : [];
    }),
  );
}

/** The fires of a fight that burn from the start. */
const firesOf = (fight: Fight) =>
  roomOf(fight).lights.flatMap(({ source, position: { x, y, z }, lit }) => {
    const { burns } = entry(LIGHT_SOURCES, source);
    return burns && lit ? [{ x, y, z, radius: burns.radius }] : [];
  });

/** The spawns that reach into a fire. */
function scorched(fight: Fight): number[] {
  return fight.spawns.flatMap(({ character, position }, index) => {
    const { radius } = entry(CHARACTERS, character);
    const burns = firesOf(fight).some(({ x, z, radius: fire }) => {
      const far = Math.sqrt((position.x - x) ** 2 + (position.z - z) ** 2);
      return far <= fire + radius;
    });
    return burns ? [index] : [];
  });
}

/** Whether a way of the path grid leads a body of this spawn to the player's place. */
function walksToPlayer(fight: Fight, spawn: Fight['spawns'][number]): boolean {
  const boxes = boxesOf(roomOf(fight), PIECES);
  const { radius, height } = entry(CHARACTERS, spawn.character);
  const paths = createPaths(new FakeWorld(boxes), boxes, [{ radius, height }], firesOf(fight));
  const to = fight.spawns[0]?.position ?? spawn.position;
  let from: Point = spawn.position;
  // A way that is cut short goes on from its last waypoint.
  for (let asked = 0; asked < 4; asked += 1) {
    const way: Waypoint[] = [];
    const count = paths.route(radius, from, to, way);
    const last = way[count - 1];
    if (!last) return false;
    if (last.x === to.x && last.z === to.z) return true;
    from = { x: last.x, y: 0, z: last.z };
  }
  return false;
}

/** Builds the fight, which throws when a body would start in a box. */
function start(fight: Fight): void {
  const room = roomOf(fight);
  createFight(room, 1, new FakeWorld(boxesOf(room, PIECES)));
}

it('has fights', () => {
  expect(Object.keys(FIGHTS).sort()).toEqual([
    'ambush',
    'doors',
    'lair',
    'line-up',
    'orc-brute',
    'orc-warrior',
    'skirmisher-and-archer',
    'three-skirmishers',
    'two-skirmishers',
    'two-skirmishers-and-archer',
    'warband',
  ]);
});

describe.each(Object.values(FIGHTS))('the fight $id', (fight) => {
  const { spawns } = fight;
  const room = entry(ROOMS, fight.room);

  it('names a room, characters and personalities that content has', () => {
    expect(Object.keys(ROOMS)).toContain(fight.room);
    for (const { character, personality } of spawns) {
      expect(Object.keys(CHARACTERS)).toContain(character);
      expect(Object.keys(PERSONALITIES)).toContain(personality);
    }
  });

  it("lists the player first, with the bot's personality, and no other player", () => {
    expect(spawns[0]).toMatchObject({ control: 'player', personality: 'average-player' });
    expect(spawns.slice(1).map(({ control }) => control)).not.toContain('player');
  });

  it('lets nobody start in a box, off the floor or within 1 m of another', () => {
    expect(() => {
      start(fight);
    }).not.toThrow();
    expect(spawns.map(({ position }) => position.y)).toEqual(spawns.map(() => 0));
    expect(crowded(fight)).toEqual([]);
  });

  it('lets nobody start in a fire, and everyone walk to the player', () => {
    expect(scorched(fight)).toEqual([]);
    expect(spawns.filter((spawn) => !walksToPlayer(fight, spawn))).toEqual([]);
  });

  it('keeps the boxes, the pieces and the lights of its room, with its own spawns', () => {
    expect(roomOf(fight)).toEqual({ ...room, spawns });
    expect(roomOf(fight).boxes).toBe(room.boxes);
    expect(roomOf(fight).lights).toBe(room.lights);
  });

  // A light names its carrier by its place among the spawns.
  it('puts each light that is carried into the hand of the same character', () => {
    for (const { carriedBy } of room.lights) {
      if (carriedBy === null) continue;
      expect(spawns[carriedBy]?.character).toBe(room.spawns[carriedBy]?.character);
    }
  });
});

// The fight for the torch: the Warrior has his, against goblins of whom one shoots.
it('puts the Warrior into the catacomb with his torch, against two skirmishers and an archer', () => {
  const room = roomOf(entry(FIGHTS, 'ambush'));

  expect(room.id).toBe('catacomb');
  expect(room.spawns.map(({ character }) => character)).toEqual([
    'warrior',
    'goblin-skirmisher',
    'goblin-skirmisher',
    'goblin-archer',
  ]);
  expect(room.lights.filter(({ carriedBy }) => carriedBy === 0)).toHaveLength(1);
});

describe('a fight that is wrong', () => {
  const two = entry(FIGHTS, 'two-skirmishers');
  const moved = (x: number, z: number): Fight => ({
    ...two,
    spawns: two.spawns.map((spawn, id) =>
      id === 2 ? { ...spawn, position: { x, y: 0, z } } : spawn,
    ),
  });

  it('would be caught with two who start too near', () => {
    const [, first] = two.spawns;
    if (!first) throw new Error('There is no goblin');

    expect(crowded(moved(first.position.x + 0.8, first.position.z))).toEqual(['1 and 2']);
  });

  it('would be caught with one who starts in a pillar', () => {
    expect(() => {
      start(moved(-2, 3));
    }).toThrow('has no room to start');
  });

  it('would be caught with one who starts in the pyre, or walled in', () => {
    const lair = entry(FIGHTS, 'lair');
    const [player, brute] = lair.spawns;
    const pyre = roomOf(lair).lights.find(({ source }) => source === 'pyre');
    if (!player || !brute || !pyre) throw new Error('The lair has a player, a brute and a pyre');
    const at = (x: number, z: number) => ({ ...brute, position: { x, y: 0, z } });
    const inFire = at(pyre.position.x, pyre.position.z + 1);

    expect(scorched({ ...lair, spawns: [player, inFire] })).toEqual([1]);
    // Behind the walls of the room.
    expect(walksToPlayer(lair, at(-40, 0))).toBe(false);
  });
});

it.each([
  ['warband', ['warrior', 'orc-warrior', 'goblin-skirmisher', 'goblin-archer']],
  ['lair', ['warrior', 'orc-brute', 'goblin-skirmisher', 'goblin-skirmisher']],
])('has %s in the catacomb, for the hand and the eye', (id, who) => {
  const fight = entry(FIGHTS, id);

  expect(fight.room).toBe('catacomb');
  expect(fight.spawns.map(({ character }) => character)).toEqual(who);
  // The player's torch is that of the room.
  expect(roomOf(fight).lights.some(({ carriedBy }) => carriedBy === 0)).toBe(true);
  expect(KINDS.flatMap(({ parts }) => parts).map(({ room }) => room.spawns)).not.toContainEqual(
    fight.spawns,
  );
});

describe('the table of the measure', () => {
  const reports = resolve(import.meta.dirname, 'difficulty');
  const { scripts } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
  ) as { scripts: Record<string, string> };

  it('holds every kind to the band that the user gave it', () => {
    expect(KINDS.map(({ name, band, gated }) => [name, band.from, band.to, gated])).toEqual([
      ['one-goblin', 80, 90, true],
      ['two-goblins', 40, 50, true],
      ['three-goblins', 5, 15, true],
      ['orc-warrior', 55, 65, true],
      ['orc-brute', 55, 65, true],
    ]);
  });

  it('fights the duel as the room has it, 2,000 times and for 90 s', () => {
    expect(ONE_GOBLIN.parts).toEqual([
      { room: entry(ROOMS, 'duel'), timeOut: secondsToTicks(90), seeds: { from: 1, to: 2000 } },
    ]);
  });

  it.each([
    [TWO_GOBLINS, ['two-skirmishers', 'skirmisher-and-archer'], 3],
    [THREE_GOBLINS, ['three-skirmishers', 'two-skirmishers-and-archer'], 4],
  ])('fights $name in two halves of 1,000, as long as the fight says', (kind, ids, fighters) => {
    const halves = ids.map((id) => {
      const fight = entry(FIGHTS, id);
      expect(fight.room).toBe('duel');
      expect(fight.spawns).toHaveLength(fighters);
      return { room: roomOf(fight), timeOut: secondsToTicks(fight.timeOut) };
    });

    expect(kind.parts).toEqual([
      { ...halves[0], seeds: { from: 1, to: 1000 } },
      { ...halves[1], seeds: { from: 1001, to: 2000 } },
    ]);
  });

  it.each([
    [ORC_WARRIOR, 'orc-warrior'],
    [ORC_BRUTE, 'orc-brute'],
  ])('fights $name alone in the duel room, 2,000 times and for 90 s', (kind, id) => {
    const fight = entry(FIGHTS, id);

    expect(fight.room).toBe('duel');
    expect(fight.spawns).toHaveLength(2);
    expect(kind.parts).toEqual([
      { room: roomOf(fight), timeOut: secondsToTicks(90), seeds: { from: 1, to: 2000 } },
    ]);
    expect(kind.band).toEqual({ from: 55, to: 65 });
  });

  it.each(KINDS)('has a file that `make difficulty` runs for $name', ({ name }) => {
    expect(existsSync(resolve(reports, `${name}.measure.ts`))).toBe(true);
    expect(scripts['difficulty']?.split(' ')).toContain(`${name}.measure`);
  });
});
