// The harness of the watched run through whole dungeons: who began where, how the fights are told
// apart, and what the runs say in sum. The measure itself is `difficulty/way-out.measure.ts` and
// `difficulty/every-room.measure.ts`.
import { describe, expect, it } from 'vitest';

import { dungeonOf } from '../src/dungeon';
import {
  createFights,
  goWhole,
  type Home,
  homesOf,
  lineOfWhole,
  reportWhole,
  type WholeRun,
} from './difficulty/whole';

/** So many seeds are asked, at most, for a way on which he is hurt twice. */
const MOST_SEEDS = 20;

describe('where each guard began', () => {
  it('numbers the halls from the entrance, and knows a side room', () => {
    const dungeon = dungeonOf(1);

    const homes = homesOf(dungeon);

    // Every one but the player, who is the first of the spawns.
    expect([...homes.keys()].sort((a, b) => a - b)).toEqual(
      dungeon.room.spawns.map((_, id) => id).slice(1),
    );
    const halls = new Set([...homes.values()].flatMap(({ hall }) => hall ?? []));
    expect([...halls].sort()).toEqual(Array.from({ length: halls.size }, (_, i) => i + 1));
    expect([...homes.values()].some(({ hall }) => hall === null)).toBe(true);
  });
});

describe('a way through on a level', () => {
  it('has him drink where the level has him start with potions', async () => {
    // Whether he is hurt twice turns on the dungeon and on every rule of a fight, so it is asked of
    // the first seeds until one is found.
    let [seed, drunk] = [0, 0];
    while (drunk < 2 && seed < MOST_SEEDS) {
      seed += 1;
      const easy = await goWhole(seed, 'way out', 'easy');
      expect(easy.potions?.found, `seed ${String(seed)}`).toBe(0);
      drunk = easy.potions?.drunk ?? 0;
    }

    // Both of those that he started with, for he found none.
    expect(drunk).toBe(2);
    expect((await goWhole(seed, 'way out')).potions).toBeUndefined();
  });
});

describe('the fights of a run', () => {
  const homes = new Map<number, Home>([
    [1, { room: 3, hall: 1 }],
    [2, { room: 5, hall: 2 }],
    [3, { room: 5, hall: 2 }],
    [4, { room: 9, hall: null }],
  ]);
  const count = (ticks: readonly (readonly number[])[]) => {
    const fights = createFights(homes);
    for (const hunters of ticks) fights.tick(hunters);
    return fights.result();
  };
  const quiet = (ticks: number): number[][] => Array.from({ length: ticks }, () => []);

  it('counts the ticks on which somebody hunts him, and the fights that they make', () => {
    const result = count([[1], [1], ...quiet(60), [2, 3], ...quiet(61), [2]]);

    // A lull of a second ends no fight, so the first has two rooms and two halls in it.
    expect(result).toEqual({ fighting: 4, fights: 2, joined: 1, joinedHalls: 1 });
  });

  it('counts a fight that guards of another room join, and of another hall', () => {
    expect(count([[1], [1, 4], [4]])).toMatchObject({ fights: 1, joined: 1, joinedHalls: 0 });
    expect(count([[1], [2], [2, 3]])).toMatchObject({ fights: 1, joined: 1, joinedHalls: 1 });
    expect(count([[2], [3]])).toMatchObject({ joined: 0, joinedHalls: 0 });
  });
});

describe('the runs in sum', () => {
  const run = (given: Partial<WholeRun>): WholeRun => ({
    seed: 0,
    end: 'left',
    ticks: 3600 * 6,
    fighting: 3600 * 3,
    fights: 4,
    joined: 1,
    joinedHalls: 0,
    guards: 8,
    alive: 1,
    felledBy: null,
    ...given,
  });
  const runs = [
    run({}),
    run({ seed: 1, ticks: 3600 * 8, fighting: 3600 * 2, joinedHalls: 1 }),
    run({ seed: 2, end: 'dead', felledBy: 'hall 1' }),
    run({ seed: 3, end: 'dead', felledBy: 'hall 1' }),
    run({ seed: 4, end: 'dead', felledBy: 'a side room' }),
    run({ seed: 5, end: 'a fight that does not end' }),
  ];

  it('says how many got out, where the others fell, and how long those took who got out', () => {
    expect(reportWhole(runs)).toEqual({
      runs: 6,
      out: 2,
      rate: 33.3,
      margin: 37.7,
      felled: { 'a side room': 1, 'hall 1': 2 },
      stuck: [{ seed: 5, end: 'a fight that does not end' }],
      minutes: { tenth: 6, median: 8, ninetieth: 8 },
      fighting: 0.447,
      fights: 4,
      joined: 1,
      joinedHalls: 0.17,
      alive: 1,
      guards: 8,
    });
  });

  const tally = { tried: 3, cameOff: 2, passedBy: 0, left: { arrow: 12 }, ranDry: false };
  const ofAClass = [
    run({ ofClass: tally }),
    run({
      seed: 7,
      end: 'dead',
      felledBy: 'hall 1',
      ticks: 3600,
      ofClass: { tried: 1, cameOff: 0, passedBy: 2, left: { arrow: 7 }, ranDry: true },
    }),
  ];

  it('says of a class its openings, its quivers and how long all its runs took', () => {
    expect(reportWhole(ofAClass).ofClass).toEqual({
      tried: 4,
      cameOff: 2,
      passedBy: { foes: 2, seeds: [7] },
      left: { arrow: 9.5 },
      ranDry: 1,
      minutes: { tenth: 1, median: 6, ninetieth: 6 },
    });

    const lines = lineOfWhole('hunter way out', reportWhole(ofAClass), 3);

    expect(lines).toContain(
      'openings: 4 tried, 2 came off (50 %); 2 foes that he could not open on',
    );
    expect(lines).toContain('could not open in seeds 7');
    expect(lines).toContain('arrow 9.5; a quiver was empty at some time in 1 of 2 runs');
  });

  it('says how many potions lay there, were found and were drunk, of those who went by them', () => {
    const report = reportWhole([
      run({ potions: { lay: 2, found: 2, drunk: 1 } }),
      run({ potions: { lay: 1, found: 0, drunk: 0 } }),
    ]);

    expect(report.potions).toEqual({ lay: 1.5, found: 1, drunk: 0.5 });
    expect(lineOfWhole('by the potions', report, 3)).toContain(
      'potions a run: 1.5 lay there, 1 found, 0.5 drunk',
    );
    expect(lineOfWhole('way out', reportWhole(runs), 3)).not.toContain('potions');
  });

  it('says nothing of a class of the Warrior', () => {
    expect(reportWhole(runs)).not.toHaveProperty('ofClass');
    expect(lineOfWhole('way out', reportWhole(runs), 3)).not.toContain('all runs');
  });

  it('puts it into lines that are marked as watched', () => {
    const lines = lineOfWhole('every room', reportWhole(runs), 12.4);

    expect(lines).toContain('every room: 2 of 6 out, 33.3 % ±37.7');
    expect(lines).toContain('fell to a side room: 1, hall 1: 2');
    expect(lines).toContain('seed 5 (?dungeon=5): a fight that does not end');
    expect(lines).toContain('12 s (watched)');
  });
});
