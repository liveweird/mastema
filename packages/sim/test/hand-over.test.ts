import { describe, expect, it } from 'vitest';

import { type Sim, step } from '../src';
import { handOver } from '../src/testing';
import { duel, ofKind } from './combat/fixtures';

/** How many blows of character 0 begin to strike in the next so many ticks. */
function blows(sim: Sim, ticks: number): number {
  let begun = 0;
  for (let i = 0; i < ticks; i += 1) {
    step(sim);
    begun += ofKind(sim.events, 'committed').filter(({ character }) => character === 0).length;
  }
  return begun;
}

describe('handOver, for a harness that lets a brain play for a while', () => {
  it('has the brain of his personality command him until he is taken back', () => {
    // A dummy brain uses its skills in turn, so it shows at once that it is at work.
    const sim = duel(1.2, { everySeconds: 1 }, { everySeconds: 1000 });
    expect(blows(sim, 90)).toBe(0);

    handOver(sim, 0, 'brain');
    expect(blows(sim, 180)).toBeGreaterThan(0);

    handOver(sim, 0, 'player');
    // What it had begun is over by then.
    blows(sim, 120);
    expect(blows(sim, 180)).toBe(0);
  });

  it('throws for one who is not there', () => {
    expect(() => {
      handOver(duel(5), 2, 'brain');
    }).toThrow('There is no character 2');
  });
});
