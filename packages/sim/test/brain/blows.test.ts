// Which of its skills a brain takes for blows. The aims along a line and at oneself have no rule
// yet, so a skill with one is none, wherever it stands among the others.
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Command, secondsToTicks } from '../../src';
import { STAB } from '../combat/fixtures';
import { PLAIN } from '../fixtures';
import { meeting, mindOf, only, ordersOf, personalityOf, runFor, viewOf } from './scenes';

/** Quicker than a Stab, so a brain that took it for a blow would choose it. */
const SHOUT: Skill = {
  ...STAB,
  ...PLAIN,
  id: 'goblin-shout',
  name: 'Shout',
  aim: { kind: 'self' },
  windup: 0.15,
  damage: 0,
  stagger: 0,
};
const SHOT: Skill = {
  ...SHOUT,
  id: 'goblin-shot',
  name: 'Shot',
  aim: { kind: 'line', length: 16 },
};

const fighter = () =>
  meeting({
    personality: personalityOf({ weights: only('approach', 'attack') }),
    goblin: { skills: [SHOUT, SHOT, STAB] },
  });

const asked = (orders: readonly Command[]): string[] =>
  orders.flatMap((order) => (order.kind === 'use' ? [order.skill] : []));

describe('a skill that lands nowhere yet', () => {
  it('is never asked for, however quick', () => {
    const { sim, goblin } = fighter();
    const used: string[] = [];

    runFor(sim, 600, undefined, () => used.push(...asked(ordersOf(sim))));

    expect(new Set(used)).toEqual(new Set([STAB.id]));
    expect(viewOf(sim, goblin).own.moves.map(({ id, place }) => [id, place])).toEqual([
      [STAB.id, 2],
    ]);
  });

  it('leaves the blows after it with their own stagger', () => {
    const { sim, goblin } = fighter();
    let seen: number | null = null;

    runFor(sim, 600, undefined, () => {
      const { doing, staggerEnds } = mindOf(sim, goblin);
      if (seen === null && doing === 'stagger') seen = staggerEnds - viewOf(sim, goblin).seenAt;
    });

    expect(seen).toBe(secondsToTicks(STAB.stagger));
  });
});
