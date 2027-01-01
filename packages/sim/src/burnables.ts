// Things that burn (docs/design/light.md#things-that-burn): each stands whole until it is set alight,
// by a hand (`combat/hand.ts`), by a torch that lands or by the heat of a fire (`heat.ts`), burns for
// as long in all as its kind says and then is burnt. A skill that quenches
// (`combat/quench.ts`) has it whole again with the fuel that is left, and a blow that scatters it
// (`scatter.ts`) burns it out at once. A barrel or a crate is solid by the boxes of its piece until it
// is burnt, and then falls apart (`remains.ts`). A wooden door is a thing too, whose box is its
// doorway's (`door-fire.ts`). So is the pool of a flask of oil (`flasks.ts`), which is nowhere until
// the flask has broken and is not solid.
// Only this file changes a stage or a fuel; whose light is whose is `fire-lights.ts`.
import type { Burnable, LightSource } from '@mastema/contracts';

import { copyOf } from './characters';
import type { Doors } from './doors';
import { byPlace } from './flames';
import type { LightPlacement, RunningSim, Sim, SimRules } from './sim';
import { secondsToTicks } from './time';
import type { Box, IWorldQuery, Point } from './world-query';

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
  /**
   * Of one that leaves remains: the boxes by which it is solid until it is burnt. The world and the
   * box list of the run do not hold them, for `createSim` puts them in itself (`remains.ts`). Left
   * out, nothing of it leaves the world: it is solid, if at all, by the boxes of the run.
   */
  readonly solid?: readonly Box[];
  /**
   * Of a wooden door: the place of its doorway. Its position is then the middle of the foot of the
   * door's box, its height half that of the box, so that its flame is in the middle, and its radius
   * half a leaf.
   */
  readonly doorway?: number;
  /**
   * Of the pool of a flask that is to be thrown: it is `away`, and where it stands is not known until
   * the flask has broken. Its position is then written by `layPool`.
   */
  readonly loose?: true;
}

export type Stage = 'away' | 'whole' | 'burning' | 'burnt';

export interface Burnables {
  /** A thing is known by its place in this list. */
  readonly places: readonly BurnablePlacement[];
  /** By thing: the middle of its top, where a hand gets at it. */
  readonly tops: readonly Point[];
  /** By thing: where its flame is. */
  readonly flames: readonly Point[];
  /**
   * The places of the things that stand somewhere, in the order of where they stand. Whatever must not
   * turn on the order in which the room lists them goes by it. A pool comes into it as it is laid.
   */
  readonly order: number[];
  /** The places of the things that are the pools of flasks, in the order in which they are taken. */
  readonly loose: readonly number[];
  /** By thing: the doorway of which it is the door, or -1. */
  readonly doors: readonly number[];
  /** By thing: where heat gets at it and comes from it: its flame, or the middles of a door's leaves. */
  readonly heats: readonly (readonly Point[])[];
  /** By thing: what can warm it, the nearest first. Worked out anew as a pool is laid. */
  warmers: readonly (readonly Warmer[])[];
  /** What they are worked out from: none of the state of a run. */
  readonly warming: Warming;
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
   * By thing: the fuel that a blow took from it as it scattered it, and 0 for one that none has. By
   * it the ticks that it really burnt are still told. For the picture: no rule goes by it, so the
   * hash leaves it out.
   */
  readonly scattered: Int32Array;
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

/** The least distance from a place to where heat gets at a thing, seen from above, squared. */
export function heatAway({ heats }: Burnables, thing: number, from: Point): number {
  let least = Infinity;
  const all = heats[thing] ?? [];
  for (let at = 0; at < all.length; at += 1) {
    least = Math.min(least, apartSquared(all[at] as Point, from));
  }
  return least;
}

type HeatRules = { readonly heat: number; readonly rise: number };

/** What the warmers of the things are worked out from. */
export interface Warming {
  /** The world without its doors. */
  readonly world: IWorldQuery;
  /** The lights of the run that burn and that nobody carries, as they stand at its start. */
  readonly fixed: readonly { readonly place: number; readonly at: Point }[];
  /** `null` without rules, and then nothing warms anything. */
  readonly rules: HeatRules | null;
}

/** The least distance over which heat gets from one of `from` to one of `to`, squared; or Infinity. */
function heatApart(
  from: readonly Point[],
  to: readonly Point[],
  { heat, rise }: HeatRules,
  world: IWorldQuery,
): number {
  let least = Infinity;
  for (const a of from) {
    for (const b of to) {
      const apart = apartSquared(a, b);
      if (apart >= least || apart > heat * heat || Math.abs(a.y - b.y) > rise) continue;
      if (inLine(world, a, b)) least = apart;
    }
  }
  return least;
}

/**
 * What can warm each thing that stands somewhere: each other such thing, and each light that burns and
 * that nobody carries, whose place of heat is within `rise` of its own in height and in a clear line from it, no farther than
 * `heat` seen from above. The nearest comes first. It is worked out once, from the world without its
 * doors, so a shut door stops no heat.
 */
function warmersOf(
  flames: readonly Point[],
  heats: readonly (readonly Point[])[],
  stage: readonly Stage[],
  { world, fixed, rules }: Warming,
): Warmer[][] {
  if (!rules) return flames.map(() => []);
  const lights = fixed.map(({ place, at }) => ({ of: 'light' as const, place, at, from: [at] }));
  const things = flames.flatMap((at, place) =>
    stage[place] === 'away' ? [] : [{ of: 'thing' as const, place, at, from: heats[place] ?? [] }],
  );
  return flames.map((_, thing) =>
    stage[thing] === 'away'
      ? []
      : [...things, ...lights]
          .filter(({ of, place }) => !(of === 'thing' && place === thing))
          .map((warmer) => ({
            ...warmer,
            apart: heatApart(warmer.from, heats[thing] ?? [], rules, world),
          }))
          .filter(({ apart }) => apart < Infinity)
          .sort((a, b) => a.apart - b.apart || byPlace(a.at, b.at))
          .map(({ of, place }) => ({ of, place })),
  );
}

/**
 * Takes the doorway of each thing that is a door, and writes into `doors` which thing that is. It
 * throws where there is no wooden door, and for two things on one.
 */
function takeDoors(places: readonly BurnablePlacement[], doors: Doors | null): number[] {
  return places.map(({ doorway }, thing) => {
    if (doorway === undefined) return -1;
    const door = doors?.doorways[doorway]?.door;
    if (!doors || (door !== 'open' && door !== 'shut') || doors.things[doorway] !== -1) {
      throw new Error(`There is no wooden door at doorway ${String(doorway)} to burn`);
    }
    doors.things[doorway] = thing;
    return doorway;
  });
}

/** Where heat gets at a door: the middles of its two leaves, at the height of its flame. */
function leavesOf(doors: Doors, doorway: number, { x, y, z }: Point): Point[] {
  const box = doors.doorways[doorway];
  if (!box) return [];
  const along = box.size.x < box.size.z ? { x: 0, z: box.size.z / 4 } : { x: box.size.x / 4, z: 0 };
  return [
    { x: x - along.x, y, z: z - along.z },
    { x: x + along.x, y, z: z + along.z },
  ];
}

/**
 * The things that burn of a new run, or `null` for one without, which hashes nothing of them. `lights`
 * are those of the run itself, without the spare ones. `world` is what heat goes through, and `doors`
 * those of the run. It throws for a thing whose light does not burn, for a run with rules that do not
 * have those of fire, and for a door where there is none.
 */
export function createBurnables(
  given: readonly BurnablePlacement[] | undefined,
  rules: SimRules | undefined,
  lights: readonly LightPlacement[],
  world: IWorldQuery,
  doors: Doors | null = null,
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
  const taken = takeDoors(places, doors);
  const heats = flames.map((flame, thing) => {
    const doorway = taken[thing] ?? -1;
    return doors && doorway >= 0 ? leavesOf(doors, doorway, flame) : [flame];
  });
  const stage = places.map(({ loose }): Stage => (loose ? 'away' : 'whole'));
  const warming: Warming = {
    world,
    fixed: lights.flatMap(({ source, position: { x, y, z }, carriedBy = null }, place) =>
      source.burns && carriedBy === null ? [{ place, at: { x, y, z } }] : [],
    ),
    rules: fire ?? null,
  };
  return {
    places,
    tops: raised(({ height }) => height),
    flames,
    order: places
      .flatMap(({ loose }, thing) => (loose ? [] : [thing]))
      .sort((a, b) => byPlace(flames[a] as Point, flames[b] as Point)),
    loose: places.flatMap(({ loose }, thing) => (loose ? [thing] : [])),
    doors: taken,
    heats,
    warmers: warmersOf(flames, heats, stage, warming),
    warming,
    stage,
    since: places.map(() => 0),
    fuel: places.map(({ kind }) => secondsToTicks(kind.lasts)),
    light: places.map(() => -1),
    by: places.map(() => -1),
    warmth: places.map(() => 0),
    scattered: new Int32Array(places.length),
    kindlers: new Int32Array(places.length).fill(-1),
  };
}

/** Writes one place over another. */
function write(to: Point | undefined, x: number, y: number, z: number): void {
  Object.assign(to ?? {}, { x, y, z });
}

/**
 * Puts the pool of a flask at a place, the middle of its foot, and works out again what goes by where
 * it stands: its place in the order and what can warm what. The one way in which a thing's place
 * changes.
 */
export function layPool(burnables: Burnables, thing: number, { x, y, z }: Point): void {
  const { places, tops, flames, order, heats, stage, warming } = burnables;
  const place = places[thing];
  const flame = flames[thing];
  if (!place?.loose || !flame) throw new Error(`There is no pool ${String(thing)} to lay`);
  write(place.position, x, y, z);
  write(tops[thing], x, y + place.height, z);
  // Its heat is at its flame, which is this very place.
  write(flame, x, y + place.height + place.kind.light.above, z);
  let at = order.indexOf(thing);
  if (at < 0) at = order.push(thing) - 1;
  while (at > 0 && byPlace(flames[order[at - 1] ?? 0] as Point, flame) > 0) {
    order[at] = order[at - 1] ?? 0;
    order[(at -= 1)] = thing;
  }
  while (at < order.length - 1 && byPlace(flames[order[at + 1] ?? 0] as Point, flame) < 0) {
    order[at] = order[at + 1] ?? 0;
    order[(at += 1)] = thing;
  }
  burnables.warmers = warmersOf(flames, heats, stage, warming);
}

/** Lays the pool of a flask that has just broken: it is whole from this tick. */
export function spill(sim: RunningSim, thing: number, at: Point): void {
  const { burnables, tick } = sim;
  if (burnables?.stage[thing] !== 'away') {
    throw new Error(`There is no pool ${String(thing)} that is nowhere yet`);
  }
  burnables.stage[thing] = 'whole';
  burnables.since[thing] = tick;
  layPool(burnables, thing, at);
}

/** Whether a thing can catch now: a whole one, and of a door only while it is shut. */
export function canCatch({ burnables, doors }: RunningSim, thing: number): boolean {
  if (burnables?.stage[thing] !== 'whole') return false;
  const door = burnables.doors[thing] ?? -1;
  return door < 0 || doors?.shut[door] === 1;
}

/** Sets a thing alight on this tick. Its light is lent to it at the end of the tick. */
export function ignite(sim: RunningSim, thing: number, by: number): void {
  const { burnables, tick } = sim;
  const found = burnables?.places[thing];
  if (!burnables || !found || !canCatch(sim, thing)) {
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
 * Burns out at once a thing that burns: it has no fuel left and is burnt from this tick.
 * Its light is let go of, as by `stepBurnables`.
 */
export function burnOut(sim: RunningSim, thing: number): void {
  const { burnables, tick } = sim;
  if (burnables?.stage[thing] !== 'burning') return;
  burnables.stage[thing] = 'burnt';
  burnables.since[thing] = tick;
  burnables.scattered[thing] = burnables.fuel[thing] ?? 0;
  burnables.fuel[thing] = 0;
  burnables.light[thing] = -1;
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
  /** Whether it is burnt because a blow scattered it. */
  scattered: boolean;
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
const burnedOf = ({ places, fuel, scattered }: Burnables, place: number): number =>
  secondsToTicks(places[place]?.kind.lasts ?? 0) - (fuel[place] ?? 0) - (scattered[place] ?? 0);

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
    scattered: false,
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
  out.scattered = (burnables.scattered[thing] ?? 0) > 0;
  const warms = burnables.places[thing]?.kind.warms ?? 0;
  const warmth = stage === 'burnt' ? 0 : (burnables.warmth[thing] ?? 0);
  out.warmth = warmth > 0 ? warmth / secondsToTicks(warms) : 0;
  out.from = warmth > 0 ? flameOver(sim as RunningSim, burnables, thing) : null;
  return out;
}
