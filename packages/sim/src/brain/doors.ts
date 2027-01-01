// A door on the way of a brain (default 21 of docs/milestones/m4-doors.md). Its routes lead through
// every doorway. Where one that it believes shut is on the leg that it walks, it goes to the handle,
// stands there and asks its hand, as for anything else. One that burns, as far as it knows, it only
// comes up to, and waits. docs/design/ai.md says the same in words.
import { unitOf } from '../angles';
import { inHand } from '../combat/reach';
import type { Orders } from './decide';
import { doorFire, entersFelt, isUpToDoor, recallsAny } from './felt';
import type { Mind } from './mind';
import type { View } from './view';

/** How far ahead on its leg it looks for a door, in metres. */
const AHEAD = 3;

// Scratch, made once so that a tick allocates nothing.
const end = { x: 0, y: 0, z: 0 };
const handle = { x: 0, y: 0, z: 0 };
const eyes = { x: 0, y: 0, z: 0 };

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

/**
 * Whether the door on its leg burns, as far as it knows: then no other rule of a fire holds it on that
 * leg. Writes into `view.atDoor` whether it has come up to it and waits, and where the handle is.
 */
export function meetsBurningDoor(
  view: View,
  x: number,
  z: number,
  length: number,
  onward: boolean,
): boolean {
  const fire = burningOn(view, x, z, length, onward);
  if (!fire) return false;
  view.atDoor.waits = isUpToDoor(view, fire);
  view.atDoor.x = handle.x;
  view.atDoor.z = handle.z;
  return true;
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
  if (
    !fire &&
    inHand(own.position, own.facing, handle, lore.hand) &&
    world.lineOfSight(eyes, handle)
  ) {
    // It stands while its hand works.
    if (own.ready && tick > mind.bentAt + lore.door) {
      out.interact = true;
      mind.bentAt = tick;
    }
    return true;
  }
  // One that burns as far as it knows it only comes up to.
  if (fire && isUpToDoor(view, fire)) return true;
  // Straight at it: to go round would take the door for a wall.
  unitOf(handle.x - own.position.x, handle.z - own.position.z, out.move);
  // To the rim of the door's own fire it goes by the rule above.
  if (!fire && waitsBefore(view, out.move)) {
    out.move.x = 0;
    out.move.z = 0;
  }
  return true;
}
