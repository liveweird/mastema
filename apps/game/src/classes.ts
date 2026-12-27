// The classes that the player can be (`class=`): each by its character, in content/characters/, and
// by the personality of its bot, in content/personalities/. No engine, so that tests run it in Node.

/** What the player's spawn takes from his class. */
export interface PlayerClass {
  readonly character: string;
  /** The bot. In the game it is read only when the panel or a test puts a brain in his place. */
  readonly personality: string;
}

export const CLASSES = {
  warrior: { character: 'warrior', personality: 'average-player' },
  rogue: { character: 'rogue', personality: 'average-rogue' },
  hunter: { character: 'hunter', personality: 'average-hunter' },
} as const satisfies Readonly<Record<string, PlayerClass>>;

/** The class of a URL that names none, or one that there is not. */
export const DEFAULT_CLASS = 'warrior';
