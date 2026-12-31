// The paths against the measure: the paths as they were before they paid only for what they search
// (test/reference/whole-grid-paths.ts).
import { describe, expect, it } from 'vitest';

import type { Box, Point } from '../../src';
import type { Fire } from '../../src/fires';
import { FakeWorld } from '../../src/testing/fake-world';
import { createRng, type Rng } from '../../src/rng';
import { heldPaths } from '../reference/compare-paths';
import { at, box, BRUTE, canStand, GOBLIN, ring } from './scenes';

/**
 * Random boxes, fires and places. In half of the rooms all of them lie on the lattice of the cells,
 * so that two cells are often as near to a place.
 */
function room(rng: Rng, lattice: boolean) {
  const snap = (value: number): number => (lattice ? Math.round(value * 4) / 4 : value);
  const between = (min: number, max: number): number => snap(min + rng.next() * (max - min));
  const many = (most: number): number[] => Array.from({ length: Math.floor(rng.next() * most) });
  /** Half the width of the room: a crowded one or a broad one. */
  const half = rng.next() < 0.8 ? 5 : 12;

  const boxes: Box[] = many(16).map(() => {
    const x = between(-half, half);
    const z = between(-half, half);
    const long = Math.max(0.25, between(0.1, 4));
    const wide = Math.max(0.25, between(0.1, 1.5));
    const across = rng.next() < 0.5;
    const low = rng.next() < 0.1 ? 1.5 : 0;
    const high = rng.next() < 0.1 ? 0.2 : 2;
    return box(x, x + (across ? wide : long), z, z + (across ? long : wide), low, low + high);
  });
  // Walls all round: a way leads neither in nor out.
  if (rng.next() < 0.2) boxes.push(...ring(between(-3, 3), between(-3, 3), 1.5));
  const fires: Fire[] =
    rng.next() < 0.5
      ? many(4).map(() => ({
          x: between(-half, half),
          y: 1,
          z: between(-half, half),
          radius: Math.max(0.25, between(0.2, 1.5)),
          edge: 0.45,
        }))
      : [];

  /** Anywhere, far outside the grid too, or about a box or a fire: against it and in it. */
  const place = (): Point => {
    const pick = rng.next();
    const one = boxes[Math.floor(rng.next() * boxes.length)];
    const fire = fires[Math.floor(rng.next() * fires.length)];
    if (pick < 0.35 && one) {
      const { centre, size } = one;
      return at(
        snap(centre.x + (rng.next() - 0.5) * (size.x + 1.5)),
        snap(centre.z + (rng.next() - 0.5) * (size.z + 1.5)),
      );
    }
    if (pick < 0.45 && fire) {
      return at(
        snap(fire.x + (rng.next() - 0.5) * 2.5 * fire.radius),
        snap(fire.z + (rng.next() - 0.5) * 2.5 * fire.radius),
      );
    }
    const reach = pick > 0.97 ? 3 * half : half + 2;
    return at(between(-reach, reach), between(-reach, reach));
  };

  // A floor under all of it, and far past every place that is asked of, as the ground of a room is.
  // Without it a low box would stand in a void, and one who had stepped up on it could not step off
  // again. No place is chosen by it.
  return { boxes: [...boxes, box(-50, 50, -50, 50, -0.3, 0)], fires, place };
}

/** 20,000 questions, in parts that do not run long. */
const PARTS = [0, 1, 2, 3];
const ROOMS = 50;
/** Each room's paths are asked this often, so that a search meets what the last one left. */
const ASKED = 100;

describe('over random rooms, the paths answer as the measure does, to the last bit', () => {
  it.each(PARTS)('in a flat room every route is the route it was (part %i)', (part) => {
    const rng = createRng(319 + part);
    const seen = { none: 0, straight: 0, bent: 0, blocked: 0 };
    for (let one = 0; one < ROOMS; one += 1) {
      const { boxes, fires, place } = room(rng, one % 2 === 0);
      const world = new FakeWorld(boxes);
      const bodies = [GOBLIN, BRUTE];
      const paths = heldPaths(boxes, bodies, fires);
      for (let asked = 0; asked < ASKED; asked += 1) {
        const body = rng.next() < 0.5 ? GOBLIN : BRUTE;
        const from = place();
        const to = place();
        const count = paths.route(body.radius, from, to);
        if (count === 0) seen.none += 1;
        else if (count === 1) seen.straight += 1;
        else seen.bent += 1;
        if (!canStand(world, body, from) || !canStand(world, body, to)) seen.blocked += 1;
      }
    }

    // Each kind of question turns up.
    const asked = ROOMS * ASKED;
    expect(seen.none).toBeGreaterThan(asked / 50);
    expect(seen.straight).toBeGreaterThan(asked / 5);
    expect(seen.bent).toBeGreaterThan(asked / 5);
    expect(seen.blocked).toBeGreaterThan(asked / 5);
  });
});
