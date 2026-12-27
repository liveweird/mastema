// The ways out of a run, and what ends one (docs/design/simulation.md#leaving): what closes each,
// where a hand works it, and whether one has left. A run with one is over when one has left or
// nobody of their side lives, and the death of all others ends nothing. The hand does the leaving
// (`combat/hand.ts`).
import type { RoomExit } from '@mastema/contracts';

import { contested, copyOf, type SimCharacter } from './characters';
import { onFace } from './doors';
import type { Point } from './world-query';

export interface Exits {
  readonly places: readonly RoomExit[];
  /** The id of the one who left, or `null` while nobody has. Plain data, for the hash. */
  left: number | null;
}

/** The ways out of a new run, or `null` for one without, which hashes nothing of them. */
export function createExits(places: readonly RoomExit[] | undefined): Exits | null {
  return places && places.length > 0 ? { places: copyOf(places), left: null } : null;
}

/** What is asked about a run here. */
interface Run {
  readonly characters: readonly SimCharacter[];
  readonly exits: Exits | null;
}

export const hasLeft = ({ exits }: Pick<Run, 'exits'>): boolean =>
  exits !== null && exits.left !== null;

/** Whether this is a way out for him: of his side, and no brain commands him. */
export const isWayOut = ({ side }: RoomExit, { stats, control }: SimCharacter): boolean =>
  control !== 'brain' && side === stats.side;

/**
 * Writes into `out` where the hand works an exit, for one who stands at `from` with its eyes `eye`
 * above its feet: on the face of what closes it, as on a door, but at the place nearest to him and
 * not in the middle. A grate is wide, and from beside its middle one who looks at its lock has the
 * middle too far aside.
 */
export function exitHandle(
  exit: RoomExit,
  from: Point,
  eye: number,
  out: { x: number; y: number; z: number },
): Point {
  const long = onFace(exit, from, eye, out);
  const half = exit.size[long] / 2;
  out[long] = Math.min(exit.centre[long] + half, Math.max(exit.centre[long] - half, from[long]));
  return out;
}

const isAlive = ({ dead }: SimCharacter): boolean => !dead;

/**
 * Whether those who live, by `lives`, decide the run. Without an exit: no two sides both have
 * someone alive. With one: one has left, or nobody of the side of an exit lives.
 */
export function isDecided(
  { characters, exits }: Run,
  lives: (character: SimCharacter) => boolean = isAlive,
): boolean {
  if (!exits) return !contested(characters, lives);
  return (
    exits.left !== null ||
    !characters.some(
      (character) =>
        lives(character) && exits.places.some(({ side }) => side === character.stats.side),
    )
  );
}

/**
 * Whether the run is over: decided, by a death or by one who left. From then on what is no blow takes
 * no health, so that who has won stands.
 */
export const isOver = (run: Run): boolean =>
  hasLeft(run) || (isDecided(run) && run.characters.some(({ dead }) => dead));
