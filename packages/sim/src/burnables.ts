// Things that burn (docs/design/light.md#things-that-burn): each stands whole until it is set alight,
// by a hand (`combat/hand.ts`), by a torch that lands or by the heat of a fire (`heat.ts`), burns for
// as long in all as its kind says and then stands there burnt. A skill that quenches
// (`combat/quench.ts`) has it whole again with the fuel that is left. It is as solid burnt as whole,
// by the boxes of its piece. Only this file changes a stage or a fuel; whose light is whose is
// `fire-lights.ts`.
import type { Burnable, LightSource } from '@mastema/contracts';

import { copyOf } from './characters';
import { byPlace } from './flames';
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
  /** Half as wide as its piece is, in metres, from the middle of its foot. */
  readonly radius: number;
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
  /** By thing. Plain data, for the hash, as are all that follow but `kindlers`. */
  readonly stage: Stage[];
  /** The tick of its last change; 0 while it has had none. */
  readonly since: number[];
  /** The ticks that it still burns, or would if it were set alight. It only falls. */
  readonly fuel: number[];
  /** The place of its light among those of the run, or -1 while it has none. */
  readonly light: number[];
  /** The id of the one who set it alight, or -1. */
  readonly by: number[];
  /** The ticks of heat in it. */
  readonly warmth: number[];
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
 * are those of the run itself, without the spare ones. `world` is what heat goes through. It throws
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
  const flames = raised(({ height, kind }) => height + kind.light.above);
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
    fuel: places.map(({ kind }) => secondsToTicks(kind.lasts)),
    light: places.map(() => -1),
    by: places.map(() => -1),
    warmth: places.map(() => 0),
    kindlers: new Int32Array(places.length).fill(-1),
  };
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
  burnables.by[thing] = by;
}

/**
 * Puts out a thing that burns: it stands whole from this tick, with none of its heat, and with the
 * fuel that is left. The tick on which it caught took none, so one that has burnt since pays for it
 * now, or it would burn a tick longer each time. With nothing left it is burnt. Its light is let go
 * of, as by `stepBurnables`. One that does not burn stays as it is.
 */
export function putOut(sim: RunningSim, thing: number): void {
  const { burnables, tick } = sim;
  if (burnables?.stage[thing] !== 'burning') return;
  const { stage, since, fuel, light, by, warmth } = burnables;
  if (since[thing] !== tick) fuel[thing] = (fuel[thing] ?? 0) - 1;
  stage[thing] = (fuel[thing] ?? 0) > 0 ? 'whole' : 'burnt';
  since[thing] = tick;
  light[thing] = -1;
  by[thing] = -1;
  warmth[thing] = 0;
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
  /** The tick of its last change; 0 while it has had none. */
  since: number;
  /** The ticks that it still burns, or would if it were set alight. */
  fuel: number;
  /** The ticks that it has burnt in all, by which it is charred. */
  burned: number;
  /** The place of its light among those of the run, which others may share, or -1 without one. */
  light: number;
  /**
   * The heat in it, as a share of what sets it alight: of a whole one, how near it is to catching, and
   * of a burning one, what it caught with, 0 by a hand or a torch. 0 once it is burnt.
   */
  warmth: number;
  /**
   * With heat in it, where the flame is from whose side it warms, or while it cools did; `null`
   * without heat. A fire that starts later does not take its place. For the picture: no rule goes by
   * it.
   */
  from: Point | null;
}

/** The ticks that a thing has burnt in all. */
const burnedOf = ({ places, fuel }: Burnables, place: number): number =>
  secondsToTicks(places[place]?.kind.lasts ?? 0) - (fuel[place] ?? 0);

/**
 * The tick on which a thing caught, or `Infinity` for one that has never burnt. Of one that is burnt
 * or was put out it is reckoned from the ticks that it has burnt in all. So after it has been lit
 * again, the side from which its neighbour chars may be that of another flame.
 */
function caughtOn(burnables: Burnables, place: number): number {
  const at = burnables.since[place] ?? 0;
  if (burnables.stage[place] === 'burning') return at;
  const burned = burnedOf(burnables, place);
  return burned > 0 ? at - burned : Infinity;
}

/**
 * The flame from whose side a thing with heat in it warms, or did. A lit light that burns comes before
 * all. Then the thing that has burnt the longest, of those that are still in flames and of those that
 * were when the oldest of these caught, so that one that goes out keeps the side while another warms
 * on. While none burns: a light that is out, and else the oldest of those that were in flames when the
 * last to go out caught. For a thing that burns itself only what caught before it counts.
 */
function flameOver(sim: RunningSim, burnables: Burnables, thing: number): Point | null {
  const { stage, since, flames, warmers } = burnables;
  const before = stage[thing] === 'burning' ? (since[thing] ?? 0) : Infinity;
  const all = warmers[thing] ?? [];
  let out: Point | null = null;
  let oldest = Infinity;
  let gone = -Infinity;
  let caughtOfGone = Infinity;
  for (let at = 0; at < all.length; at += 1) {
    const { of, place } = all[at] as Warmer;
    if (of === 'light') {
      const light = sim.lights[place];
      if (light?.lit) return light.position;
      out ??= light?.position ?? null;
      continue;
    }
    const caught = caughtOn(burnables, place);
    if (caught >= before) continue;
    if (stage[place] === 'burning') oldest = Math.min(oldest, caught);
    else if ((since[place] ?? 0) > gone) {
      gone = since[place] ?? 0;
      caughtOfGone = caught;
    }
  }
  if (oldest === Infinity && out) return out;
  const from = oldest === Infinity ? caughtOfGone : oldest;
  let found: Point | null = null;
  let first = Infinity;
  for (let at = 0; at < all.length; at += 1) {
    const { of, place } = all[at] as Warmer;
    if (of === 'light') continue;
    const caught = caughtOn(burnables, place);
    // Of two that caught together the nearer, which is listed first.
    if (caught >= before || caught >= first) continue;
    if (stage[place] !== 'burning' && (since[place] ?? 0) <= from) continue;
    found = flames[place] ?? null;
    first = caught;
  }
  return found;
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
    burned: 0,
    light: -1,
    warmth: 0,
    from: null,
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
  out.burned = burnedOf(burnables, thing);
  out.light = burnables.light[thing] ?? -1;
  const warms = burnables.places[thing]?.kind.warms ?? 0;
  const warmth = stage === 'burnt' ? 0 : (burnables.warmth[thing] ?? 0);
  out.warmth = warmth > 0 ? warmth / secondsToTicks(warms) : 0;
  out.from = warmth > 0 ? flameOver(sim as RunningSim, burnables, thing) : null;
  return out;
}
