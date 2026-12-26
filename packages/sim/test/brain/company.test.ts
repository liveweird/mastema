// Whom one came with: those of its side that began in its area. Only them it calls, and only with them
// it knows fear. docs/design/ai.md says the same in words.
import type { RoomArea, Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import type { Sim } from '../../src';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, GOBLIN_SKILLS, STAB, WARRIOR } from '../combat/fixtures';
import { RULES } from '../fixtures';
import { gather, type Member, ORDERS, thinker } from './casts';
import { decisionOf, GOBLINS, LIT, ordersOf, personalityOf, runFor, viewOf } from './scenes';

/** The floor from one corner to the other, as a room states an area. */
const area = (fromX: number, fromZ: number, toX: number, toZ: number): RoomArea => ({
  centre: { x: (fromX + toX) / 2, y: 1.5, z: (fromZ + toZ) / 2 },
  size: { x: toX - fromX, y: 5, z: toZ - fromZ },
});

function meet(cast: readonly Member[], listed: readonly number[], areas: readonly RoomArea[]) {
  return gather(cast, listed, new FakeWorld([]), 1, LIT, RULES, areas);
}

/** Which of the cast one of them came with, by their places in the cast. */
function companyOf(sim: Sim, idOf: (who: number) => number, who: number, size: number): number[] {
  const { others } = viewOf(sim, idOf(who));
  return Array.from({ length: size }, (_, other) => other).filter(
    (other) => others.find(({ id }) => id === idOf(other))?.company,
  );
}

/** Three goblins and a Warrior who stands among the first two. */
const FOUR: readonly Member[] = [
  thinker(GOBLINS, { x: 0 }),
  thinker(GOBLINS, { x: 1, z: 2 }),
  thinker(GOBLINS, { x: 10 }),
  thinker(GOBLINS, { stats: WARRIOR, x: 3 }),
];
const LISTINGS = [
  [0, 1, 2, 3],
  [3, 2, 1, 0],
  [2, 0, 3, 1],
  [1, 3, 0, 2],
];
/** The floor left of x = 6, and the floor right of it. */
const TWO_ROOMS = [area(-6, -10, 6, 10), area(6, -10, 18, 10)];

describe.each(LISTINGS)('company, listed %i, %i, %i, %i', (...listed) => {
  const companies = (areas: readonly RoomArea[]): number[][] => {
    const { sim, idOf } = meet(FOUR, listed, areas);
    runFor(sim, 1);
    return FOUR.map((_, who) => companyOf(sim, idOf, who, FOUR.length));
  };

  it('is those of its side that began in its area', () => {
    expect(companies(TWO_ROOMS)).toEqual([[1], [0], [], []]);
  });

  it('is all of its side in a room without areas', () => {
    expect(companies([])).toEqual([[1, 2], [0, 2], [0, 1], []]);
  });

  it('is settled at the start, wherever they go then', () => {
    const { sim, idOf } = meet(FOUR, listed, TWO_ROOMS);
    runFor(sim, 1);
    Object.assign((sim as RunningSim).characters[idOf(1)]?.position ?? {}, { x: 12, z: 0 });
    Object.assign((sim as RunningSim).characters[idOf(2)]?.position ?? {}, { x: -3, z: 0 });
    runFor(sim, 1);

    expect(companyOf(sim, idOf, 0, FOUR.length)).toEqual([1]);
    expect(companyOf(sim, idOf, 2, FOUR.length)).toEqual([]);
  });
});

/** A goblin that flees when it is badly hurt, and calls whom it came with. */
const SHOUT: Skill = {
  ...STAB,
  id: 'goblin-shout',
  aim: { kind: 'self' },
  windup: 0.15,
  harm: 'none',
  damage: 0,
  energy: 0,
  cooldown: 1,
  call: true,
};
const CALLER = personalityOf({
  randomness: 0,
  lapses: 0,
  timingError: 0,
  weights: { call: 1, flee: 1 },
});
const TARGET = { ...WARRIOR, health: 100_000, speed: { sneak: 0, walk: 0, run: 0 } };

/** The floor this side of z = 1, and the floor beyond it: the other goblin stands next door. */
const NEXT_DOOR = [area(-40, -40, 40, 1), area(-40, 1, 40, 40)];
const ONE_ROOM = [area(-40, -40, 40, 40)];

describe.each(ORDERS)('beside another, listed %i, %i, %i', (...listed) => {
  const cast: readonly Member[] = [
    thinker(CALLER, {
      stats: { ...GOBLIN, speed: TARGET.speed },
      skills: [...GOBLIN_SKILLS, SHOUT],
      x: 6,
      facing: 180,
    }),
    { stats: GOBLIN, x: 7, z: 2, facing: 180 },
    { stats: TARGET, facing: 0 },
  ];

  /** Badly hurt after a second: how often it called and fled in eight seconds. */
  function hurtAmong(areas: readonly RoomArea[]) {
    const { sim, idOf } = meet(cast, listed, areas);
    const id = idOf(0);
    let calls = 0;
    let flights = 0;
    const count = (): void => {
      for (const order of ordersOf(sim)) {
        if (order.kind === 'use' && order.character === id && order.skill === SHOUT.id) calls += 1;
      }
      for (const event of sim.events) {
        if (event.kind === 'fled' && event.character === id) flights += 1;
      }
    };
    runFor(sim, 60, undefined, count);
    const fighter = (sim as RunningSim).combat[id];
    if (fighter) fighter.health = GOBLIN.health * 0.2;
    runFor(sim, 420, undefined, count);
    return { sim, id, calls, flights };
  }

  it('that began in another area, it neither calls nor flees', () => {
    const { sim, id, calls, flights } = hurtAmong(NEXT_DOOR);

    expect([calls, flights]).toEqual([0, 0]);
    expect(decisionOf(sim, id).fear).toBe(0);
    expect(decisionOf(sim, id).scores.flee.why).toBe('it came alone');
    expect(decisionOf(sim, id).scores.call.why).toBe('there is nobody to call');
  });

  it('that came with it, it calls and flees', () => {
    const { calls, flights } = hurtAmong(ONE_ROOM);

    expect(calls).toBeGreaterThan(0);
    expect(flights).toBeGreaterThan(0);
  });
});

/** Two that came together, and a third from next door who stands by the first. */
it('one who joins a fight takes the fear of being alone, for that goes by whom one senses', () => {
  const fearBeside = (x: number): number => {
    const cast: readonly Member[] = [
      // Held where it is put, so that it goes on seeing the third.
      thinker(personalityOf({ courage: 1, weights: { flee: 1 } }), {
        stats: { ...GOBLIN, speed: TARGET.speed },
        x: 6,
        facing: 180,
      }),
      { stats: GOBLIN, x: -30 },
      { stats: GOBLIN, x, z: 2, facing: 180 },
      { stats: TARGET, facing: 0 },
    ];
    // The first two left of z = 1, and the third beyond it.
    const { sim } = meet(cast, [0, 1, 2, 3], NEXT_DOOR);
    runFor(sim, 90);
    return decisionOf(sim, 0).fear;
  };

  expect(fearBeside(60)).toBeCloseTo(RULES.groups.fear.alone, 9);
  expect(fearBeside(4)).toBe(0);
});
