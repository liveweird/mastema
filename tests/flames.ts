// Where the flames of a pile are and how far they reach: asked of the templates (`piles.test.ts`)
// and of the dungeons (`proof/piles.ts`).
import { BURNABLES, CHARACTERS, entry, LIGHT_SOURCES, PIECES } from '../apps/game/src/content';
import { reachOf } from '../packages/sim/src/fires';

interface Point {
  readonly x: number;
  readonly z: number;
}

const { burns } = entry(LIGHT_SOURCES, 'wood-fire');
if (!burns) throw new Error('The fire of a thing that burns must burn');

/** How far the flames of a thing reach at their height, as `reachesHeight` asks. */
export const RADIUS = burns.radius;

/** How high over the floor the flame of a thing of a kind stands. */
export const flameOf = (kind: string): number => {
  const { piece, light } = entry(BURNABLES, kind);
  return (
    Math.max(...entry(PIECES, piece).boxes.map(({ centre, size }) => centre.y + size.y / 2)) +
    light.above
  );
};

/** The widest body of the game. */
export const WIDEST = Object.values(CHARACTERS).reduce((a, b) => (b.radius > a.radius ? b : a));
/** The flames as far as they reach anybody. */
export const FLAMES = reachOf(burns, WIDEST.radius);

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
