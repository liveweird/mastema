// The ways out of a run, and what ends one (docs/design/simulation.md#leaving): where one of a side
// stands to leave, and whether one has. A run with one is over when one has left or nobody of their
// side lives, and the death of all others ends nothing. The hand does the leaving (`combat/hand.ts`).
import type { RoomExit } from '@mastema/contracts';

import { contested, copyOf, type SimCharacter } from './characters';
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

/** Writes into `out` where the hand works an exit: over its place, at the height of his eyes. */
export function exitHandle(
  { position }: RoomExit,
  eyeHeight: number,
  out: { x: number; y: number; z: number },
): Point {
  out.x = position.x;
  out.y = position.y + eyeHeight;
  out.z = position.z;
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
