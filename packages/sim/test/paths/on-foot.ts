// A walk along a way by the movement's own rule, for the tests of routes: in small steps, each swept
// by the body grown by the clearance, with the ground under its middle, and with room at a new height.
import { type Body, CLEARANCE, type IWorldQuery, type Point, type Waypoint } from '../../src';
import { footingAt, OFF } from '../../src/footing';

/** The steps that a metre is cut into: finer than any tick's move. */
const PER_METRE = 50;

/**
 * The height at which a body that walks straight from `from` to the place `to` arrives, or `NaN`
 * where a box stops it, it would get further off its ground, or it has no room at a new height.
 */
export function walkedTo(
  world: Pick<IWorldQuery, 'sweep' | 'ground'>,
  { radius, height }: Body,
  from: Point,
  to: Pick<Point, 'x' | 'z'>,
): number {
  const body = { radius: radius + CLEARANCE, height };
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  const stood = { y: 0 };
  const at = { x: from.x, y: from.y, z: from.z };
  let off = OFF[footingAt(world, radius, at, at.y, stood)];
  const steps = Math.max(
    1,
    Math.ceil(PER_METRE * Math.sqrt((to.x - at.x) ** 2 + (to.z - at.z) ** 2)),
  );
  for (let step = 1; step <= steps; step += 1) {
    const share = step / steps;
    const next = {
      x: step === steps ? to.x : from.x + (to.x - from.x) * share,
      y: at.y,
      z: step === steps ? to.z : from.z + (to.z - from.z) * share,
    };
    if (world.sweep(body, at, next, hit)) return NaN;
    const footing = OFF[footingAt(world, radius, next, at.y, stood)];
    if (footing > off) return NaN;
    off = footing;
    next.y = stood.y;
    if (next.y !== at.y && world.sweep(body, next, next, hit)) return NaN;
    Object.assign(at, next);
  }
  return at.y;
}

/** The legs of a way, from `from`, that a body does not walk to the height of their waypoint. */
export function unwalkedLegs(
  world: Pick<IWorldQuery, 'sweep' | 'ground'>,
  body: Body,
  from: Point,
  way: readonly Waypoint[],
): number[] {
  let at = from;
  const unwalked: number[] = [];
  way.forEach((to, leg) => {
    const arrives = walkedTo(world, body, at, to);
    if (!(Math.abs(arrives - to.y) <= 1e-9)) unwalked.push(leg);
    at = to;
  });
  return unwalked;
}
