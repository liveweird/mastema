// Where what a dead body held comes to lie (docs/design/combat.md#drops): by the body as it is drawn,
// so that it can be seen. It is worked out from the body and the world, and kept nowhere.
import type { SimCharacter } from './characters';
import { TOUCH } from './sweep';
import { type Body, type IWorldQuery, type Point, STEP, type SweepHit } from './world-query';

/** How round a dropped thing is, in metres: the flask's own radius. */
const RADIUS = 0.12;
/** It is swept from the body to its place: just over `STEP`, as a body must be. */
const THING: Body = { radius: RADIUS, height: STEP + 0.1 };
/**
 * The dead lie on their backs, their hips where they stood and their feet towards their facing. So
 * ahead the legs cover half a height, and this much further a flask stands clear of the feet.
 */
const PAST_FEET = 0.1;
/** To a side a body covers about its radius, and this much further a flask stands clear of it. */
const PAST_SIDE = 0.15;

/** Scratch space: what was met is not asked. */
const met: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

/** Whether what lies under a disc about `at` is at its height, but for rounding. */
const isLevel = (world: IWorldQuery, radius: number, at: Point): boolean =>
  Math.abs(world.ground(radius, at) - at.y) <= TOUCH;

/**
 * Writes the place so far from the body into `out`, and says whether a thing may lie there: nothing
 * is in the way to it, its middle is over the body's own ground, and nothing under it stands higher.
 * So its rim may stand out over an edge, by less than its radius.
 */
function isClear(
  world: IWorldQuery,
  body: Point,
  x: number,
  z: number,
  out: { x: number; y: number; z: number },
): boolean {
  out.x = body.x + x;
  out.y = body.y;
  out.z = body.z + z;
  return (
    !world.sweep(THING, body, out, met) && isLevel(world, 0, out) && isLevel(world, RADIUS, out)
  );
}

/**
 * Writes into `out` where what a dead body held lies: ahead of its feet, else to its right, else to
 * its left, else where the body is, which may hang on a rim. It allocates nothing.
 */
export function dropPlace(
  world: IWorldQuery,
  { position, facing, stats }: SimCharacter,
  out: { x: number; y: number; z: number },
): void {
  const ahead = stats.height / 2 + PAST_FEET;
  const side = stats.radius + PAST_SIDE;
  if (isClear(world, position, facing.x * ahead, facing.z * ahead, out)) return;
  // The right of one who faces x, z is −z, x.
  if (isClear(world, position, -facing.z * side, facing.x * side, out)) return;
  if (isClear(world, position, facing.z * side, -facing.x * side, out)) return;
  out.x = position.x;
  out.y = position.y;
  out.z = position.z;
}
