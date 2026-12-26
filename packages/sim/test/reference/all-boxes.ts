// The questions to the world asked of every box, every time: the sweep and the ray as they were
// before the near grid, and the ground beside them. They are the measure that the grid is held to
// (docs/milestones/m4.md, slices 3 and 6). The tests for one box are those of `sweep.ts`, `ray.ts`
// and `ground.ts`: only which boxes are looked at, and how a tie is broken, differ.
import type { Body, Box, IWorldQuery, Point, SweepHit } from '../../src';
import { liesUnder } from '../../src/ground';
import { entersAt } from '../../src/ray';
import { depth, INSIDE, isBeside, level, meet, TOUCH } from '../../src/sweep';

export function sweepAllBoxes(boxes: readonly Box[]): IWorldQuery['sweep'] {
  const found: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
  const write = (into: SweepHit): void => {
    into.fraction = found.fraction;
    into.normalX = found.normalX;
    into.normalZ = found.normalZ;
  };

  return (body: Body, from: Point, to: Point, hit: SweepHit): boolean => {
    let deepest = INSIDE;
    for (const box of boxes) {
      if (isBeside(box, from, to, body.radius) || !level(body, from, box)) continue;
      const into = depth(box, from, body.radius, found);
      if (into <= deepest) continue;
      deepest = into;
      found.fraction = 0;
      write(hit);
    }
    if (deepest > INSIDE) return true;

    let first = Infinity;
    for (const box of boxes) {
      if (isBeside(box, from, to, body.radius) || !level(body, from, box)) continue;
      meet(box, from, to, body.radius - TOUCH, found);
      if (found.fraction > 1) continue;
      meet(box, from, to, body.radius, found);
      if (found.fraction >= first) continue;
      first = found.fraction;
      write(hit);
    }
    return first <= 1;
  };
}

export function rayAllBoxes(boxes: readonly Box[]): IWorldQuery['ray'] {
  return (from: Point, to: Point): number => {
    let first = Infinity;
    for (const box of boxes) first = Math.min(first, entersAt(from, to, box));
    return first;
  };
}

export function groundAllBoxes(boxes: readonly Box[]): IWorldQuery['ground'] {
  return (radius: number, at: Point): number => {
    let highest = -Infinity;
    for (const box of boxes) {
      if (liesUnder(box, radius, at)) highest = Math.max(highest, box.centre.y + box.size.y / 2);
    }
    return highest;
  };
}
