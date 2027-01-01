// A door on the way of a brain (default 21 of docs/milestones/m4-doors.md). Its routes lead through
// every doorway. Where one that it believes shut is on the leg that it walks, it goes to the handle,
// stands there and asks its hand, as for anything else. One that burns, as far as it knows, it only
// comes up to, and waits. docs/design/ai.md says the same in words.
import { unitOf } from '../angles';
import { inHand } from '../combat/reach';
import type { Orders } from './decide';
import { apartSquared, doorFire, entersFelt, isUpToDoor, leftToDoor, recallsAny } from './felt';
import type { Mind } from './mind';
import { firesHold, isFireAhead, steer } from './steer';
import type { View } from './view';

/** How far ahead on its leg it looks for a door, in metres. */
const AHEAD = 3;

// Scratch, made once so that a tick allocates nothing.
const end = { x: 0, y: 0, z: 0 };
const handle = { x: 0, y: 0, z: 0 };
const eyes = { x: 0, y: 0, z: 0 };
const toHandle = { x: 0, z: 0 };

/**
 * The door that it believes shut on the leg of `length` metres along the unit vector `x`, `z`, no
 * farther than `most`, or -1. Writes where its handle is into `handle`.
 */
function doorOn(
  view: View,
  x: number,
  z: number,
  length: number,
  onward: boolean,
  most: number,
): number {
  const { doors, own } = view;
  if (!doors) return -1;
  const ahead = Math.min(length, most);
  end.x = own.position.x + x * ahead;
  end.y = own.position.y;
  end.z = own.position.z + z * ahead;
  const door = doors.before(own, own.position, end, onward);
  if (door >= 0) doors.handle(door, own.position, own.eyes, handle);
  return door;
}

/**
 * The fire of the door on its leg, where that door burns as far as it knows, or `null`. It looks for
 * one farther by what its brain keeps off a fire, or the fire would turn it aside before it saw the
 * door behind.
 */
function burningOn(view: View, x: number, z: number, length: number, onward: boolean) {
  if (!recallsAny(view)) return null;
  const most = AHEAD + view.lore.fearsFire.keeps;
  if (doorOn(view, x, z, length, onward, most) < 0) return null;
  return doorFire(view, handle);
}

/** Writes into `out` the unit vector from its body to the handle. */
function towardsHandle({ own }: View, out: { x: number; z: number }): void {
  unitOf(handle.x - own.position.x, handle.z - own.position.z, out);
}

/**
 * Whether its way leads through a door that burns, as far as it knows, and then whether it is held: it
 * has come up to it and waits, or another fire holds it short of it. `null` with no such door. The
 * door's own fire holds it nowhere else on that leg. Writes into `view.atDoor` whether it waits, and
 * where the handle is.
 */
export function heldByDoor(
  view: View,
  veer: number,
  x: number,
  z: number,
  length: number,
  onward: boolean,
): boolean | null {
  const fire = burningOn(view, x, z, length, onward);
  if (!fire) return null;
  view.atDoor.waits = isUpToDoor(view, fire);
  view.atDoor.x = handle.x;
  view.atDoor.z = handle.z;
  if (view.atDoor.waits) return true;
  towardsHandle(view, toHandle);
  // Only as far as the door's own fire lets it, so that no other part of that way is that fire's.
  return firesHold(view, veer, toHandle.x, toHandle.z, leftToDoor(view, fire));
}

/**
 * Goes on towards the handle of a door that burns, no farther than the door's own fire lets it. Near, it
 * goes straight, for to go round would take the door for a wall. Far off, and with another fire in that
 * way, it steers: round a friend who waits there, and by that fire as by any.
 */
function comeUp(
  view: View,
  mind: Mind,
  fire: NonNullable<ReturnType<typeof doorFire>>,
  out: Orders['move'],
): void {
  const left = leftToDoor(view, fire);
  towardsHandle(view, out);
  const near = apartSquared(view.own.position, fire) <= AHEAD * AHEAD;
  if (near && !isFireAhead(view, out.x, out.z, left)) return;
  // The place at the end is not its own alone: a friend who stands there is walked round.
  steer(view, mind, out.x, out.z, left, out, false);
}

/**
 * Whether it does not take the next step of its walk to a handle, but waits where it is, looking at
 * the handle: the step would take it into a fire that it keeps out of.
 */
function waitsBefore(view: View, { x, z }: Readonly<{ x: number; z: number }>): boolean {
  return entersFelt(view, x, z, view.own.radius);
}

/**
 * Sees to a door on the leg of `length` metres along the unit vector `x`, `z`, and writes what it
 * wants into `out`. Returns whether there is one. The way goes `onward` where the leg ends at a
 * waypoint, and not at the place that it is for.
 */
export function openDoor(
  view: View,
  mind: Mind,
  x: number,
  z: number,
  length: number,
  onward: boolean,
  out: Orders,
): boolean {
  const { own, tick, lore, world } = view;
  const fire = burningOn(view, x, z, length, onward);
  if (!fire && doorOn(view, x, z, length, onward, AHEAD) < 0) return false;
  out.aims = true;
  out.aim.x = handle.x;
  out.aim.z = handle.z;
  eyes.x = own.position.x;
  eyes.y = own.position.y + own.eyes;
  eyes.z = own.position.z;
  // One that burns as far as it knows it only comes up to.
  if (fire) {
    if (!isUpToDoor(view, fire)) comeUp(view, mind, fire, out.move);
    return true;
  }
  if (inHand(own.position, own.facing, handle, lore.hand) && world.lineOfSight(eyes, handle)) {
    // It stands while its hand works.
    if (own.ready && tick > mind.bentAt + lore.door) {
      out.interact = true;
      mind.bentAt = tick;
    }
    return true;
  }
  // Straight at it: to go round would take the door for a wall.
  towardsHandle(view, out.move);
  if (waitsBefore(view, out.move)) {
    out.move.x = 0;
    out.move.z = 0;
  }
  return true;
}
