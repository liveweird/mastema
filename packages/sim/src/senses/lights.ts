// Which lights a character has noticed that it did not expect: a torch in someone's hand or on the
// floor, and one that was dark at the start. docs/design/senses.md says the same in words.
import { ofCharacter, type SimCharacter } from '../characters';
import type { RunningLight, RunningSim, Sim } from '../sim';

/** What one observer keeps about one light. Plain data, for the hash walks it. */
export interface NotedLight {
  /** Whether it reckons with this light being lit where it is. */
  expected: boolean;
  /** The tick on which it last noticed it unexpectedly, and where it then was; 0 for never. */
  tick: number;
  x: number;
  y: number;
  z: number;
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
  }));

/** Whose doing a light is: of the one who lit it or carried it last, or `null`. */
export const whoseLight = ({ litBy, lastCarrier }: RunningLight): number | null =>
  lastCarrier ?? litBy;

// Scratch, made once so that a tick allocates nothing.
const eyes = { x: 0, y: 0, z: 0 };

/** Whether there is a line from its eyes to a light no farther than it sees a flame. */
function seesFlame(
  sim: RunningSim,
  { position, stats }: SimCharacter,
  { position: flame }: RunningLight,
): boolean {
  eyes.x = position.x;
  eyes.y = position.y + stats.eyeHeight;
  eyes.z = position.z;
  const x = flame.x - eyes.x;
  const y = flame.y - eyes.y;
  const z = flame.z - eyes.z;
  const { flame: range } = stats.sight;
  return x * x + y * y + z * z <= range * range && sim.world.lineOfSight(eyes, flame);
}

/**
 * Notes the lights that a living observer does not expect and now sees. The light of its own side is
 * no surprise. One that has gone out is one, should it burn again.
 */
export function noteLights(sim: RunningSim, observer: SimCharacter, noted: NotedLight[]): void {
  for (let place = 0; place < noted.length; place += 1) {
    const light = sim.lights[place];
    const known = noted[place];
    if (!light || !known) continue;
    if (!light.lit) {
      known.expected = false;
      continue;
    }
    const { position } = light;
    const x = position.x - known.x;
    const y = position.y - known.y;
    const z = position.z - known.z;
    if (known.expected && x * x + y * y + z * z <= MOVED * MOVED) continue;
    const by = whoseLight(light);
    const friendly =
      by !== null && ofCharacter(sim.characters, by).stats.side === observer.stats.side;
    if (!friendly && !seesFlame(sim, observer, light)) continue;
    known.expected = true;
    known.x = position.x;
    known.y = position.y;
    known.z = position.z;
    if (!friendly) known.tick = sim.tick;
  }
}
