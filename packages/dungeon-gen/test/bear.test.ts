// Who of those in a dungeon begins with a lit torch in his hand (step 11 of docs/milestones/m8.md),
// with templates and groups of the tests' own. The same over the real content is in
// tests/dungeons.test.ts.
import type { DungeonKind, RoomLight } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Dungeon, generate, torchInHand } from '../src';
import { detailed, FILLED, TEMPLATES } from './fixtures';

/** `first` stands only in the first hall, `third` in every hall from the third, `side-one` aside. */
const NAMED = ['first', 'third', 'side-one'];

const kindOf = (least: number, most = least, characters = NAMED): DungeonKind => ({
  ...FILLED,
  bearers: { characters, count: { least, most } },
});

const SEEDS = Array.from({ length: 150 }, (_, seed) => seed);
const rich = TEMPLATES.map(detailed);
const made = (kind: DungeonKind): Dungeon[] => SEEDS.map((seed) => generate(seed, kind, rich));
const NOBODY = made(kindOf(0));
const ONE_OR_TWO = made(kindOf(1, 2));

const torchesOf = ({ room }: Dungeon): RoomLight[] =>
  room.lights.filter(({ carriedBy }) => carriedBy !== null);
const bearersOf = (dungeon: Dungeon): number[] =>
  torchesOf(dungeon).map(({ carriedBy }) => carriedBy ?? -1);

/** The places in the spawns of those in the first hall: of the first main room but the exit's. */
function firstHall({ plan }: Dungeon): readonly number[] {
  const first = plan.templates.findIndex(
    ({ part }, placed) => part === 'main' && placed !== plan.beforeExit,
  );
  return plan.fights.find(({ placed }) => placed === first)?.spawns ?? [];
}

/** Who may bear one in a dungeon, by their places in the spawns. */
const mayBear = (dungeon: Dungeon): number[] =>
  dungeon.room.spawns.flatMap(({ character }, at) =>
    NAMED.includes(character) && !firstHall(dungeon).includes(at) ? [at] : [],
  );

describe('a torch in the hand of a spawn', () => {
  it('is lit, 1.5 m over his feet, and carried by him', () => {
    expect(torchInHand({ x: 2, y: 3, z: 4 }, 5)).toEqual({
      source: 'torch',
      position: { x: 2, y: 4.5, z: 4 },
      lit: true,
      mount: 'hand',
      towards: null,
      carriedBy: 5,
    });
  });
});

describe('who bears a torch in a dungeon', () => {
  it('is nobody where the kind names no character, or so many are none', () => {
    expect(NOBODY.flatMap(bearersOf)).toEqual([]);
    expect(made(kindOf(1, 2, [])).flatMap(bearersOf)).toEqual([]);
  });

  it('is so many as are drawn, and all who may where there are fewer', () => {
    const counts = ONE_OR_TWO.map((dungeon) => {
      expect(bearersOf(dungeon).length).toBeLessThanOrEqual(2);
      expect(bearersOf(dungeon).length).toBeGreaterThanOrEqual(
        Math.min(1, mayBear(dungeon).length),
      );
      return bearersOf(dungeon).length;
    });
    expect(new Set(counts)).toContain(1);
    expect(new Set(counts)).toContain(2);
    for (const dungeon of made(kindOf(32))) expect(bearersOf(dungeon)).toEqual(mayBear(dungeon));
  });

  it('is one of the characters named, never one of the first hall, each once and in order', () => {
    for (const dungeon of ONE_OR_TWO) {
      const held = bearersOf(dungeon);
      expect(mayBear(dungeon)).toEqual(expect.arrayContaining(held));
      expect([...new Set(held)].sort((a, b) => a - b)).toEqual(held);
    }
    // Some of them stand in a hall, and some in a side room.
    const parts = new Set(
      ONE_OR_TWO.flatMap((dungeon) =>
        bearersOf(dungeon).map(
          (at) =>
            dungeon.plan.templates[
              dungeon.plan.fights.find(({ spawns }) => spawns.includes(at))?.placed ?? -1
            ]?.part,
        ),
      ),
    );
    expect([...parts].sort()).toEqual(['main', 'side']);
  });

  it('is none of the first hall in the row of the fallback either', () => {
    const row = generate(1, { ...kindOf(32), attempts: 1, stairs: { least: 32, most: 32 } }, rich);

    expect(row.plan.fallback).toBe(true);
    expect(bearersOf(row).length).toBeGreaterThan(0);
    expect(bearersOf(row)).toEqual(mayBear(row));
  });

  it('holds it at his stand, after all other lights of the room, and moves nothing else', () => {
    for (const [seed, dungeon] of ONE_OR_TWO.entries()) {
      const torches = bearersOf(dungeon).map((at) =>
        torchInHand(dungeon.room.spawns[at]?.position ?? expect.fail(), at),
      );
      const bare = NOBODY[seed] ?? expect.fail();

      expect(dungeon.room.lights).toEqual([...bare.room.lights, ...torches]);
      expect({ ...dungeon.room, lights: bare.room.lights }).toEqual(bare.room);
      expect(dungeon.plan).toEqual(bare.plan);
    }
  });

  it('is the same for the same seed, and another for another', () => {
    const again = made(kindOf(1, 2));

    expect(again.map(bearersOf)).toEqual(ONE_OR_TWO.map(bearersOf));
    // Of those who may, every place comes to bear in some dungeon.
    const chosen = new Set(ONE_OR_TWO.flatMap(bearersOf));
    const all = new Set(ONE_OR_TWO.flatMap(mayBear));
    expect(chosen).toEqual(all);
  });
});
