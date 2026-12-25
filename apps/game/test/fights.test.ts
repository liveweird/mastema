// The fights of content/fights: who stands where, and which of them the measure fights.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Fight } from '@mastema/contracts';
import { secondsToTicks } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { CHARACTERS, entry, FIGHTS, PERSONALITIES, PIECES, ROOMS } from '../src/content';
import { createFight, roomOf } from '../src/duel';
import { boxesOf } from '../src/world/pieces';
import { runBatch, withBot } from './difficulty/batch';
import { KINDS, ONE_GOBLIN, THREE_GOBLINS, TWO_GOBLINS } from './difficulty/kinds';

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

/** Builds the fight, which throws when a body would start in a box. */
function start(fight: Fight): void {
  const room = roomOf(fight);
  createFight(room, 1, new FakeWorld(boxesOf(room, PIECES)));
}

it('has fights', () => {
  expect(Object.keys(FIGHTS).sort()).toEqual([
    'ambush',
    'line-up',
    'orc-brute',
    'orc-warrior',
    'skirmisher-and-archer',
    'three-skirmishers',
    'two-skirmishers',
    'two-skirmishers-and-archer',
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
});

// Their own rules are not written yet. Until then an orc fights as anyone does.
describe.each(['orc-warrior', 'orc-brute'])('the fight %s, by the rules of today', (id) => {
  const fight = entry(FIGHTS, id);

  it('is fought to its end, the orc striking and never roaring', async () => {
    const timeOut = secondsToTicks(fight.timeOut);

    const records = await runBatch(withBot(roomOf(fight)), { from: 1, to: 10 }, { timeOut });

    expect(records.filter(({ timedOut }) => timedOut)).toEqual([]);
    const skills = records.flatMap(({ deeds }) => Object.entries(deeds[1]?.skills ?? {}));
    expect(skills.reduce((sum, [, { hits }]) => sum + hits, 0)).toBeGreaterThan(0);
    const roars = skills.filter(([skill, { uses }]) => skill === 'orc-roar' && uses > 0);
    expect(roars).toEqual([]);
  });
});

describe('the table of the measure', () => {
  const reports = resolve(import.meta.dirname, 'difficulty');
  const { scripts } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
  ) as { scripts: Record<string, string> };

  it('can fail the run only by the duel', () => {
    expect(KINDS.map(({ name, gated }) => [name, gated])).toEqual([
      ['one-goblin', true],
      ['two-goblins', false],
      ['three-goblins', false],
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

  it.each(KINDS)('has a file that `make difficulty` runs for $name', ({ name }) => {
    expect(existsSync(resolve(reports, `${name}.measure.ts`))).toBe(true);
    expect(scripts['difficulty']?.split(' ')).toContain(`${name}.measure`);
  });
});
