// Asks the paths and the measure the same question, and holds every waypoint to the last bit.
import { expect } from 'vitest';

import { type Body, type Box, createPaths, type Point, type Waypoint } from '../../src';
import type { Fire } from '../../src/fires';
import { FakeWorld } from '../../src/testing/fake-world';
import { type FloorPlace, pathsOverTheWholeGrid } from './whole-grid-paths';

export interface HeldPaths {
  /** Asks both and returns how many waypoints they give. The measure knows no heights. */
  route(radius: number, from: Point, to: Point): number;
}

export function heldPaths(
  boxes: readonly Box[],
  bodies: readonly Body[],
  fires: readonly Fire[] = [],
): HeldPaths {
  const world = new FakeWorld(boxes);
  const paths = createPaths(world, boxes, bodies, fires);
  const measure = pathsOverTheWholeGrid(world, boxes, bodies, fires);
  // Both write over what they are handed, as for a brain.
  const got: Waypoint[] = [];
  const wanted: FloorPlace[] = [];

  return {
    route(radius, from, to) {
      const count = paths.route(radius, from, to, got);
      const expected = measure.route(radius, from, to, wanted);
      let same = count === expected;
      for (let at = 0; at < expected && same; at += 1) {
        same = Object.is(got[at]?.x, wanted[at]?.x) && Object.is(got[at]?.z, wanted[at]?.z);
      }
      // `expect` is slow, and there are very many of these.
      if (!same) {
        const question = { radius, from, to, boxes, fires };
        expect({ way: got.slice(0, count), ...question }).toEqual({
          way: wanted.slice(0, expected),
          ...question,
        });
        expect.fail('they differ in a way that toEqual does not see');
      }
      return count;
    },
  };
}
