// Which lights a bearer knows to be dark, that he may light them again: of those that stood lit at the
// start in nobody's hand and can be kindled, the ones that he has seen dark. A bearer is one whom a
// brain commands, whose personality puts lights out, and who began with a lit torch in his hand.
// docs/design/senses.md says the same in words.
import { ofCharacter, type SimCharacter } from '../characters';
import { isNearHand } from '../combat/reach';
import { holdsFlame } from '../fires';
import { isNearer } from '../projectiles/ammunition';
import type { LightPlacement, RunningLight, RunningSim } from '../sim';
import { type Point, type Waypoint, WAYPOINTS } from '../world-query';
import { seesFlame } from './lights';
import { seesPlace } from './places';

/** What a note says of a light that no way of his leads to: it is asked once, and left for good. */
const NO_WAY = -1;

export interface Tending {
  /**
   * The places of those lights. It follows from the setup, as who bears does, so the hash leaves it
   * out. A web hangs only over a light that was dark at the start (`webbed.ts`), so over none of these.
   */
  readonly lights: readonly number[];
  /**
   * By character id, `null` for one who is no bearer, and by the place in `lights`: the tick since
   * which he has known it to be dark, 0 while he does not, or `NO_WAY`. Plain data, for the hash.
   */
  readonly known: readonly (number[] | null)[];
}

const bears = (
  { id, control, personality }: SimCharacter,
  lights: readonly LightPlacement[],
): boolean =>
  control === 'brain' &&
  personality.brain === 'utility' &&
  personality.weights.snuff > 0 &&
  lights.some(({ carriedBy, lit = true }) => carriedBy === id && lit);

/** What the bearers of a new run keep, or `null` for one without a bearer, which hashes nothing of it. */
export function createTending(
  characters: readonly SimCharacter[],
  lights: readonly LightPlacement[],
): Tending | null {
  if (!characters.some((one) => bears(one, lights))) return null;
  const tended = lights.flatMap(({ source, carriedBy = null, lit = true }, place) =>
    lit && carriedBy === null && source.kindle ? [place] : [],
  );
  return {
    lights: tended,
    known: characters.map((one) => (bears(one, lights) ? tended.map(() => 0) : null)),
  };
}

// Scratch, made once so that a tick allocates nothing.
const way: Waypoint[] = Array.from({ length: WAYPOINTS }, () => ({ x: 0, y: 0, z: 0 }));
const under = { x: 0, y: 0, z: 0 };
const eyes = { x: 0, y: 0, z: 0 };

/**
 * Whether a way leads from his post to where his hand gets at a light: to it, or to the place below it
 * at the height of the post, as a brain asks for one. From where the way ends the light must be within
 * the reach of his hand, with a line to it from his eyes, as the brain asks before it does. The ways
 * are the same for the whole run. Where nothing is known of them it takes it that one does.
 */
function leadsTo(
  { paths, rules, world }: RunningSim,
  { stats }: SimCharacter,
  post: Point,
  light: Point,
): boolean {
  if (!rules || !paths?.holds(stats.radius)) return true;
  let count = paths.route(stats.radius, post, light, way);
  if (count === 0) {
    under.x = light.x;
    under.y = post.y;
    under.z = light.z;
    count = paths.route(stats.radius, post, under, way);
  }
  const end = way[count - 1];
  if (!end) return false;
  // One that was cut short goes on from there.
  if (count === WAYPOINTS) return true;
  if (!isNearHand(end, light, rules.combat.hand)) return false;
  eyes.x = end.x;
  eyes.y = end.y + stats.eyeHeight;
  eyes.z = end.z;
  return world.lineOfSight(eyes, light);
}

/** Whether somebody of the side of the observer lit a light last. */
function isLitByItsSide(
  sim: RunningSim,
  { stats }: SimCharacter,
  { litBy }: RunningLight,
): boolean {
  return litBy !== null && ofCharacter(sim.characters, litBy).stats.side === stats.side;
}

/**
 * Notes, for a living observer who bears, each light that it now sees to be dark, by the rule of sight
 * for a thing, and forgets one that burns again: at once where its side lit it, and else once it sees
 * the flame.
 */
export function noteDark(sim: RunningSim, observer: SimCharacter, post: Point): void {
  const { tending, tick } = sim;
  const notes = tending?.known[observer.id];
  if (!tending || !notes) return;
  for (let at = 0; at < notes.length; at += 1) {
    const light = sim.lights[tending.lights[at] ?? -1];
    const since = notes[at];
    if (!light || since === undefined || since === NO_WAY) continue;
    if (!light.lit) {
      if (since > 0 || !seesPlace(sim, observer.id, light.position)) continue;
      notes[at] = leadsTo(sim, observer, post, light.position) ? tick : NO_WAY;
    } else if (
      since > 0 &&
      (isLitByItsSide(sim, observer, light) || seesFlame(sim, observer, light.position))
    ) {
      notes[at] = 0;
    }
  }
}

/** The dark light that a brain is handed. */
export interface DarkSeen {
  /** Whether it is a bearer at all. */
  bearer: boolean;
  /** Whether there is one, where it is and how long it takes to light it. */
  seen: boolean;
  x: number;
  y: number;
  z: number;
  seconds: number;
}

/**
 * Writes into `out` the nearest light that `observer` has known to be dark for its reaction, while it
 * holds a lit torch. One that it knows to burn again it is handed no more, at once.
 */
export function knowsDark(sim: RunningSim, observer: number, out: DarkSeen): void {
  const { tending } = sim;
  const notes = tending?.known[observer] ?? null;
  out.bearer = notes !== null;
  out.seen = false;
  if (!tending || !notes || !holdsFlame(sim, observer)) return;
  const { position } = ofCharacter(sim.characters, observer);
  const then = sim.tick - Math.max(1, ofCharacter(sim.senses, observer).reaction);
  // A loop, for a tick allocates nothing.
  for (let at = 0; at < notes.length; at += 1) {
    const since = notes[at] ?? 0;
    const light = sim.lights[tending.lights[at] ?? -1];
    if (!light || since <= 0 || since > then) continue;
    if (out.seen && !isNearer(position, light.position, out)) continue;
    out.seen = true;
    out.x = light.position.x;
    out.y = light.position.y;
    out.z = light.position.z;
    out.seconds = light.source.kindle?.seconds ?? 0;
  }
}
