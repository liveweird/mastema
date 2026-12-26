// Asks the grid and the loop over all boxes the same question, and holds the answers to the last bit.
import { expect } from 'vitest';

import type { Body, Box, Point, SweepHit } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { rayAllBoxes, sweepAllBoxes } from './all-boxes';

/** What a hit holds before it is asked, so that one that is left alone is compared too. */
const UNTOUCHED = -7;

export interface Held {
  /** Sweeps both ways and returns the share of the move that was made, 1 for a clear one. */
  sweep(body: Body, from: Point, to: Point): number;
  ray(from: Point, to: Point): void;
  /** How many sweeps stopped, how many of them in a box at the start, and how many rays stopped. */
  readonly stopped: { sweeps: number; inside: number; rays: number };
}

export function held(boxes: readonly Box[]): Held {
  const world = new FakeWorld(boxes);
  const sweep = sweepAllBoxes(boxes);
  const ray = rayAllBoxes(boxes);
  const grid: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
  const all: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
  const stopped = { sweeps: 0, inside: 0, rays: 0 };
  const untouch = (hit: SweepHit): void => {
    hit.fraction = hit.normalX = hit.normalZ = UNTOUCHED;
  };

  return {
    stopped,
    sweep(body, from, to) {
      untouch(grid);
      untouch(all);
      const got = world.sweep(body, from, to, grid);
      const wanted = sweep(body, from, to, all);
      // `expect` is slow, and there are very many of these.
      if (
        got !== wanted ||
        !Object.is(grid.fraction, all.fraction) ||
        !Object.is(grid.normalX, all.normalX) ||
        !Object.is(grid.normalZ, all.normalZ)
      ) {
        expect({ got, ...grid, body, from, to, boxes }).toEqual({
          got: wanted,
          ...all,
          body,
          from,
          to,
          boxes,
        });
        expect.fail('they differ in a way that toEqual does not see');
      }
      if (!wanted) return 1;
      stopped.sweeps += 1;
      if (all.fraction === 0) stopped.inside += 1;
      return all.fraction;
    },
    ray(from, to) {
      const got = world.ray(from, to);
      const wanted = ray(from, to);
      if (!Object.is(got, wanted))
        expect({ got, from, to, boxes }).toEqual({ got: wanted, from, to, boxes });
      if (wanted !== Infinity) stopped.rays += 1;
    },
  };
}
