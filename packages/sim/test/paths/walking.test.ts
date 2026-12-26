// A body follows routes as a brain does, over random places of several floors (`walking.ts`): it
// comes there, without standing still, without going far about and without falling.
import { describe, expect, it } from 'vitest';

import { createPaths } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';

import { follow, placeFor, SIZES, standingIn, type Walked } from './walking';

/** Some places, and then those in which a body once stood still beside a stair or at a rim. */
const SEEDS = [0, 1, 2, 3, 4, 5, 6, 7, 46, 47, 90, 94, 122, 159, 167, 168, 179];
/** For how long a body may stand on a way: 3 s. */
const STOOD = 180;

describe('a body that follows a route', () => {
  it.each(SIZES)('comes there, with a radius of $radius m', (body) => {
    let found = 0;
    const astray: string[] = [];
    for (const seed of SEEDS) {
      const boxes = placeFor(seed);
      const places = standingIn(boxes, body, seed * 7 + 1, 12);
      const paths = createPaths(new FakeWorld(boxes), boxes, [body]);
      for (let pair = 0; pair + 1 < places.length; pair += 2) {
        const from = places[pair];
        const to = places[pair + 1];
        if (!from || !to) continue;
        const pace = pair % 4 === 0 ? 'run' : 'walk';
        const walked: Walked | null = follow(boxes, body, from, to, pace, paths);
        if (!walked) continue;
        found += 1;
        const { arrived, stood, share, fell } = walked;
        if (arrived && stood < STOOD && share <= 3 && !fell) continue;
        astray.push(`seed ${String(seed)}: ${JSON.stringify({ from, to, ...walked })}`);
      }
    }

    expect(astray).toEqual([]);
    expect(found).toBeGreaterThan(60);
  });
});
