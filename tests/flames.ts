// How near the flames of a pile a guard's place may be: asked of the templates (`piles.test.ts`) and
// of the dungeons (`proof/piles.ts`).
import { CHARACTERS, entry, LIGHT_SOURCES } from '../apps/game/src/content';

interface Point {
  readonly x: number;
  readonly z: number;
}

/**
 * How far from the middle of a flame a body of a radius still stands in it, in metres. It is what
 * `reachOf` of the simulation says once enemies step out of flames (M8 step 5): take that then.
 */
const { burns } = entry(LIGHT_SOURCES, 'wood-fire');
const EDGE = 0.45;
const reachOf = (radius: number): number => Math.max(burns?.radius ?? 0, radius + EDGE);

/** The widest body of the game. */
export const WIDEST = Object.values(CHARACTERS).reduce((a, b) => (b.radius > a.radius ? b : a));
/** The flames as far as they reach anybody. */
export const FLAMES = reachOf(WIDEST.radius);

/**
 * Whether a place is in the flames of a pile or between two of its things, seen from above: near the
 * line from the one to the other. One who steps out of a flame goes by that fire alone, and from
 * there he could step into the other.
 */
export function isAtFlames(place: Point, [first, second = first]: readonly Point[]): boolean {
  if (!first || !second) return false;
  const [dx, dz] = [second.x - first.x, second.z - first.z];
  const along = ((place.x - first.x) * dx + (place.z - first.z) * dz) / (dx * dx + dz * dz || 1);
  const share = Math.min(1, Math.max(0, along));
  return Math.hypot(place.x - first.x - share * dx, place.z - first.z - share * dz) <= FLAMES;
}
