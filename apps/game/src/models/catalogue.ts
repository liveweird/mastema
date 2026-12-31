// Whom the model browser shows: every character of content, in the order of its table. The title
// reads it (options.ts), so it takes nothing of the simulation. No engine, so that tests run it in
// Node.
import type { Character, Look } from '@mastema/contracts';

import { CHARACTERS, entry, LOOKS } from '../content';

export interface Model {
  /** The character's id: what the address names (`models=`). */
  readonly id: string;
  /** As the list names it. */
  readonly name: string;
  readonly character: Character;
  readonly look: Look;
  /** Whether it is drawn as the player's own figure is: the classes alone. */
  readonly own: boolean;
}

/** `orc-brute` reads "Orc brute". */
const nameOf = (id: string): string =>
  `${id.charAt(0).toUpperCase()}${id.slice(1).replaceAll('-', ' ')}`;

export const MODELS: readonly Model[] = Object.values(CHARACTERS).map((character) => ({
  id: character.id,
  name: nameOf(character.id),
  character,
  look: entry(LOOKS, character.id),
  own: character.side === 'adventurers',
}));

/** The model of this id, or the first where there is none. */
export function modelNamed(id: string | null): Model {
  const found = MODELS.find((model) => model.id === id) ?? MODELS[0];
  if (!found) throw new Error('content/ has no character');
  return found;
}
