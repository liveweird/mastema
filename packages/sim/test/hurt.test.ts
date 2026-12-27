import { describe, expect, it } from 'vitest';

import { step } from '../src';
import { hurt } from '../src/testing';
import { duel, health, ofKind } from './combat/fixtures';

describe('hurt, for a harness that begins someone with less', () => {
  it('takes that much health from the one and nothing from another', () => {
    const sim = duel(5);
    const before = [health(sim, 0), health(sim, 1)];

    hurt(sim, 1, 12.5);

    expect([health(sim, 0), health(sim, 1)]).toEqual([before[0], (before[1] ?? 0) - 12.5]);
  });

  // As `damage`, through which alone it takes health.
  it('takes no more than there is, and gives none back', () => {
    const sim = duel(5);
    const whole = health(sim, 1);

    hurt(sim, 1, -20);
    expect(health(sim, 1)).toBe(whole);

    hurt(sim, 1, whole + 20);
    expect(health(sim, 1)).toBe(0);
  });

  it('leaves one without health to be counted dead by the next tick, felled by nobody', () => {
    const sim = duel(5);
    hurt(sim, 1, health(sim, 1));
    expect(sim.characters[1]?.dead).toBe(false);

    step(sim);

    expect(sim.characters[1]?.dead).toBe(true);
    expect(ofKind(sim.events, 'died')).toMatchObject([{ character: 1, by: null }]);
  });

  it('throws for one who is not there', () => {
    expect(() => {
      hurt(duel(5), 2, 1);
    }).toThrow('There is no character 2');
  });
});
