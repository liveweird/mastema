// What holds a body up where a move takes it (ADR 0009, decisions 8, 14 and 15). The one home of the
// rule. A body stands on what is under its middle. Its disc only says whether one whose middle is
// over a drop still hangs on the rim of it.
import { moreThanStep } from './sweep';
import { CLEARANCE, type IWorldQuery, type Point } from './world-query';

/** `ground` under its middle, to `hang` on a rim, or to `drop` with nothing within a step of it. */
export type Footing = 'ground' | 'hang' | 'drop';

/** Scratch space, so that a tick allocates nothing. */
const feet = { x: 0, y: 0, z: 0 };

/**
 * What a body of this radius has under it at `to` with its feet at the height `y`, and into `out` the
 * height at which it then stands: that of the ground under its middle, at most a step above or below
 * `y`. To hang and to drop keep `y`. The disc is the body grown by the clearance, as it is swept.
 */
export function footingAt(
  world: IWorldQuery,
  radius: number,
  to: Pick<Point, 'x' | 'z'>,
  y: number,
  out: { y: number },
): Footing {
  feet.x = to.x;
  feet.y = y;
  feet.z = to.z;
  const under = world.ground(0, feet);
  if (!moreThanStep(y, under)) {
    out.y = under;
    return 'ground';
  }
  out.y = y;
  return moreThanStep(y, world.ground(radius + CLEARANCE, feet)) ? 'drop' : 'hang';
}

/**
 * The height that a body of this radius comes down to that falls at `at`: that of the highest thing
 * under its disc, the same as above, or `bottom` with nothing there.
 */
export function landingAt(world: IWorldQuery, radius: number, at: Point, bottom: number): number {
  const under = world.ground(radius + CLEARANCE, at);
  return under === -Infinity ? bottom : under;
}
