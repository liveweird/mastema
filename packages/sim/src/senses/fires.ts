// What a character knows by sight of the fires: for each light that is lent, where it last saw it
// stand by a thing, since when it knows that fire and when it saw it last. A fire on a creature is
// none, and one without a light is known only by feeling it. A brain is handed what is one reaction
// old. docs/design/senses.md says the same in words.
import type { CombatRules } from '@mastema/contracts';

import { ofCharacter, type SimCharacter } from '../characters';
import { faceTowards } from '../doors';
import type { KnownFire } from '../flames';
import type { RunningLight, RunningSim } from '../sim';
import { AT_A_DOOR, type Point } from '../world-query';
import { type NotedLight, seesFlame, whoseLight } from './lights';

/** Whether a light there still stands by the fire that was seen here: within `share` and `rise`. */
function isSameFire(
  a: Point,
  b: Point,
  { share, rise }: NonNullable<CombatRules['fire']>,
): boolean {
  const x = a.x - b.x;
  const z = a.z - b.z;
  return x * x + z * z <= share * share && Math.abs(a.y - b.y) <= rise;
}

/** Whether a light is the doing of its own side, which it knows without looking. */
function isOfItsSide(sim: RunningSim, { stats }: SimCharacter, light: RunningLight): boolean {
  const by = whoseLight(light);
  return by !== null && ofCharacter(sim.characters, by).stats.side === stats.side;
}

/**
 * Whether the note of a light will never say that it is seen: it was first made for a friend's light,
 * and the light has not moved so far since that it was made anew.
 */
const isUnwatched = (note: NotedLight | undefined): boolean =>
  note !== undefined && note.expected && note.tick === 0;

// Scratch, made once so that a tick allocates nothing.
const from = { x: 0, y: 0, z: 0 };
const face = { x: 0, y: 0, z: 0 };

/**
 * Where it looks to see whether a fire that it knows is gone. A door that is shut again hides its own
 * middle, where its flame was, so of the fire of a door it looks at the near face.
 */
function placeToLook(
  { burnables, doors }: RunningSim,
  { position }: SimCharacter,
  known: Point,
): Point {
  for (let door = 0; burnables && doors && door < doors.things.length; door += 1) {
    const flame = burnables.flames[doors.things[door] ?? -1];
    const box = doors.doorways[door];
    if (!flame || !box) continue;
    const x = flame.x - known.x;
    const z = flame.z - known.z;
    if (x * x + z * z > AT_A_DOOR * AT_A_DOOR || Math.abs(flame.y - known.y) > AT_A_DOOR) continue;
    from.x = position.x;
    from.y = known.y;
    from.z = position.z;
    faceTowards(box, from, face);
    return face;
  }
  return known;
}

function forget(known: KnownFire): void {
  known.since = 0;
  known.seenAt = 0;
}

/**
 * Writes what a living observer now knows of the fires, after it has noted the lights (`noted`, by the
 * place of the light). It sees a fire where that note says that it saw the light on this tick, so no
 * new line is asked for, but where the note never will. It forgets one once the longest thing of the
 * run has burnt since it saw it, or as it sees that no light stands by a thing there.
 */
export function noteFires(
  sim: RunningSim,
  observer: SimCharacter,
  noted: readonly (NotedLight | undefined)[],
): void {
  const { flames, rules, tick } = sim;
  const fire = rules?.combat.fire;
  // Until a flame is used nothing is lent, and nothing is known.
  if (!flames?.used || !fire) return;
  const kept = flames.known[observer.id];
  if (!kept) return;
  for (let spare = 0; spare < kept.length; spare += 1) {
    const known = kept[spare];
    const place = flames.spares[spare] ?? -1;
    const light = sim.lights[place];
    if (!known || !light) continue;
    const stands = light.lit && (flames.host[spare] ?? -1) >= 0;
    const note = noted[place];
    const seen =
      stands &&
      (note?.seenAt === tick ||
        isOfItsSide(sim, observer, light) ||
        (isUnwatched(note) && seesFlame(sim, observer, light.position)));
    if (seen) {
      const { x, y, z } = light.position;
      if (known.seenAt === 0 || !isSameFire(light.position, known, fire)) known.since = tick;
      known.x = x;
      known.y = y;
      known.z = z;
      known.seenAt = tick;
    } else if (known.seenAt > 0) {
      const gone = !(stands && isSameFire(light.position, known, fire));
      if (
        tick - known.seenAt > flames.burnsFor ||
        (gone && seesFlame(sim, observer, placeToLook(sim, observer, known)))
      ) {
        forget(known);
      }
    }
  }
}

/** The places of the fires that a brain is handed: the first `count` of `places`. */
export interface SeenFires {
  count: number;
  readonly places: readonly { x: number; y: number; z: number }[];
}

/**
 * Writes into `out` the places of the fires that `observer` has known for its reaction, as it knew
 * them at the end of the last tick.
 */
export function knowsFires(sim: RunningSim, observer: number, out: SeenFires): void {
  out.count = 0;
  const kept = sim.flames?.known[observer];
  if (!kept) return;
  const then = sim.tick - Math.max(1, ofCharacter(sim.senses, observer).reaction);
  // A loop, for a tick allocates nothing.
  for (let spare = 0; spare < kept.length; spare += 1) {
    const known = kept[spare];
    if (!known || known.seenAt === 0 || known.since > then) continue;
    const place = out.places[out.count];
    if (!place) return;
    place.x = known.x;
    place.y = known.y;
    place.z = known.z;
    out.count += 1;
  }
}
