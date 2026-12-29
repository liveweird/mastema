// When an enemy looks tired (`src/render/characters/tired.ts`).
import { describe, expect, it } from 'vitest';

import {
  BREATH,
  breathOf,
  createTiring,
  GUARDED,
  type Poise,
  rest,
  tire,
  TIRED,
  TIRED_EASE,
  type Tiring,
} from '../src/render/characters/tired';

const MOST = 100;

/** So many ticks with this much energy. */
function run(
  tiring: Tiring,
  ticks: number,
  energy: number,
  poise: Poise = 'free',
  met = 0,
): number {
  for (let tick = 0; tick < ticks; tick++) tire(tiring, energy, MOST, poise, met);
  return tiring.now;
}

describe('a tired enemy', () => {
  it('tires below two fifths of its most, and not at them', () => {
    expect(run(createTiring(), 60, TIRED.below * MOST)).toBe(0);
    expect(run(createTiring(), 60, TIRED.below * MOST - 0.1)).toBe(1);
  });

  it('stays tired until it is back at three fifths', () => {
    const tiring = createTiring();
    run(tiring, 60, 10);
    expect(run(tiring, 60, TIRED.until * MOST - 0.1)).toBe(1);
    expect(run(tiring, 60, TIRED.until * MOST)).toBe(0);
    // And between the two it stays as it was.
    expect(run(tiring, 60, 50)).toBe(0);
  });

  it('eases in and out over about a third of a second', () => {
    const tiring = createTiring();
    expect(TIRED_EASE).toBe(18);
    expect(run(tiring, 9, 10)).toBeCloseTo(0.5, 9);
    expect(tiring.before).toBeCloseTo(8 / 18, 9);
    expect(run(tiring, 9, 10)).toBe(1);
    expect(run(tiring, 9, 90)).toBeCloseTo(0.5, 9);
    expect(run(tiring, 9, 90)).toBe(0);
  });

  it('shows nothing of it from the first tick of anything that a player has to read', () => {
    const tiring = createTiring();
    run(tiring, 60, 10);

    run(tiring, 1, 10, 'busy');

    // Both, or a frame between two ticks would still have some of it.
    expect([tiring.before, tiring.now]).toEqual([0, 0]);
  });

  it('comes over it again once it is done, and not at a stroke', () => {
    const tiring = createTiring();
    run(tiring, 60, 10);
    run(tiring, 30, 10, 'busy');

    expect(run(tiring, 1, 10)).toBeCloseTo(1 / TIRED_EASE, 9);
    expect(run(tiring, TIRED_EASE, 10)).toBe(1);
  });

  it('shows less of it behind its guard, which is raised as ever', () => {
    const tiring = createTiring();
    run(tiring, 60, 10);

    run(tiring, 1, 10, 'guard');
    expect([tiring.before, tiring.now]).toEqual([0, 0]);
    expect(run(tiring, 60, 10, 'guard')).toBeCloseTo(GUARDED, 9);
    expect(GUARDED).toBeLessThan(0.5);
    // Lowering it, it sags on from there.
    expect(run(tiring, 1, 10)).toBeCloseTo(GUARDED + 1 / TIRED_EASE, 9);
  });

  it('holds its guard as ever for as long as a blow that met it shows', () => {
    const tiring = createTiring();
    run(tiring, 60, 10, 'guard');

    run(tiring, 1, 10, 'guard', 30);
    expect([tiring.before, tiring.now]).toEqual([0, 0]);

    expect(run(tiring, 29, 10, 'guard')).toBe(0);
    expect(run(tiring, 1, 10, 'guard')).toBeGreaterThan(0);
  });

  it('leaves the recoil behind with the guard', () => {
    const tiring = createTiring();
    run(tiring, 60, 10, 'guard');
    run(tiring, 1, 10, 'guard', 30);

    expect(run(tiring, 1, 10)).toBeGreaterThan(0);
  });

  it('forgets it all for a new fight', () => {
    const tiring = createTiring();
    run(tiring, 60, 10, 'guard');

    rest(tiring);

    expect(tiring).toEqual(createTiring());
  });
});

describe('its breath', () => {
  it('goes in and out once in a little under a second, by the tick alone', () => {
    expect(BREATH).toBeGreaterThanOrEqual(36);
    expect(BREATH).toBeLessThanOrEqual(54);
    // The frame `part` of the way through tick 1 is that far from tick 0.
    expect(breathOf(1, 0)).toBeCloseTo(0, 9);
    expect(breathOf(1 + BREATH / 4, 0)).toBeCloseTo(1, 9);
    expect(breathOf(1 + (3 * BREATH) / 4, 0)).toBeCloseTo(-1, 9);
    expect(breathOf(1 + BREATH, 0)).toBeCloseTo(0, 9);
    expect(breathOf(5, 1)).toBeCloseTo(breathOf(6, 0), 9);
  });
});
