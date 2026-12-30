// Things that burn (docs/design/light.md#things-that-burn): each stands whole until it is set alight,
// by a hand (`combat/hand.ts`), by a torch that lands or by the heat of a fire (`heat.ts`), burns for
// as long as its kind says and then stands there burnt. It is as solid burnt as whole, by the boxes of
// its piece. Only this file changes a stage or a fuel; whose light is whose is `fire-lights.ts`.
import type { Burnable, LightSource } from '@mastema/contracts';

import { copyOf } from './characters';
import type { LightPlacement, RunningSim, Sim, SimRules } from './sim';
import { secondsToTicks } from './time';
import type { IWorldQuery, Point } from './world-query';

/** A thing that burns, as a new run is given it. */
export interface BurnablePlacement {
  readonly kind: Burnable;
  /** The light source of its fire, which the kind names. It burns. */
  readonly source: LightSource;
  /** Where the middle of its foot stands. */
  readonly position: Point;
  /** How far its top is over its foot, in metres: that of its piece. */
  readonly height: number;
}

export type Stage = 'whole' | 'burning' | 'burnt';

export interface Burnables {
  /** A thing is known by its place in this list. */
  readonly places: readonly BurnablePlacement[];
  /** By thing: the middle of its top, where a hand gets at it. */
  readonly tops: readonly Point[];
  /** By thing: where its flame is. */
  readonly flames: readonly Point[];
  /**
   * The places of the things in the order of where they stand. Whatever must not turn on the order in
   * which the room lists them goes by it.
   */
  readonly order: readonly number[];
  /** By thing: what can warm it, the nearest first. */
  readonly warmers: readonly (readonly Warmer[])[];
  /** By thing. Plain data, for the hash, as are all that follow but `spares` and `sources`. */
  readonly stage: Stage[];
  /** The tick of its last change; 0 while it is whole. */
  readonly since: number[];
  /** The ticks that it still burns. */
  readonly fuel: number[];
  /** The place of its light among those of the run, or -1 while it has none. */
  readonly light: number[];
  /** The id of the one who set it alight, or -1. */
  readonly by: number[];
  /** The ticks of heat in it. */
  readonly warmth: number[];
  /** The places, among the lights of the run, of the dark ones that are there to be lent to them. */
  readonly spares: readonly number[];
  /** By spare: the thing by whose flame its light stands, or -1 while it is free. */
  readonly host: number[];
  /** By spare: what its brightness and reach are times, as a share of those of one thing alone. */
  readonly swell: number[];
  /** By spare, and by the id of a kind: the source that it shines with, its own to swell. */
  readonly sources: readonly ReadonlyMap<string, LightSource>[];
  /**
   * By thing: the torch that sets it alight on this tick, for `heat.ts`; -1 between its uses, so the
   * hash leaves it out.
   */
  readonly kindlers: Int32Array;
}

/** A fire that can warm a thing: another thing while it burns, or a light while it is lit. */
export interface Warmer {
  readonly of: 'thing' | 'light';
  /** Its place among the things or among the lights. */
  readonly place: number;
}

/** Orders places of the world, so that what is equal in all else is settled by where it is. */
export const byPlace = (a: Point, b: Point): number => a.x - b.x || a.z - b.z || a.y - b.y;

/** The distance from middle to middle, seen from above, squared. */
export function apartSquared(a: Point, b: Point): number {
  const x = a.x - b.x;
  const z = a.z - b.z;
  return x * x + z * z;
}

/** Whether there is a clear line between two places: nothing solid, nor a shut door of that world. */
export const inLine = (world: IWorldQuery, a: Point, b: Point): boolean =>
  world.ray(a, b) === Infinity;

/**
 * What can warm each thing: each other thing, and each light that burns and that nobody carries, whose
 * flame is within `rise` of its own in height and in a clear line from it, no farther than `heat` seen
 * from above. The nearest comes first. It is worked out once, from the world without its doors, so a
 * shut door stops no heat.
 */
function warmersOf(
  flames: readonly Point[],
  lights: readonly LightPlacement[],
  { heat, rise }: { readonly heat: number; readonly rise: number },
  world: IWorldQuery,
): Warmer[][] {
  const fixed = lights.flatMap(({ source, position, carriedBy = null }, place) =>
    source.burns && carriedBy === null ? [{ of: 'light' as const, place, at: position }] : [],
  );
  const things = flames.map((at, place) => ({ of: 'thing' as const, place, at }));
  return flames.map((flame, thing) =>
    [...things, ...fixed]
      .filter(
        ({ of, place, at }) =>
          !(of === 'thing' && place === thing) &&
          apartSquared(at, flame) <= heat * heat &&
          Math.abs(at.y - flame.y) <= rise &&
          inLine(world, at, flame),
      )
      .sort((a, b) => apartSquared(a.at, flame) - apartSquared(b.at, flame) || byPlace(a.at, b.at))
      .map(({ of, place }) => ({ of, place })),
  );
}

/**
 * The things that burn of a new run, or `null` for one without, which hashes nothing of them. `lights`
 * are those of the run itself: the spare ones follow them. `world` is what heat goes through. It throws
 * for a thing whose light does not burn, and for a run with rules that do not have those of fire.
 */
export function createBurnables(
  given: readonly BurnablePlacement[] | undefined,
  rules: SimRules | undefined,
  lights: readonly LightPlacement[],
  world: IWorldQuery,
): Burnables | null {
  if (!given || given.length === 0) return null;
  if (rules && !rules.combat.fire) {
    throw new Error('A run with things that burn needs the rules of them');
  }
  const places = copyOf(given);
  for (const { kind, source } of places) {
    if (!source.burns) {
      throw new Error(`The light '${source.id}' of '${kind.id}' does not burn`);
    }
  }
  const raised = (by: (place: BurnablePlacement) => number): Point[] =>
    places.map((place) => {
      const { x, y, z } = place.position;
      return { x, y: y + by(place), z };
    });
  // Without rules nobody is there to set one alight.
  const fire = rules?.combat.fire;
  const spares = Math.min(fire?.lights ?? 0, places.length);
  const flames = raised(({ height, kind }) => height + kind.light.above);
  const sourceByKind = new Map(places.map(({ kind, source }) => [kind.id, source]));
  return {
    places,
    tops: raised(({ height }) => height),
    flames,
    order: places
      .map((_, thing) => thing)
      .sort((a, b) => byPlace(flames[a] as Point, flames[b] as Point)),
    warmers: fire ? warmersOf(flames, lights, fire, world) : places.map(() => []),
    stage: places.map(() => 'whole'),
    since: places.map(() => 0),
    fuel: places.map(() => 0),
    light: places.map(() => -1),
    by: places.map(() => -1),
    warmth: places.map(() => 0),
    spares: Array.from({ length: spares }, (_, spare) => lights.length + spare),
    host: Array.from({ length: spares }, () => -1),
    swell: Array.from({ length: spares }, () => 1),
    sources: Array.from(
      { length: spares },
      () => new Map([...sourceByKind].map(([kind, source]) => [kind, copyOf(source)])),
    ),
    kindlers: new Int32Array(places.length).fill(-1),
  };
}

/**
 * The spare lights of a new run, dark, to follow its own. They wait at the foot of a thing and not by
 * its flame, so that one which has been lent is never again as it was at the start.
 */
export function spareLights(burnables: Burnables | null): LightPlacement[] {
  if (!burnables) return [];
  // By the thing that comes first by where it stands, so that the order of the list moves none.
  const [at = 0] = burnables.order;
  const first = burnables.places[at];
  return burnables.spares.flatMap((): LightPlacement[] =>
    first ? [{ source: first.source, position: first.position, lit: false }] : [],
  );
}

/** Sets a whole thing alight on this tick. Its light is lent to it at the end of the tick. */
export function ignite(sim: RunningSim, thing: number, by: number): void {
  const { burnables, tick } = sim;
  const found = burnables?.places[thing];
  if (!burnables || !found || burnables.stage[thing] !== 'whole') {
    throw new Error(`There is no whole thing ${String(thing)} to set alight`);
  }
  burnables.stage[thing] = 'burning';
  burnables.since[thing] = tick;
  burnables.fuel[thing] = secondsToTicks(found.kind.lasts);
  burnables.by[thing] = by;
}

/**
 * Takes a tick of fuel from what burns, but from what has just caught, and makes burnt what has none
 * left. Its light is let go of; what becomes of that light is for `stepFireLights`.
 */
export function stepBurnables(sim: RunningSim): void {
  const { burnables, tick } = sim;
  if (!burnables) return;
  const { stage, since, fuel, light } = burnables;
  for (let thing = 0; thing < stage.length; thing += 1) {
    if (stage[thing] !== 'burning' || since[thing] === tick) continue;
    fuel[thing] = (fuel[thing] ?? 0) - 1;
    if ((fuel[thing] ?? 0) > 0) continue;
    stage[thing] = 'burnt';
    since[thing] = tick;
    light[thing] = -1;
  }
}

/** A thing that burns as the picture reads it. */
export interface BurnableState {
  /** The id of its kind. */
  kind: string;
  /** Where its flame is. */
  flame: Point;
  stage: Stage;
  /** The tick of its last change; 0 while it is whole. */
  since: number;
  /** The ticks that it still burns. */
  fuel: number;
  /** The place of its light among those of the run, which others may share, or -1 without one. */
  light: number;
  /**
   * The heat in it, as a share of what sets it alight: of a whole one, how near it is to catching, and
   * of a burning one, what it caught with, 0 by a hand or a torch. 0 once it is burnt.
   */
  warmth: number;
}

/** Writes how a thing that burns stands into `out`; `null` where there is no such one. */
export function burnableOf(
  sim: Sim,
  thing: number,
  out: BurnableState = {
    kind: '',
    flame: { x: 0, y: 0, z: 0 },
    stage: 'whole',
    since: 0,
    fuel: 0,
    light: -1,
    warmth: 0,
  },
): BurnableState | null {
  const { burnables } = sim as RunningSim;
  const stage = burnables?.stage[thing];
  const flame = burnables?.flames[thing];
  if (!burnables || !stage || !flame) return null;
  out.kind = burnables.places[thing]?.kind.id ?? '';
  out.flame = flame;
  out.stage = stage;
  out.since = burnables.since[thing] ?? 0;
  out.fuel = burnables.fuel[thing] ?? 0;
  out.light = burnables.light[thing] ?? -1;
  const warms = burnables.places[thing]?.kind.warms ?? 0;
  const warmth = stage === 'burnt' ? 0 : (burnables.warmth[thing] ?? 0);
  out.warmth = warmth > 0 ? warmth / secondsToTicks(warms) : 0;
  return out;
}
