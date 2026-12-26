// The doors of a run: which of its doorways are shut, and the world that has those doors in it. A
// door is the box of its doorway, there while it is shut and gone while it is open (ADR 0011).
import type { RoomDoorway } from '@mastema/contracts';

import { copyOf } from './characters';
import { createGround } from './ground';
import type { Near } from './near';
import { createRay } from './ray';
import type { RunningSim, Sim } from './sim';
import { createSweep } from './sweep';
import type { Body, Box, IWorldQuery, Point, SweepHit } from './world-query';

/** The tick of the last change of a door that has not changed since the start: long before it. */
const LONG_AGO = -1000;

/** The doors of a run that has doorways. Only `flipDoor` changes them. */
export interface Doors {
  /** As content gives them. A door is known by the place of its doorway in this list. */
  readonly doorways: readonly RoomDoorway[];
  /** By doorway: 1 while its door is shut, 0 while it is open or there is none. Hashed. */
  readonly shut: number[];
  /** By doorway: the tick of its last change. Hashed. */
  readonly since: number[];
  /**
   * By doorway: its box while shut, and a gap otherwise. The world with doors reads it. It follows
   * `shut`, so the hash leaves it out.
   */
  readonly live: (Box | undefined)[];
}

/** The doors as content gives them, or `null` for a place without a doorway. It copies them. */
export function createDoors(given: readonly RoomDoorway[] = []): Doors | null {
  if (given.length === 0) return null;
  const doorways = copyOf(given);
  return {
    doorways,
    shut: doorways.map(({ door }) => (door === 'shut' ? 1 : 0)),
    since: doorways.map(() => LONG_AGO),
    live: doorways.map((doorway) => (doorway.door === 'shut' ? doorway : undefined)),
  };
}

/** Opens a shut door and shuts an open one, on this tick. */
export function flipDoor({ doorways, shut, since, live }: Doors, door: number, tick: number): void {
  const doorway = doorways[door];
  if (!doorway || doorway.door === 'none') {
    throw new Error(`There is no door at doorway ${String(door)}`);
  }
  const shuts = shut[door] === 0;
  shut[door] = shuts ? 1 : 0;
  since[door] = tick;
  live[door] = shuts ? doorway : undefined;
}

/** A door as the picture reads it. */
export interface DoorState {
  shut: boolean;
  /** The tick of its last change, well before 0 for one that has stood since the start. */
  since: number;
}

/** Writes how the door of a doorway stands into `out`; `null` for a doorway without a door. */
export function doorOf(
  sim: Sim,
  door: number,
  out: DoorState = { shut: false, since: 0 },
): DoorState | null {
  const { doors } = sim as RunningSim;
  const doorway = doors?.doorways[door];
  if (!doors || !doorway || doorway.door === 'none') return null;
  out.shut = doors.shut[door] === 1;
  out.since = doors.since[door] ?? LONG_AGO;
  return out;
}

/**
 * The walls of `base` and the shut doors of `live`, where a door that is open is a gap in the list.
 * `near` is the grid of the boxes of all doorways. To the last bit it is a world of the walls
 * followed by the shut doors: of two that stop a move alike, the wall counts. The one exception is a
 * body that starts inside a wall and a door at once, which no run can hold: it gets the way out of
 * the wall, for `base` does not say how deep it is.
 */
export function withDoors(
  base: IWorldQuery,
  near: Near,
  live: readonly (Box | undefined)[],
): IWorldQuery {
  const sweep = createSweep(live, near);
  const ray = createRay(live, near);
  const ground = createGround(live, near);
  /** What the doors say of a sweep, and scratch for the question whether a body starts inside. */
  const own: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
  const inside: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

  /**
   * Whether the body starts inside a door and inside no wall: a sweep of no length stops for that
   * alone. A wall that it only touches then stops it at 0 too, and is not the answer.
   */
  const onlyInADoor = (body: Body, from: Point): boolean =>
    sweep(body, from, from, inside) && !base.sweep(body, from, from, inside);

  return {
    // The cheap question first.
    lineOfSight: (from, to) => ray(from, to) === Infinity && base.lineOfSight(from, to),
    ray: (from, to) => Math.min(base.ray(from, to), ray(from, to)),
    ground: (radius, at) => Math.max(base.ground(radius, at), ground(radius, at)),
    sweep: (body, from, to, hit) => {
      const walls = base.sweep(body, from, to, hit);
      if (!sweep(body, from, to, own)) return walls;
      const wall =
        walls &&
        hit.fraction <= own.fraction &&
        !(own.fraction === 0 && hit.fraction === 0 && onlyInADoor(body, from));
      if (!wall) {
        hit.fraction = own.fraction;
        hit.normalX = own.normalX;
        hit.normalZ = own.normalZ;
      }
      return true;
    },
  };
}
