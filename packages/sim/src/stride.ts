// The move of one body in one tick: it goes along a straight line, slides along what it meets and
// stops at others, and goes up and down with what is under its middle. A walk stops at an edge. A
// dodge and a leap carry over it, and end where a fall begins. The one home of the rule: the movement
// makes every move by it (`movement.ts`), and a brain asks it where a dodge or a leap would take it
// (`brain/throw.ts`). It writes nothing but the body that it is given.
// docs/design/simulation.md says the same in words.
import { cosDegrees } from './angles';
import { footingAt, landingAt, OFF } from './footing';
import { moreThanStep } from './sweep';
import { CLEARANCE, type IWorldQuery, type Point, type SweepHit } from './world-query';

/** The most sweeps of one move. Each after the first slides along what the one before met. */
const SWEEPS = 3;
/** How deep a move must go towards another body to be stopped by it: rounding goes no deeper. */
const TOUCH = 1e-9;
/**
 * A dodge or a leap that goes this straight at a body ends there: the cosine of 45 degrees. More
 * to the side, it slides past, so that one who is held close can still get away.
 */
const HEAD_ON = cosDegrees(45);

/** A body as a move takes it along. The move writes its position. */
export interface Mover {
  position: { x: number; y: number; z: number };
  radius: number;
  height: number;
}

/** The boxes that a move goes through, and the bottom of the room below them. */
export interface Terrain {
  readonly world: IWorldQuery;
  readonly bottom: number;
}

/** The other bodies that may stop a move. */
export interface Crowd {
  /**
   * Lowers `hit` to the first of them that stops this move of `x`, `z` sooner than what `stopped`
   * says is there already, by `meetBody`, and returns whether one did.
   */
  meet(mover: Mover, x: number, z: number, hit: SweepHit, stopped: boolean): boolean;
}

// Scratch, made once so that a tick allocates nothing.
const shape = { radius: 0, height: 0 };
const to = { x: 0, y: 0, z: 0 };
const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
/** Whether `hit` is another body, not a box. */
let metBody = false;
/** Where a try of a move began, and the height that its footing gives. */
const began = { x: 0, z: 0 };
const footed = { y: 0 };
/** A place on the way of a dodge or a leap. */
const on = { x: 0, y: 0, z: 0 };
/** The height that the move falls to, or `null` while it has begun no fall. */
let fallsTo: number | null = null;

/**
 * The shape that is swept for a body: the body grown by the clearance. What this shape only touches,
 * the body stays 1 cm clear of, square to the surface and whatever the angle of the move. It is the
 * same object on every call, filled again.
 */
export function shapeOf(radius: number, height: number): typeof shape {
  shape.radius = radius + CLEARANCE;
  shape.height = height;
  return shape;
}

/** Whether two bodies are at heights that overlap: only such stop each other. */
export const atOneHeight = (
  y: number,
  height: number,
  otherY: number,
  otherHeight: number,
): boolean => y < otherY + otherHeight && otherY < y + height;

/**
 * Lowers `hit` to the moment, as a share of the move, at which the mover reaches another body of this
 * radius at `at`, and returns whether it did. It stops only a move that goes nearer, so that two that
 * touch can always part. Two whose middles are already nearer than their bodies are wide came to
 * overlap by a fall, and neither stops the other until they are apart: else a small pit could hold
 * both for good.
 */
export function meetBody(
  { position, radius: own }: Mover,
  at: Pick<Point, 'x' | 'z'>,
  radius: number,
  moveX: number,
  moveZ: number,
  into: SweepHit,
  stopped: boolean,
): boolean {
  const x = position.x - at.x;
  const z = position.z - at.z;
  const width = own + radius;
  if (x * x + z * z < width * width) return false;
  const reach = width + CLEARANCE;
  const lengthSquared = moveX * moveX + moveZ * moveZ;
  const approach = -(x * moveX + z * moveZ);
  if (approach <= 0) return false;
  // How near the middles come during the move.
  const nearest = Math.min(1, approach / lengthSquared);
  const nearX = x + moveX * nearest;
  const nearZ = z + moveZ * nearest;
  if (Math.sqrt(nearX * nearX + nearZ * nearZ) >= reach - TOUCH) return false;

  const inside = approach * approach - lengthSquared * (x * x + z * z - reach * reach);
  const share = Math.max(0, (approach - Math.sqrt(Math.max(0, inside))) / lengthSquared);
  if (stopped && share >= into.fraction) return false;
  const atX = x + moveX * share;
  const atZ = z + moveZ * share;
  const length = Math.sqrt(atX * atX + atZ * atZ);
  into.fraction = share;
  into.normalX = atX / length;
  into.normalZ = atZ / length;
  return true;
}

/** Writes into `hit` the first thing that stops this move, if anything does. */
function meet(
  { world }: Terrain,
  mover: Mover,
  crowd: Crowd | null,
  x: number,
  z: number,
): boolean {
  const { position } = mover;
  to.x = position.x + x;
  to.y = position.y;
  to.z = position.z + z;
  const stopped = world.sweep(shapeOf(mover.radius, mover.height), position, to, hit);
  metBody = crowd !== null && crowd.meet(mover, x, z, hit, stopped);
  return stopped || metBody;
}

/**
 * Looks along a straight part of the way of a dodge or a leap for the first place with nothing within
 * a step under the body, from which it has a way down. It puts the body there and gives the height
 * that it falls to, or else `null`. It looks every centimetre: at the ends of the ticks alone, one
 * could pass over a pit that is a little wider than its body. Where there is ground within a step
 * under the middle, that ground lies under the disc of every place a radius on, so none of those is
 * looked at. Nor is any for a body within a step of the bottom, for nothing is lower than that.
 */
function overTheEdge(
  { world, bottom }: Terrain,
  { position, radius }: Mover,
  dx: number,
  dz: number,
): number | null {
  if (!moreThanStep(position.y, bottom)) return null;
  const length = Math.sqrt(dx * dx + dz * dz);
  const places = Math.ceil(length / CLEARANCE);
  // How many places lie within a radius of one of them.
  const held = Math.floor((radius * places) / length);
  for (let place = 1; place <= places; place += 1) {
    on.x = position.x + (dx * place) / places;
    on.y = position.y;
    on.z = position.z + (dz * place) / places;
    const footing = footingAt(world, radius, on, on.y, footed);
    if (footing === 'ground') place += held;
    if (footing !== 'drop') continue;
    const onto = landingAt(world, radius, on, bottom);
    if (!moreThanStep(on.y, onto)) continue;
    position.x = on.x;
    position.z = on.z;
    return onto;
  }
  return null;
}

/**
 * Moves the body by up to `dx`, `dz`, sliding along whatever is in the way. `thrown`: by a dodge or a
 * leap, which does not slide round a body that it goes straight at, and which ends where a fall
 * begins: then `fallsTo` gets the height that the body falls to.
 */
function slide(
  terrain: Terrain,
  mover: Mover,
  crowd: Crowd | null,
  dx: number,
  dz: number,
  thrown: boolean,
): void {
  const { position } = mover;
  // The part of the move still to make.
  let x = dx;
  let z = dz;
  for (let sweeps = 0; sweeps < SWEEPS; sweeps += 1) {
    const stopped = meet(terrain, mover, crowd, x, z);
    const share = stopped ? hit.fraction : 1;
    if (thrown) {
      fallsTo = overTheEdge(terrain, mover, x * share, z * share);
      if (fallsTo !== null) return;
    }
    position.x += x * share;
    position.z += z * share;
    if (!stopped) return;
    x *= 1 - share;
    z *= 1 - share;
    // What goes into the surface is lost. A sweep only stops a move that goes into what it met.
    const into = x * hit.normalX + z * hit.normalZ;
    if (thrown && metBody && -into >= HEAD_ON * Math.sqrt(x * x + z * z)) return;
    x -= into * hit.normalX;
    z -= into * hit.normalZ;
    // A slide never turns back on the move, or a body in a corner would shake from side to side.
    if (x * dx + z * dz <= 0) return;
  }
}

/** Whether what is under the middle of one who hangs, or else the bottom of the room, is a fall. */
function isBesideAFall({ world, bottom }: Terrain, position: Point): boolean {
  const under = world.ground(0, position);
  return moreThanStep(position.y, under === -Infinity ? bottom : under);
}

/** What came of a try to move: it was `made`, or an `edge` or the want of `room` forbade it. */
type Try = 'made' | 'edge' | 'room';

/**
 * Slides the body by up to `dx`, `dz` and then puts it on what is under its middle there. A walk that
 * would take it off its ground over a drop is not made, nor any move to a height at which it has no
 * room: it stays where it was. A dodge or a leap carries over an edge, and may begin a fall.
 */
function tryMove(
  terrain: Terrain,
  mover: Mover,
  crowd: Crowd | null,
  dx: number,
  dz: number,
  thrown: boolean,
): Try {
  const { world } = terrain;
  const { position, radius } = mover;
  const { x, y, z } = position;
  slide(terrain, mover, crowd, dx, dz, thrown);
  if (fallsTo !== null || (position.x === x && position.z === z)) return 'made';

  const footing = footingAt(world, radius, position, y, footed);
  let refused: Try;
  if (footing === 'ground') {
    if (footed.y === y) return 'made';
    position.y = footed.y;
    // At another height other boxes are in the way, and no body may end a move in one.
    if (!world.sweep(shapeOf(radius, mover.height), position, position, hit)) return 'made';
    refused = 'room';
  } else {
    // A dodge and a leap carry over a rim that has something to fall to beside it. Where a floor just
    // ends with nothing lower, and over a drop, which `slide` leaves only where there is nothing to
    // fall to, the edge stops them as it does a walk: no body leaves the world.
    if (thrown && footing === 'hang' && isBesideAFall(terrain, position)) return 'made';
    began.x = x;
    began.z = z;
    // One who already hangs, or is over nothing at all, may go on as far from the ground as that.
    if (OFF[footing] <= OFF[footingAt(world, radius, began, y, footed)]) return 'made';
    refused = 'edge';
  }
  position.x = x;
  position.y = y;
  position.z = z;
  return refused;
}

/**
 * Moves the body by up to `dx`, `dz`, and gives the height that it falls to from where this leaves
 * it, or `null` when it keeps its feet. A move that an edge forbids is tried along x alone and along
 * z alone, the longer first: every edge runs along one of them, so that is a slide along it.
 */
export function stride(
  terrain: Terrain,
  mover: Mover,
  crowd: Crowd | null,
  dx: number,
  dz: number,
  thrown: boolean,
): number | null {
  fallsTo = null;
  if (tryMove(terrain, mover, crowd, dx, dz, thrown) !== 'edge') return fallsTo;
  // A move straight along x or z has no other part.
  if (dx === 0 || dz === 0) return fallsTo;
  const xFirst = Math.abs(dx) >= Math.abs(dz);
  if (tryMove(terrain, mover, crowd, xFirst ? dx : 0, xFirst ? 0 : dz, thrown) === 'made') {
    return fallsTo;
  }
  tryMove(terrain, mover, crowd, xFirst ? 0 : dx, xFirst ? dz : 0, thrown);
  return fallsTo;
}
