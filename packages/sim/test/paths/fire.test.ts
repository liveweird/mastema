// Ways go round a fire (decision 36 of docs/milestones/m3.md).
import * as fc from 'fast-check';
import { expect, it } from 'vitest';

import { createPaths, type Point } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, RUNS } from '../fixtures';
import { at, box, GOBLIN } from './scenes';

const FIRE = { x: 0, z: 0, radius: 0.9 };

/** How near to the fire a way comes, in metres. */
function nearest(from: Point, way: readonly { x: number; z: number }[]): number {
  let least = Infinity;
  let last: { x: number; z: number } = from;
  for (const next of way) {
    for (let i = 0; i <= 50; i += 1) {
      const x = last.x + ((next.x - last.x) * i) / 50;
      const z = last.z + ((next.z - last.z) * i) / 50;
      least = Math.min(least, Math.sqrt(x * x + z * z));
    }
    last = next;
  }
  return least;
}

const wayThrough = (boxes: Parameters<typeof createPaths>[1], from: Point, to: Point) => {
  const out: { x: number; z: number }[] = [];
  const paths = createPaths(new FakeWorld(boxes), boxes, [GOBLIN], [FIRE]);
  out.length = paths.route(GOBLIN.radius, from, to, out);
  return out;
};

it('never leads through a fire, in the open and beside a wall', async () => {
  const wall = box(-3, 3, 1.6, 2);
  let round = 0;
  await fc.assert(
    fc.property(between(0, 360), between(0, 360), fc.boolean(), (a, b, walled) => {
      const on = (degrees: number): Point =>
        at(
          1.4 * Math.cos((degrees * Math.PI) / 180),
          -Math.abs(Math.sin((degrees * Math.PI) / 180)) * 1.4,
        );
      const [from, to] = [on(a), on(b)];
      const way = wayThrough(walled ? [wall] : [], from, to);

      expect(way.at(-1)).toEqual({ x: to.x, z: to.z });
      expect(nearest(from, way)).toBeGreaterThan(FIRE.radius);
      if (way.length > 1) round += 1;
    }),
    RUNS,
  );
  expect(round).toBeGreaterThan(20);
});

it('leads out of a fire, and up to its edge for one who stands in it', () => {
  const out = wayThrough([], at(0.2, 0), at(4, 0));
  expect(out.at(-1)).toEqual({ x: 4, z: 0 });

  const to = wayThrough([], at(4, 0), at(0.1, 0)).at(-1);
  expect(Math.sqrt((to?.x ?? 0) ** 2 + (to?.z ?? 0) ** 2)).toBeGreaterThan(FIRE.radius);
  expect(to?.x).toBeLessThan(1.4);
});
