// The webs over things (docs/design/combat.md#webs-over-things): each hangs over a treasure or an
// unlit light until a hand cuts or burns it (`combat/hand.ts`) or a blow fells it (`webs.ts`). It has
// no box: it stops no body, arrow, sight, light or sound. Only `bareThing` changes one.
import type { RoomTreasure, RoomWeb } from '@mastema/contracts';

import { copyOf } from './characters';
import { FLOOR_WIDTH, groundAt } from './floor';
import type { LightPlacement, RunningSim, Sim } from './sim';
import { handleOnFloor } from './treasures';
import type { Box, IWorldQuery, Point } from './world-query';

/** The tick of the last change of a web that has not changed since the start: long before it. */
const LONG_AGO = -1000;

export interface Webbed {
  /** As content gives them. A web is known by its place in this list. */
  readonly places: readonly RoomWeb[];
  /** By web: 1 while it is whole, 0 once it is gone. Plain data, for the hash. */
  readonly whole: number[];
  /** By web: the tick of its last change. Hashed. */
  readonly since: number[];
  /** By web: 1 for one that fire took. Hashed. */
  readonly burned: number[];
  /** By treasure, and by light: its web, or -1 for none. */
  readonly overTreasure: readonly number[];
  readonly overLight: readonly number[];
  /**
   * By web: the floor under it, by which a blow reaches it: the place of its treasure, or the floor
   * on which what holds its light stands.
   */
  readonly floor: readonly number[];
}

/**
 * The webs of a new run, or `null` for one without, which hashes nothing of them. It throws for one
 * that hangs over nothing, over a light that is lit, carried or cannot be kindled, and for two over
 * one thing. Without a floor among the boxes, as in a bare test, the floor under a light is what the
 * world has under it.
 */
export function createWebbed(
  given: readonly RoomWeb[] | undefined,
  treasures: readonly RoomTreasure[] = [],
  lights: readonly LightPlacement[],
  world: IWorldQuery,
  boxes: readonly Box[] = [],
): Webbed | null {
  if (!given || given.length === 0) return null;
  const places = copyOf(given);
  const overTreasure = treasures.map(() => -1);
  const overLight = lights.map(() => -1);
  const floor = places.map(({ over, thing }, web) => {
    const of = over === 'treasure' ? overTreasure : overLight;
    const fail = (what: string): never => {
      throw new Error(`The web ${String(web)} hangs over ${what}`);
    };
    if (of[thing] !== -1) {
      return fail(`${over} ${String(thing)}, which there is not, or which has one`);
    }
    of[thing] = web;
    const treasure = over === 'treasure' ? treasures[thing] : undefined;
    if (treasure) return treasure.position.y;
    const light = lights[thing];
    if (!light) return fail('nothing');
    const { source, position, lit = true, carriedBy = null } = light;
    if (lit || carriedBy !== null || !source.kindle) {
      return fail(`light ${String(thing)}, which is lit, carried or cannot be kindled`);
    }
    return groundAt(boxes, position, FLOOR_WIDTH) ?? world.ground(0, position);
  });
  return {
    places,
    whole: places.map(() => 1),
    since: places.map(() => LONG_AGO),
    burned: places.map(() => 0),
    overTreasure,
    overLight,
    floor,
  };
}

/** The whole web over the thing at this place among the treasures or the lights, or -1 for none. */
export function webOver(webbed: Webbed | null, over: RoomWeb['over'], thing: number): number {
  if (!webbed) return -1;
  const web = (over === 'treasure' ? webbed.overTreasure : webbed.overLight)[thing] ?? -1;
  return webbed.whole[web] === 1 ? web : -1;
}

/** Whether the web over this thing went on this very tick. */
export function isJustBared(
  webbed: Webbed | null,
  over: RoomWeb['over'],
  thing: number,
  tick: number,
): boolean {
  if (!webbed) return false;
  const web = (over === 'treasure' ? webbed.overTreasure : webbed.overLight)[thing] ?? -1;
  return webbed.since[web] === tick;
}

/**
 * Writes into `out` where a hand and a blow get at a web: where they would at the thing under it.
 * `null` where there is no such web.
 */
export function handleOfWeb(
  { webbed, treasures, lights }: RunningSim,
  web: number,
  out: { x: number; y: number; z: number },
): Point | null {
  const found = webbed?.places[web];
  if (!found) return null;
  if (found.over === 'treasure') {
    const treasure = treasures?.places[found.thing];
    return treasure ? handleOnFloor(treasure, out) : null;
  }
  const light = lights[found.thing];
  if (!light) return null;
  const { x, y, z } = light.position;
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

/** Takes a whole web away, on this tick, by a blade or by fire. */
export function bareThing(
  { whole, since, burned }: Webbed,
  web: number,
  tick: number,
  byFire: boolean,
): void {
  if (whole[web] !== 1) throw new Error(`There is no whole web ${String(web)}`);
  whole[web] = 0;
  since[web] = tick;
  burned[web] = byFire ? 1 : 0;
}

/** A web over a thing as the picture reads it. */
export interface WebState {
  whole: boolean;
  /** Whether fire took it. */
  burned: boolean;
  /** The tick of its last change, well before 0 for one that has stood since the start. */
  since: number;
}

/** Writes how a web over a thing stands into `out`; `null` where there is no such one. */
export function webOf(
  sim: Sim,
  web: number,
  out: WebState = { whole: false, burned: false, since: 0 },
): WebState | null {
  const { webbed } = sim as RunningSim;
  if (webbed?.places[web] === undefined) return null;
  out.whole = webbed.whole[web] === 1;
  out.burned = webbed.burned[web] === 1;
  out.since = webbed.since[web] ?? LONG_AGO;
  return out;
}
