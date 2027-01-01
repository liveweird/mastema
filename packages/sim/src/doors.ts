// The doors of a run: which of its doorways are shut, the world that has those doors in it, where a
// hand works one and what keeps one from shutting. A door is the box of its doorway, there while it
// is shut and gone while it is open (ADR 0011). A web is a door that starts shut and, once cut or
// burnt, never shuts again. A wooden door that burns through is open for good (`door-fire.ts`).
import type { RoomArea, RoomDoorway } from '@mastema/contracts';

import { leftBy, torchOf } from './carried';
import { copyOf, ofCharacter } from './characters';
import { holdsOil } from './flasks';
import { createGround } from './ground';
import { sweptShape } from './movement';
import { createNear, type Near } from './near';
import { createRay, entersAt } from './ray';
import type { RunningSim, Sim } from './sim';
import { createSound, type Sound } from './sound';
import { createSweep } from './sweep';
import {
  type Body,
  type Box,
  CLEARANCE,
  type DoorQuery,
  type IWorldQuery,
  type Point,
  type SweepHit,
} from './world-query';

/** The tick of the last change of a door that has not changed since the start: long before it. */
const LONG_AGO = -1000;

/**
 * The doors of a run that has doorways. Only `flipDoor` changes how they are, and only `believeDoor`
 * what one takes them to be.
 */
export interface Doors {
  /** As content gives them. A door is known by the place of its doorway in this list. */
  readonly doorways: readonly RoomDoorway[];
  /** Whether one of them has a web: without one no blow looks for any. */
  readonly webs: boolean;
  /**
   * By doorway: 1 while its door is shut or its web whole, 0 while it is open or cut, or there is
   * none. Hashed.
   */
  readonly shut: number[];
  /** By doorway: the tick of its last change. Hashed. */
  readonly since: number[];
  /** By doorway: 1 for a door or a web that fire took. Hashed where there can be one. */
  readonly burned: number[];
  /**
   * By doorway: the place of its door among the things that burn, or -1. It follows from the setup,
   * so the hash leaves it out.
   */
  readonly things: number[];
  /**
   * By doorway: its box while shut, and a gap otherwise. The world with doors reads it. It follows
   * `shut`, so the hash leaves it out.
   */
  readonly live: (Box | undefined)[];
  /**
   * By doorway: its box while it stops light, which is `live` without what burns. It follows `shut`
   * and the stages of the things, so the hash leaves it out.
   */
  readonly opaque: (Box | undefined)[];
  /** By character, then by doorway: 1 while that one takes the door to be shut. Hashed. */
  readonly known: readonly number[][];
  /** As `live`, but of each character and by what it takes to be so: its brain's world reads it. */
  readonly believed: readonly (Box | undefined)[][];
  /**
   * The near grid of all doorways, for a hand that looks for a door. The world with doors has one of
   * its own, so that neither writes over what the other found.
   */
  readonly near: Near;
  /** By doorway: the sweep of its box alone, for what is in its way. */
  readonly alone: readonly IWorldQuery['sweep'][];
  /** The ways of sound. Its table follows `shut` too, so the hash leaves it out. */
  readonly sound: Sound;
}

/** Whether the door of this doorway is there at the start: a shut one, and a web. */
const startsShut = ({ door }: RoomDoorway): boolean => door === 'shut' || door === 'web';

/**
 * The doors as content gives them, or `null` for a place without a doorway. It copies them, and the
 * areas, which with the muffle of a shut door say how sound goes. Each of the `characters` takes
 * every door to be as it is at the start.
 */
export function createDoors(
  given: readonly RoomDoorway[] = [],
  areas: readonly RoomArea[] = [],
  muffles = 0,
  characters = 0,
): Doors | null {
  if (given.length === 0) return null;
  const doorways = copyOf(given);
  const shut = doorways.map((doorway) => (startsShut(doorway) ? 1 : 0));
  const sound = createSound(copyOf(areas), doorways, muffles);
  sound.work(shut);
  const live = doorways.map((doorway) => (startsShut(doorway) ? doorway : undefined));
  return {
    doorways,
    webs: doorways.some(({ door }) => door === 'web'),
    shut,
    since: doorways.map(() => LONG_AGO),
    burned: doorways.map(() => 0),
    things: doorways.map(() => -1),
    live,
    opaque: [...live],
    known: Array.from({ length: characters }, () => [...shut]),
    believed: Array.from({ length: characters }, () => [...live]),
    near: createNear(doorways),
    alone: doorways.map((doorway) => createSweep([doorway])),
    sound,
  };
}

/**
 * Opens a shut door and shuts an open one, on this tick. A web it cuts, and only once, and a door
 * that has burnt through it never touches again.
 */
export function flipDoor(
  { doorways, shut, since, burned, live, opaque, sound }: Doors,
  door: number,
  tick: number,
): void {
  const doorway = doorways[door];
  if (!doorway || doorway.door === 'none') {
    throw new Error(`There is no door at doorway ${String(door)}`);
  }
  const shuts = shut[door] === 0;
  if (shuts && doorway.door === 'web') {
    throw new Error(`The web at doorway ${String(door)} is cut and cannot close again`);
  }
  if (burned[door] === 1 && doorway.door !== 'web') {
    throw new Error(`The door at doorway ${String(door)} is burnt through`);
  }
  shut[door] = shuts ? 1 : 0;
  since[door] = tick;
  live[door] = shuts ? doorway : undefined;
  opaque[door] = live[door];
  sound.work(shut);
}

/** Lets a character take a door to be as it is now. Only its senses say when. */
export function believeDoor(
  { shut, live, known, believed }: Doors,
  character: number,
  door: number,
): void {
  const takes = known[character];
  const boxes = believed[character];
  if (!takes || !boxes) return;
  takes[door] = shut[door] ?? 0;
  boxes[door] = live[door];
}

/** Whether a place is clear of a door on the side of `from`, so that no way to it leads through. */
function isShortOf({ centre, size }: Box, from: Point, to: Point): boolean {
  const thin = size.x < size.z ? 'x' : 'z';
  const side = from[thin] < centre[thin] ? -1 : 1;
  return (to[thin] - centre[thin]) * side > size[thin] / 2;
}

/**
 * What a brain is told of the doors that it takes to be shut, among the walls of `walls`. `near` is
 * the grid of the boxes of all doorways.
 */
export function createDoorQuery(
  { doorways, alone }: Doors,
  walls: IWorldQuery,
  near: Near,
  believed: readonly (Box | undefined)[],
): DoorQuery {
  const door: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
  const wall: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
  return {
    before: (body, from, to, onward) => {
      let first = -1;
      let fraction = Infinity;
      const count = near.find(from, to, body.radius);
      for (let at = 0; at < count; at += 1) {
        const place = near.found[at] ?? 0;
        if (!believed[place] || !alone[place]?.(body, from, to, door)) continue;
        // Of two met alike the lower place, for the grid gives them in no order.
        if (door.fraction > fraction || (door.fraction === fraction && place > first)) continue;
        first = place;
        fraction = door.fraction;
      }
      const doorway = doorways[first];
      if (!doorway || (!onward && isShortOf(doorway, from, to))) return -1;
      // The wall on a tie, as in the world with doors.
      return walls.sweep(body, from, to, wall) && wall.fraction <= fraction ? -1 : first;
    },
    handle: (place, from, eye, out) => {
      const doorway = doorways[place];
      if (doorway) handleOf(doorway, from, eye, out);
    },
  };
}

/**
 * Writes where a hand gets at the face of a box, for one who stands at `from` with its eyes `eye`
 * above its feet: 1 cm off the face of its thin side that is towards him, at the height of his eyes
 * and no higher or lower than the box. The place along its long side is the caller's to write, and
 * its axis is returned.
 */
export function onFace(
  { centre, size }: Box,
  from: Point,
  eye: number,
  out: { x: number; y: number; z: number },
): 'x' | 'z' {
  const thin = size.x < size.z ? 'x' : 'z';
  const side = from[thin] < centre[thin] ? -1 : 1;
  out[thin] = centre[thin] + side * (size[thin] / 2 + CLEARANCE);
  out.y = Math.min(centre.y + size.y / 2, Math.max(centre.y - size.y / 2, from.y + eye));
  return thin === 'x' ? 'z' : 'x';
}

/** Where a hand works the door of this box: on its face, in the middle of its long side. */
export function handleOf(
  box: Box,
  from: Point,
  eye: number,
  out: { x: number; y: number; z: number },
): void {
  const long = onFace(box, from, eye, out);
  out[long] = box.centre[long];
}

/**
 * Writes where the face of a box on the side of `place` is nearest to it, 1 cm off it and no higher
 * or lower than the box.
 */
export function faceTowards(
  box: Box,
  place: Point,
  out: { x: number; y: number; z: number },
): void {
  const long = onFace(box, place, 0, out);
  const half = box.size[long] / 2;
  out[long] = Math.min(box.centre[long] + half, Math.max(box.centre[long] - half, place[long]));
}

/** Whether a place is in the box of a door or on it, seen from above. */
export const isInDoor = ({ centre, size }: Box, { x, z }: Point): boolean =>
  Math.abs(x - centre.x) <= size.x / 2 + CLEARANCE &&
  Math.abs(z - centre.z) <= size.z / 2 + CLEARANCE;

// Scratch, made once so that a tick allocates nothing.
const feet = { x: 0, y: 0, z: 0 };
const met: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

/** Whether a straight way goes into the box; one of no length, whether its place is inside. */
const goesInto = (box: Box, from: Point, to: Point): boolean =>
  entersAt(from, to, box) !== Infinity;

/**
 * Whether a torch that nobody carries lies in the box or flies through it. One that left a hand on
 * this tick does not count yet (`leftBy`): the hand asks again when it is done.
 */
function holdsALight(sim: RunningSim, box: Box): boolean {
  return sim.lights.some(({ carriedBy, thrown, position }, place) => {
    if (carriedBy !== null || leftBy(sim, place) !== undefined) return false;
    // One that is lent is no torch, and goes out wherever he who burned stood last.
    if (sim.flames?.spares.includes(place)) return false;
    if (!thrown) return goesInto(box, position, position);
    return goesInto(box, thrown.from, thrown.stop) || goesInto(box, thrown.stop, thrown.to);
  });
}

/**
 * Whether something keeps the door of a doorway from shutting: a living body that its box would
 * leave no room, or a torch or oil that lies in it or flies through it, unless it left a hand on this
 * very tick. One who falls counts with all the
 * way that it has still to go down, or it would land inside the door; and for the torch in its hand
 * even when it has died in the air. The other dead and arrows do not hold a door.
 */
export function inTheWay(sim: RunningSim, door: number): boolean {
  const doorway = sim.doors?.doorways[door];
  const sweep = sim.doors?.alone[door];
  if (!doorway || !sweep) return false;
  for (const character of sim.characters) {
    const { action, fall } = ofCharacter(sim.combat, character.id);
    const falls = action === 'fall';
    if (character.dead && !(falls && torchOf(sim, character.id))) continue;
    // What `hasRoom` asks, of this one box.
    const shape = sweptShape(character);
    const { x, y, z } = character.position;
    feet.x = x;
    feet.y = falls ? fall.onto : y;
    feet.z = z;
    shape.height += y - feet.y;
    if (sweep(shape, feet, feet, met)) return true;
  }
  return holdsALight(sim, doorway) || holdsOil(sim, doorway);
}

/** A door as the picture reads it. */
export interface DoorState {
  /** Of a web: whether it is whole. */
  shut: boolean;
  /** Whether it is a web. */
  web: boolean;
  /** Of a door or a web that is gone: whether fire took it. */
  burned: boolean;
  /** The place of its door among the things that burn, or -1. */
  thing: number;
  /** The tick of its last change, well before 0 for one that has stood since the start. */
  since: number;
}

/** Writes how the door of a doorway stands into `out`; `null` for a doorway without a door. */
export function doorOf(
  sim: Sim,
  door: number,
  out: DoorState = { shut: false, since: 0, web: false, burned: false, thing: -1 },
): DoorState | null {
  const { doors } = sim as RunningSim;
  const doorway = doors?.doorways[door];
  if (!doors || !doorway || doorway.door === 'none') return null;
  out.shut = doors.shut[door] === 1;
  out.since = doors.since[door] ?? LONG_AGO;
  out.web = doorway.door === 'web';
  out.burned = doors.burned[door] === 1;
  out.thing = doors.things[door] ?? -1;
  return out;
}

/**
 * The walls of `base` and the shut doors of `live`, where a door that is open is a gap in the list.
 * `near` is the grid of the boxes of all doorways. To the last bit it is a world of the walls
 * followed by the shut doors: of two that stop a move alike, the wall counts. The one exception is a
 * body that starts inside a wall and a door at once, which no run can hold: it gets the way out of
 * the wall, for `base` does not say how deep it is. Given `sound`, it tells the way of a sound too.
 */
export function withDoors(
  base: IWorldQuery,
  near: Near,
  live: readonly (Box | undefined)[],
  sound?: Sound,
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
    ...(sound && { sound: sound.way }),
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
