// Where a body can stand in a room: all that it gets to by walking there, by the movement's own rule.
import { type Body, CLEARANCE, footingAt, type IWorldQuery, type Point } from '@mastema/sim';

/** The steps of a walk that a metre is cut into. */
const PER_METRE = 10;

/**
 * Every place of a grid of 10 cm that a body walks to from any of these, with the height at which it
 * stands there. A step is made as the movement makes one: the body, grown by the clearance, is swept
 * there, the ground under its middle is at most a step above or below, and at another height it has
 * room.
 */
export function walkedFrom(
  world: IWorldQuery,
  { radius, height }: Body,
  from: readonly Point[],
): Point[] {
  const swept = { radius: radius + CLEARANCE, height };
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  const stands = { y: 0 };
  const found = new Set<string>();
  const walked: Point[] = [];
  /** Takes a place that is not yet taken. */
  const take = (place: Point): void => {
    const key = placeKey(place);
    if (found.has(key)) return;
    found.add(key);
    walked.push(place);
  };
  for (const { x, y, z } of from) {
    take({
      x: Math.round(x * PER_METRE) / PER_METRE,
      y,
      z: Math.round(z * PER_METRE) / PER_METRE,
    });
  }
  // The list grows as it is gone through.
  for (const at of walked) {
    const i = Math.round(at.x * PER_METRE);
    const j = Math.round(at.z * PER_METRE);
    for (const [k, l] of [
      [i + 1, j],
      [i - 1, j],
      [i, j + 1],
      [i, j - 1],
    ] as const) {
      const to = { x: k / PER_METRE, y: at.y, z: l / PER_METRE };
      if (world.sweep(swept, at, to, hit)) continue;
      if (footingAt(world, radius, to, at.y, stands) !== 'ground') continue;
      const next = { x: to.x, y: stands.y, z: to.z };
      if (next.y !== at.y && world.sweep(swept, next, next, hit)) continue;
      take(next);
    }
  }
  return walked;
}

/** A name for a place of the grid at its height. */
export const placeKey = ({ x, y, z }: Point): string => `${String(x)},${String(y)},${String(z)}`;

/** The heights of these places, to the millimetre, the lowest first. */
export function heightsOf(places: readonly Point[]): number[] {
  return [...new Set(places.map(({ y }) => Math.round(y * 1000) / 1000 + 0))].sort((a, b) => a - b);
}
