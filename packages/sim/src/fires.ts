// What burns: which lights are lit, and whom a fire scorches. `lit` changes in this file alone.
// docs/design/light.md says the same in words.
import type { LightSource } from '@mastema/contracts';

import { torchOf } from './carried';
import { placeOf, type RunningCharacter } from './characters';
import { give, renew } from './effects';
import { flickeredBrightness } from './light';
import type { LightPlacement, RunningLight, RunningSim, Sim, SimRules } from './sim';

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
function isIn(
  { position, stats }: RunningCharacter,
  flame: RunningLight['position'],
  radius: number,
): boolean {
  const x = position.x - flame.x;
  const z = position.z - flame.z;
  return (
    reachesHeight(flame.y, radius, position.y, stats.height) && x * x + z * z <= radius * radius
  );
}

/** Gives whoever stands in a fire what it gives. After the hits, so that its harm is of this tick. */
export function stepFires(sim: RunningSim): void {
  const { rules } = sim;
  if (!rules) return;
  for (const { source, lit, position } of sim.lights) {
    const { burns } = source;
    if (!lit || !burns) continue;
    for (const character of sim.characters) {
      if (character.dead || !isIn(character, position, burns.radius)) continue;
      // Told once, and not on every tick that it stands there.
      if (!renew(sim, rules, character, burns.effect)) {
        give(sim, rules, character, burns.effect, null);
      }
    }
  }
}

/** How long putting out a light takes and how far it is heard; `null` when nobody can. */
export const putOutOf = (
  { lastCarrier, source }: Pick<RunningLight, 'lastCarrier' | 'source'>,
  { combat }: Pick<SimRules, 'combat'>,
): LightSource['putOut'] => (lastCarrier === null ? source.putOut : combat.torch.putOut);
