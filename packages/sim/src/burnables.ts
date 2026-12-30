// Things that burn (docs/design/light.md#things-that-burn): each stands whole until a hand sets it
// alight (`combat/hand.ts`), burns for as long as its kind says and then stands there burnt. It is as
// solid burnt as whole, by the boxes of its piece. Only this file changes one.
import type { Burnable, LightSource } from '@mastema/contracts';

import { standAt } from './carried';
import { copyOf } from './characters';
import { goOut, takeFlame } from './fires';
import type { LightPlacement, RunningSim, Sim, SimRules } from './sim';
import { secondsToTicks } from './time';
import type { Point } from './world-query';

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
  /** By thing. Plain data, for the hash, as are the four that follow. */
  readonly stage: Stage[];
  /** The tick of its last change; 0 while it is whole. */
  readonly since: number[];
  /** The ticks that it still burns. */
  readonly fuel: number[];
  /** The place of its light among those of the run, or -1 while it has none. */
  readonly light: number[];
  /** The id of the one who set it alight, or -1. */
  readonly by: number[];
  /** The places, among the lights of the run, of the dark ones that are there to be lent to them. */
  readonly spares: readonly number[];
}

/**
 * The things that burn of a new run, or `null` for one without, which hashes nothing of them. `after`
 * is how many lights the run has of its own: the spare ones follow them. It throws for a thing whose
 * light does not burn, and for a run with rules that do not say how many may give light.
 */
export function createBurnables(
  given: readonly BurnablePlacement[] | undefined,
  rules: SimRules | undefined,
  after: number,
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
  const spares = Math.min(rules?.combat.fire?.lights ?? 0, places.length);
  return {
    places,
    tops: raised(({ height }) => height),
    flames: raised(({ height, kind }) => height + kind.light.above),
    stage: places.map(() => 'whole'),
    since: places.map(() => 0),
    fuel: places.map(() => 0),
    light: places.map(() => -1),
    by: places.map(() => -1),
    spares: Array.from({ length: spares }, (_, spare) => after + spare),
  };
}

/** The spare lights of a new run, dark, to follow its own. */
export function spareLights(burnables: Burnables | null): LightPlacement[] {
  if (!burnables) return [];
  return burnables.spares.flatMap((): LightPlacement[] => {
    const [first] = burnables.places;
    const [flame] = burnables.flames;
    return first && flame ? [{ source: first.source, position: flame, lit: false }] : [];
  });
}

/** Sets a whole thing alight on this tick. Its light is lent to it once every hand is done. */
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

/** Takes a tick of fuel from what burns, and puts out what has none left. */
function burnDown(sim: RunningSim, burnables: Burnables): void {
  const { stage, since, fuel, light } = burnables;
  const { tick } = sim;
  for (let thing = 0; thing < stage.length; thing += 1) {
    if (stage[thing] !== 'burning' || since[thing] === tick) continue;
    fuel[thing] = (fuel[thing] ?? 0) - 1;
    if ((fuel[thing] ?? 0) > 0) continue;
    stage[thing] = 'burnt';
    since[thing] = tick;
    const lent = sim.lights[light[thing] ?? -1];
    if (lent) goOut(lent);
    light[thing] = -1;
  }
}

/** Lends a free light to each thing that has caught on this tick, by their places. */
function lend(sim: RunningSim, burnables: Burnables): void {
  const { places, flames, stage, since, light, by, spares } = burnables;
  for (let thing = 0; thing < stage.length; thing += 1) {
    if (stage[thing] !== 'burning' || since[thing] !== sim.tick) continue;
    for (const spare of spares) {
      if (light.includes(spare)) continue;
      const lent = sim.lights[spare];
      const flame = flames[thing];
      const found = places[thing];
      if (!lent || !flame || !found) break;
      lent.source = found.source;
      standAt(lent, flame);
      takeFlame(lent, by[thing] ?? -1);
      light[thing] = spare;
      break;
    }
  }
}

/**
 * One tick of what burns: what is out of fuel is burnt and gives its light back, and then what has
 * just caught takes a free one. So a light is free for the next on the very tick.
 */
export function stepBurnables(sim: RunningSim): void {
  const { burnables } = sim;
  if (!burnables) return;
  burnDown(sim, burnables);
  lend(sim, burnables);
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
  /** The place of its light among those of the run, or -1 while it has none. */
  light: number;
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
  return out;
}
