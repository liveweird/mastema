// A door on the way of a brain (default 21 of docs/milestones/m4-doors.md). Its routes lead through
// every doorway. Where one that it believes shut is on the leg that it walks, it goes to the handle,
// stands there and asks its hand, as for anything else. docs/design/ai.md says the same in words.
import { unitOf } from '../angles';
import { inHand } from '../combat/reach';
import type { Orders } from './decide';
import { entersFelt } from './felt';
import type { Mind } from './mind';
import type { View } from './view';

/** How far ahead on its leg it looks for a door, in metres. */
const AHEAD = 3;

// Scratch, made once so that a tick allocates nothing.
const end = { x: 0, y: 0, z: 0 };
const handle = { x: 0, y: 0, z: 0 };
const eyes = { x: 0, y: 0, z: 0 };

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
  const { doors, own, tick, lore, world } = view;
  if (!doors) return false;
  const ahead = Math.min(length, AHEAD);
  end.x = own.position.x + x * ahead;
  end.y = own.position.y;
  end.z = own.position.z + z * ahead;
  const door = doors.before(own, own.position, end, onward);
  if (door < 0) return false;
  doors.handle(door, own.position, own.eyes, handle);
  out.aims = true;
  out.aim.x = handle.x;
  out.aim.z = handle.z;
  eyes.x = own.position.x;
  eyes.y = own.position.y + own.eyes;
  eyes.z = own.position.z;
  if (inHand(own.position, own.facing, handle, lore.hand) && world.lineOfSight(eyes, handle)) {
    // It stands while its hand works.
    if (own.ready && tick > mind.bentAt + lore.door) {
      out.interact = true;
      mind.bentAt = tick;
    }
    return true;
  }
  // Straight at it: to go round would take the door for a wall.
  unitOf(handle.x - own.position.x, handle.z - own.position.z, out.move);
  if (waitsBefore(view, out.move)) {
    out.move.x = 0;
    out.move.z = 0;
  }
  return true;
}
