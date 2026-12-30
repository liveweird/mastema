// What burns: which lights are lit, and whom a fire scorches. `lit` changes in this file alone.
// docs/design/light.md says the same in words.
import type { LightSource } from '@mastema/contracts';

import { torchOf } from './carried';
import { placeOf, type RunningCharacter } from './characters';
import { give, renew } from './effects';
import { flickeredBrightness } from './light';
import type { LightPlacement, RunningLight, RunningSim, Sim, SimRules } from './sim';
import type { Point } from './world-query';

/** A round place that burns whoever stands in it, at the height of its flame. */
export interface Fire {
  readonly x: number;
  /** The height of the flame. */
  readonly y: number;
  readonly z: number;
  /** In metres. */
  readonly radius: number;
}

/** Whether a flame can be taken from a light: from one that can be put out, or that burns. */
export const isFire = ({ putOut, burns }: LightSource): boolean =>
  putOut !== null || burns !== null;

/** Whether a character holds a flame: a torch that is lit, in its hand. */
export const holdsFlame = (sim: Sim, character: number): boolean =>
  torchOf(sim as RunningSim, character)?.lit === true;

/**
 * Lights a light, or puts it out, and tells who did it and how far that was heard. Its light level
 * changes on this very tick.
 */
export function setLit(
  sim: RunningSim,
  character: RunningCharacter,
  light: RunningLight,
  lit: boolean,
  noise: number,
): void {
  light.lit = lit;
  light.brightness = lit ? flickeredBrightness(light.source, light.flicker) : 0;
  if (lit) light.litBy = character.id;
  sim.events.push({
    kind: lit ? 'kindled' : 'quenched',
    character: character.id,
    light: sim.lights.indexOf(light),
    noise,
    at: placeOf(character),
  });
}

/**
 * Lights a light that a thing which burns is lent, or keeps it alight by another thing, for the one
 * who set that one alight, with -1 for nobody. Nothing is told: what is heard and shown goes by the
 * thing (`burnables.ts`).
 */
export function takeFlame(light: RunningLight, by: number): void {
  light.lit = true;
  light.brightness = flickeredBrightness(light.source, light.flicker);
  light.litBy = by < 0 ? null : by;
}

/** Puts out a light that things which are burnt give back. Who lit it stays, so it stays news. */
export function goOut(light: RunningLight): void {
  light.lit = false;
  light.brightness = 0;
}

/** The fires of a new run that the ways have to go round. Those that burn cannot be put out. */
export const firesOf = (lights: readonly LightPlacement[]): Fire[] =>
  lights.flatMap(({ source: { burns }, position: { x, y, z }, lit = true }) =>
    burns && lit ? [{ x, y, z, radius: burns.radius }] : [],
  );

/**
 * Whether a fire reaches up or down to a body of this height with its feet at `feet`: some height
 * between its feet and its head within the radius of that of the flame. The one rule of it: it says
 * whom a fire burns, and which ways lead through one.
 */
export function reachesHeight(
  flame: number,
  radius: number,
  feet: number,
  height: number,
): boolean {
  return Math.max(feet - flame, flame - feet - height, 0) <= radius;
}

/**
 * Whether a body comes within the fire: its middle within the radius of the flame, seen from above,
 * and the flame near enough to it in height (`reachesHeight`).
 */
function isIn({ position, stats }: RunningCharacter, flame: Point, radius: number): boolean {
  const x = position.x - flame.x;
  const z = position.z - flame.z;
  return (
    reachesHeight(flame.y, radius, position.y, stats.height) && x * x + z * z <= radius * radius
  );
}

/** Gives whoever stands in the flames at a place what they give. */
function scorch(
  sim: RunningSim,
  rules: SimRules,
  flame: Point,
  { radius, effect }: NonNullable<LightSource['burns']>,
): void {
  for (const character of sim.characters) {
    if (character.dead || !isIn(character, flame, radius)) continue;
    // Told once, and not on every tick that it stands there.
    if (!renew(sim, rules, character, effect)) give(sim, rules, character, effect, null);
  }
}

/**
 * Gives whoever stands in a fire what it gives: in that of a light of the run's own, and in that of a
 * thing that burns, at its own flame, whatever light it shares or has none. After the hits, so that
 * its harm is of this tick.
 */
export function stepFires(sim: RunningSim): void {
  const { rules, burnables, lights } = sim;
  if (!rules) return;
  // The spare lights come last, and only show the things that burn.
  const own = burnables?.spares[0] ?? lights.length;
  for (let place = 0; place < own; place += 1) {
    const light = lights[place];
    if (light?.lit && light.source.burns) scorch(sim, rules, light.position, light.source.burns);
  }
  if (!burnables) return;
  for (let thing = 0; thing < burnables.stage.length; thing += 1) {
    if (burnables.stage[thing] !== 'burning') continue;
    const flame = burnables.flames[thing];
    const burns = burnables.places[thing]?.source.burns;
    if (flame && burns) scorch(sim, rules, flame, burns);
  }
}

/** How long putting out a light takes and how far it is heard; `null` when nobody can. */
export const putOutOf = (
  { lastCarrier, source }: Pick<RunningLight, 'lastCarrier' | 'source'>,
  { combat }: Pick<SimRules, 'combat'>,
): LightSource['putOut'] => (lastCarrier === null ? source.putOut : combat.torch.putOut);
