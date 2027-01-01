// What a level of difficulty (content/levels/) does to a character: factors on the enemies, and one on
// what the player and his allies take from a blow, put on them as the setup of a run is made
// (`setupOf`, which also gives the player what the level has him carry). The simulation knows of no
// level: it is given the numbers that came of it. No engine here, so that tests run it in Node.
import type { Character, Level, Personality } from '@mastema/contracts';
import type { Stats } from '@mastema/sim';
import { TICKS_PER_SECOND } from '@mastema/sim';

/** Every class is of the adventurers, so whoever is of this side is an enemy of each. */
const ENEMIES: Character['side'] = 'greenskins';

/** The least and the most of a number, as its schema states them. */
type Bounds = readonly [least: number, most: number];
const HEALTH: Bounds = [1, 1000];
const ENERGY: Bounds = [1, 1000];
/** Its schema takes 0, but whoever acted on what happens now would cheat: one tick at the least. */
const REACTION: Bounds = [1 / TICKS_PER_SECOND, 2];
const SHARE: Bounds = [0, 1];
const RESIST: Bounds = [0, 10];

/**
 * A number times a factor, within its bounds. A factor of 1 gives the number as it was, bit for bit,
 * and a number that lies under its least is not raised to it.
 */
function times(value: number, factor: number, [least, most]: Bounds): number {
  if (factor === 1) return value;
  return Math.min(most, Math.max(Math.min(least, value), value * factor));
}

/** The same for a number that is kept whole. */
function wholeTimes(value: number, factor: number, bounds: Bounds): number {
  return factor === 1 ? value : Math.round(times(value, factor, bounds));
}

/** Whether the character is an enemy of the player. */
export const isEnemy = ({ side }: Pick<Character, 'side'>): boolean => side === ENEMIES;

/** One who is no enemy, with what he takes from a blow on this level. */
function sheltered<C extends Stats>(character: C, factor: number): C {
  if (factor === 1) return character;
  const { slash, pierce, blunt } = character.resists;
  return {
    ...character,
    // Spread first, so that the keys keep their order: the fingerprint is taken of the text.
    resists: {
      ...character.resists,
      slash: times(slash, factor, RESIST),
      pierce: times(pierce, factor, RESIST),
      blunt: times(blunt, factor, RESIST),
    },
  };
}

export interface Fighter<C extends Stats = Character> {
  readonly character: C;
  readonly personality: Personality;
}

/**
 * A character and its personality as they are on this level. The player and his allies keep their
 * personality, and so their bot does: of them only what a blow takes changes (`harmTaken`).
 */
export function onLevel<C extends Stats>(
  level: Level,
  character: C,
  personality: Personality,
): Fighter<C> {
  if (!isEnemy(character)) {
    return { character: sheltered(character, level.harmTaken), personality };
  }
  const { health, energy } = character;
  return {
    character: {
      ...character,
      health: wholeTimes(health, level.health, HEALTH),
      energy: wholeTimes(energy, level.energy, ENERGY),
    },
    personality:
      personality.brain === 'dummy'
        ? personality
        : {
            ...personality,
            reaction: times(personality.reaction, level.reaction, REACTION),
            timingError: times(personality.timingError, level.timingError, SHARE),
            lapses: times(personality.lapses, level.lapses, SHARE),
            courage: times(personality.courage, level.courage, SHARE),
          },
  };
}
