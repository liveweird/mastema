import { describe, expect, it } from 'vitest';

import type { FightRecord } from './difficulty/batch';
import { chosenOf } from './difficulty/chosen';

/** A fight of so many ticks in which one fighter did some of three things, or was struck behind. */
const fight = (
  seed: number,
  ticks: number,
  winner: 'adventurers' | 'greenskins',
  { block = 0, parry = 0, cleave = 0, befell = 0 },
): FightRecord => ({
  seed,
  winner,
  ticks,
  timedOut: false,
  metAt: 0,
  deeds: [
    {
      character: 'warrior',
      verbs: { block, parry, dodge: 1, feint: 1 },
      skills: { cleave: { uses: cleave, hits: 0, damage: 0 } },
      healthLeft: 0,
      shots: {},
      quivers: {},
      ambushes: 0,
      lastHarm: null,
      took: 0,
      fled: 0,
      landed: 0,
      opened: 0,
      moments: { guardBroken: befell, hitFromBehind: befell, searched: befell },
    },
  ],
});

const seedsOf = (records: readonly FightRecord[]) => chosenOf(records).map(({ seed }) => seed);

describe('the fights that are kept', () => {
  it('are the shortest that together show everything, with a win for each side', () => {
    expect(
      seedsOf([
        fight(1, 900, 'adventurers', { block: 1, parry: 1, cleave: 1, befell: 1 }),
        fight(2, 500, 'greenskins', { block: 1 }),
        fight(3, 300, 'greenskins', { cleave: 1, befell: 1 }),
        fight(4, 310, 'adventurers', { block: 2, parry: 1 }),
        fight(5, 200, 'adventurers', { block: 2 }),
      ]),
    ).toEqual([3, 4]);
  });

  it('are three at most, and it says what no fight shows', () => {
    expect(() =>
      chosenOf([
        fight(1, 900, 'adventurers', { block: 1, cleave: 1, befell: 1 }),
        fight(2, 500, 'greenskins', { block: 1 }),
      ]),
    ).toThrow('none shows warrior: parry');
    expect(() =>
      chosenOf([
        fight(1, 1, 'adventurers', { block: 1 }),
        fight(2, 1, 'greenskins', { parry: 1 }),
        fight(3, 1, 'greenskins', { cleave: 1 }),
        fight(4, 1, 'greenskins', { befell: 1 }),
      ]),
    ).toThrow(/^No 3 of 4 fights show everything$/);
  });
});
