import { TICKS_PER_SECOND } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { entry, ROOMS } from '../src/content';
import { dearestOf, timeDearest } from './dearest';
import { withBot } from './difficulty/batch';

describe('the dearest tick', () => {
  it('is the largest of the fastest times of each tick, counted from 1', () => {
    const runs = [
      [1, 9, 2, 1],
      [5, 3, 2.5, 1],
      [1, 4, 8, 1],
    ];
    expect(dearestOf(runs)).toEqual({ tick: 2, ms: 3 });
  });

  it('counts for nothing what only one run paid', () => {
    const runs = [
      [1, 1, 1],
      [1, 40, 1],
      [2, 1, 1],
    ];
    expect(dearestOf(runs)).toEqual({ tick: 1, ms: 1 });
  });

  it('comes with what happened on it in the fight', async () => {
    const ticks = 2 * TICKS_PER_SECOND;
    const dearest = await timeDearest(withBot(entry(ROOMS, 'duel')), { ticks, runs: 2 });
    expect(dearest.tick).toBeGreaterThanOrEqual(1);
    expect(dearest.tick).toBeLessThanOrEqual(ticks);
    expect(dearest.ms).toBeGreaterThan(0);
    expect(dearest.hash).toBeGreaterThan(0);
    // The game takes a checkpoint once a second.
    expect(dearest.checkpoint).toBe(dearest.tick % TICKS_PER_SECOND === 0);
    // The goblin and the bot both decide.
    expect(dearest.chose).toBeLessThanOrEqual(2);
    expect(dearest.routes).toBeGreaterThanOrEqual(0);
  });
});
