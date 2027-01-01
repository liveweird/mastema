// Which lights a character has noticed that it did not expect: a torch in someone's hand or on the
// floor, and one that was dark at the start. docs/design/senses.md says the same in words.
import { bearerOf } from '../carried';
import { ofCharacter, type SimCharacter } from '../characters';
import { putOutOf } from '../fires';
import { isNearer } from '../projectiles/ammunition';
import type { RunningLight, RunningSim, Sim } from '../sim';
import type { Point } from '../world-query';

/** What one observer keeps about one light. Plain data, for the hash walks it. */
export interface NotedLight {
  /** Whether it reckons with this light being lit where it is. */
  expected: boolean;
  /** The tick on which it last noticed it unexpectedly, and where it then was; 0 for never. */
  tick: number;
  x: number;
  y: number;
  z: number;
  /** The last tick on which it saw it lie or stand there, lit and unexpected; 0 for never. */
  seenAt: number;
}

/** A light that has moved further than this from where it was noticed is noticed anew, in metres. */
const MOVED = 1;

/** At the start everyone knows of the lights that burn in their places. */
export const createNoted = (lights: Sim['lights']): NotedLight[] =>
  lights.map(({ lit, carriedBy, position: { x, y, z } }) => ({
    expected: lit && carriedBy === null,
    tick: 0,
    x,
    y,
    z,
    seenAt: 0,
  }));

/** What an observer keeps about a light that waited to be lent, once it is: it was dark till then. */
const unknownYet = ({ position: { x, y, z } }: RunningLight): NotedLight => ({
  expected: false,
  tick: 0,
  x,
  y,
  z,
  seenAt: 0,
});

/** Whose doing a light is: of the one who lit it or carried it last, or `null`. */
export const whoseLight = ({ litBy, lastCarrier }: RunningLight): number | null =>
  lastCarrier ?? litBy;

/**
 * The lights that are not as they were when the run began. Any other is news to nobody: every
 * observer reckons with its burning where it does, or with its being dark, so none is noted or put
 * out. It is written anew on every tick from the lights themselves, so the hash leaves it out.
 */
export interface Stirred {
  /** How each light was at the start, by its place. */
  readonly start: readonly { readonly lit: boolean; readonly position: Point }[];
  /** The places of those that are not so now, the first `count` of them, in the order of the list. */
  readonly places: Int32Array;
  count: number;
}

export const createStirred = (lights: Sim['lights']): Stirred => ({
  start: lights.map(({ lit, position: { x, y, z } }) => ({ lit, position: { x, y, z } })),
  places: new Int32Array(lights.length),
  count: 0,
});

/** Whether nobody has lit, carried, moved or put out a light. */
function isAsAtStart(
  { lit, position, litBy, lastCarrier }: RunningLight,
  start: Stirred['start'][number] | undefined,
): boolean {
  if (!start || lit !== start.lit || litBy !== null || lastCarrier !== null) return false;
  const { x, y, z } = start.position;
  return position.x === x && position.y === y && position.z === z;
}

/**
 * Writes which lights are stirred, and returns whether one of them came down from a throw on this
 * tick.
 */
export function stirLights({ lights, stirred, tick }: RunningSim): boolean {
  let landed = false;
  stirred.count = 0;
  for (let place = 0; place < lights.length; place += 1) {
    const light = lights[place];
    if (!light || isAsAtStart(light, stirred.start[place])) continue;
    stirred.places[stirred.count] = place;
    stirred.count += 1;
    if (light.landedAt === tick) landed = true;
  }
  return landed;
}

// Scratch, made once so that a tick allocates nothing.
const eyes = { x: 0, y: 0, z: 0 };

/** Whether there is a line from its eyes to a flame no farther than it sees one. */
export function seesFlame(
  sim: RunningSim,
  { position, stats }: SimCharacter,
  flame: Point,
): boolean {
  eyes.x = position.x;
  eyes.y = position.y + stats.eyeHeight;
  eyes.z = position.z;
  const x = flame.x - eyes.x;
  const y = flame.y - eyes.y;
  const z = flame.z - eyes.z;
  const { flame: range } = stats.sight;
  return x * x + y * y + z * z <= range * range && sim.lightWorld.lineOfSight(eyes, flame);
}

/** Keeps that a light which it has noticed is still there, and where it now lies. */
function watch(
  sim: RunningSim,
  observer: SimCharacter,
  light: RunningLight,
  known: NotedLight,
): void {
  if (known.tick === 0 || bearerOf(light) !== null || light.thrown) return;
  if (known.tick !== sim.tick && !seesFlame(sim, observer, light.position)) return;
  known.seenAt = sim.tick;
  known.x = light.position.x;
  known.y = light.position.y;
  known.z = light.position.z;
}

/** Whether a character of this side could put a light out that nobody holds. */
function canSnuff(sim: RunningSim, side: string, light: RunningLight): boolean {
  const by = whoseLight(light);
  if (by !== null && ofCharacter(sim.characters, by).stats.side === side) return false;
  return light.lastCarrier !== null || light.source.putOut !== null;
}

/**
 * Writes into `place` where the nearest light is that `observer` did not expect and could put out, as
 * it knew one reaction ago, and returns whether there is one.
 */
export function seesSnuffable(
  sim: RunningSim,
  observer: number,
  place: { x: number; y: number; z: number; seconds: number },
): boolean {
  const { position, stats } = ofCharacter(sim.characters, observer);
  const { lights, reaction } = ofCharacter(sim.senses, observer);
  const then = sim.tick - Math.max(1, reaction);
  let found = false;
  // One that it has noted stays stirred: it was carried or lit anew.
  const { places, count } = sim.stirred;
  for (let index = 0; index < count; index += 1) {
    const at = places[index] ?? 0;
    const known = lights[at];
    const light = sim.lights[at];
    if (!known || !light || known.tick === 0) continue;
    if (known.tick > then || known.seenAt < then || !canSnuff(sim, stats.side, light)) continue;
    if (found && !isNearer(position, known, place)) continue;
    found = true;
    place.x = known.x;
    place.y = known.y;
    place.z = known.z;
    place.seconds = (sim.rules && putOutOf(light, sim.rules)?.seconds) ?? 0;
  }
  return found;
}

/**
 * A torch that flares, as it burns a web, is news again: nobody reckons with it any more, so each
 * notes it anew by the rule below, its own side without surprise.
 */
export function flareUp(sim: RunningSim, light: RunningLight): void {
  const place = sim.lights.indexOf(light);
  for (const { lights } of sim.senses) {
    const noted = lights[place];
    if (noted) noted.expected = false;
  }
}

/**
 * Notes the lights that a living observer does not expect and now sees. The light of its own side is
 * no surprise. One that has gone out is one, should it burn again.
 */
export function noteLights(sim: RunningSim, observer: SimCharacter, noted: NotedLight[]): void {
  const { places, count } = sim.stirred;
  for (let index = 0; index < count; index += 1) {
    const place = places[index] ?? 0;
    const light = sim.lights[place];
    if (!light) continue;
    const known = (noted[place] ??= unknownYet(light));
    if (!light.lit) {
      known.expected = false;
      continue;
    }
    const { position } = light;
    const x = position.x - known.x;
    const y = position.y - known.y;
    const z = position.z - known.z;
    if (known.expected && x * x + y * y + z * z <= MOVED * MOVED) {
      watch(sim, observer, light, known);
      continue;
    }
    const by = whoseLight(light);
    const friendly =
      by !== null && ofCharacter(sim.characters, by).stats.side === observer.stats.side;
    if (!friendly && !seesFlame(sim, observer, position)) continue;
    known.expected = true;
    known.x = position.x;
    known.y = position.y;
    known.z = position.z;
    if (friendly) continue;
    known.tick = sim.tick;
    watch(sim, observer, light, known);
  }
}
