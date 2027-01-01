// Where a shot goes and what it meets: the rules that the shot that is loosed (`index.ts`) and the
// one that is only asked about (`foresee.ts`) share, so that neither is written twice.
import { cosDegrees, sinDegrees } from '../angles';
import { ofCharacter, type RunningCharacter, type SimCharacter } from '../characters';
import { hasNoticed } from '../senses';
import type { RunningSim } from '../sim';
import { CLEARANCE, type Point } from '../world-query';
import { entersBody } from './flight';

/** Whether one place comes before another: an order that no list decides. */
export const before = (a: Point, b: Point): boolean =>
  a.x < b.x || (a.x === b.x && (a.z < b.z || (a.z === b.z && a.y < b.y)));

/** Writes into `out` a way along the floor turned by so many degrees. */
export function turned(
  way: { readonly x: number; readonly z: number },
  degrees: number,
  out: { x: number; z: number },
): void {
  const cos = cosDegrees(degrees);
  const sin = sinDegrees(degrees);
  out.x = way.x * cos - way.z * sin;
  out.z = way.x * sin + way.z * cos;
}

// Written anew for each question, so that a tick allocates nothing.
const eyes = { x: 0, y: 0, z: 0 };
const middle = { x: 0, y: 0, z: 0 };

/** Whether nothing solid stands between the eyes of one, with his feet at `from`, and another. */
function hasLine(sim: RunningSim, one: SimCharacter, from: Point, other: SimCharacter): boolean {
  eyes.x = from.x;
  eyes.y = from.y + one.stats.eyeHeight;
  eyes.z = from.z;
  middle.x = other.position.x;
  middle.y = other.position.y + other.stats.height / 2;
  middle.z = other.position.z;
  return sim.world.lineOfSight(eyes, middle);
}

/**
 * The enemy that a shot is meant for: of those that the archer has noticed and whose middle he has a
 * clear line to from where his feet are, the nearest to where he aims. -1 without one. `told`, if
 * given, says whom the asker may be told of: nobody else is it then.
 */
export function markOf(
  sim: RunningSim,
  archer: SimCharacter,
  from: Point,
  aim: { readonly x: number; readonly z: number } | null,
  within: number,
  told: ((character: number) => boolean) | null = null,
): number {
  const { id, stats } = archer;
  let found = -1;
  let nearest = within * within;
  if (!aim) return found;
  for (const other of sim.characters) {
    // Nobody notices the dead.
    if (other.stats.side === stats.side || !hasNoticed(sim, id, other.id)) continue;
    if (told && !told(other.id)) continue;
    const x = other.position.x - aim.x;
    const z = other.position.z - aim.z;
    const far = x * x + z * z;
    const ties = far === nearest && found >= 0;
    if (
      far > nearest ||
      (ties && !before(other.position, ofCharacter(sim.characters, found).position))
    )
      continue;
    // The line last: a ray costs far more than the rest.
    if (!hasLine(sim, archer, from, other)) continue;
    found = other.id;
    nearest = far;
  }
  return found;
}

// Written anew for each question, as the two above.
const level = { x: 0, y: 0, z: 0 };
const top = { x: 0, y: 0, z: 0 };

/**
 * The place at which a shot is levelled: the middle of the enemy that it is meant for (`markOf`),
 * or, for a shot that burns, the middle of a whole thing that burns, to whose top the eyes of the
 * archer have a clear line, that lies ahead of him and that is nearer to where he aims. `null` without one. It gives the same
 * object, filled again.
 */
export function levelAt(
  sim: RunningSim,
  archer: SimCharacter,
  from: Point,
  aim: { readonly x: number; readonly z: number } | null,
  within: number,
  burns: boolean,
  told: ((character: number) => boolean) | null = null,
): Point | null {
  const mark = markOf(sim, archer, from, aim, within, told);
  let found: Point | null = null;
  let nearest = within * within;
  if (!aim) return found;
  if (mark >= 0) {
    const { position, stats } = ofCharacter(sim.characters, mark);
    level.x = position.x;
    level.y = position.y + stats.height / 2;
    level.z = position.z;
    found = level;
    nearest =
      (position.x - aim.x) * (position.x - aim.x) + (position.z - aim.z) * (position.z - aim.z);
  }
  const { burnables } = sim;
  if (!burns || !burnables) return found;
  // By where they stand, so that of two as near the list of the room decides nothing.
  for (let at = 0; at < burnables.order.length; at += 1) {
    const thing = burnables.order[at] ?? 0;
    const place = burnables.places[thing];
    const over = burnables.tops[thing];
    // A door is never the mark of a shot.
    if (!place || !over || place.doorway !== undefined) continue;
    if (burnables.stage[thing] !== 'whole') continue;
    const x = place.position.x - aim.x;
    const z = place.position.z - aim.z;
    const far = x * x + z * z;
    if (far > nearest || (found !== null && far === nearest)) continue;
    // One beside him or behind him would bend the shot down that he looses the other way.
    const ahead =
      (place.position.x - from.x) * (aim.x - from.x) +
      (place.position.z - from.z) * (aim.z - from.z);
    if (ahead <= 0) continue;
    // Just over its top, for a line that ends on the face of its box meets it.
    top.x = over.x;
    top.y = over.y + CLEARANCE;
    top.z = over.z;
    eyes.x = from.x;
    eyes.y = from.y + archer.stats.eyeHeight;
    eyes.z = from.z;
    if (!sim.world.lineOfSight(eyes, top)) continue;
    level.x = place.position.x;
    level.y = place.position.y + place.height / 2;
    level.z = place.position.z;
    found = level;
    nearest = far;
  }
  return found;
}

/** The least distance over which a shot is levelled at its mark, in metres. */
const LEAST_AWAY = 0.5;

/**
 * How far a shot goes up for each metre along the floor, from the height `eye` over the feet at
 * `from` to the place that it is levelled at; level without one.
 */
export function slopeTo(from: Point, eye: number, at: Point | null): number {
  if (!at) return 0;
  const dx = at.x - from.x;
  const dz = at.z - from.z;
  const away = Math.max(LEAST_AWAY, Math.sqrt(dx * dx + dz * dz));
  return (at.y - eye) / away;
}

/** What a straight stretch of a shot comes to, as shares of it. `meet` writes it anew. */
export const met = {
  /** Where it reaches the bottom of the room, or Infinity. */
  floor: Infinity,
  /** Where stone or that bottom stops it, or Infinity. */
  stone: Infinity,
  /** The first body in its way, or `null`, and where it enters that one. */
  struck: null as RunningCharacter | null,
  nearest: Infinity,
};

/**
 * Writes into `met` what a shot of `owner` comes to on its way from `from` to `to`. It passes the
 * dead, its owner and whom `passes` says.
 */
export function meet(
  sim: RunningSim,
  from: Point,
  to: Point,
  owner: number,
  passes: (sim: RunningSim, other: RunningCharacter) => boolean,
): void {
  // The bottom of the room stops it as stone does.
  const { bottom } = sim;
  const floor = to.y < bottom ? (from.y - bottom) / (from.y - to.y) : Infinity;
  const stone = Math.min(floor, sim.world.ray(from, to));
  let struck: RunningCharacter | null = null;
  let nearest = Infinity;
  for (const other of sim.characters) {
    if (other.dead || other.id === owner) continue;
    if (passes(sim, other)) continue;
    const share = entersBody(from, to, other.position, other.stats);
    if (share > 1 || share > nearest) continue;
    if (struck && share === nearest && !before(other.position, struck.position)) continue;
    struck = other;
    nearest = share;
  }
  met.floor = floor;
  met.stone = stone;
  met.struck = struck;
  met.nearest = nearest;
}
