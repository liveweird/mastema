// What is carried and used up (docs/adr/0013-what-is-found-and-carried.md): the potions of a run, by
// who carries them. The hand does the drinking (`combat/hand.ts`).
import type { Item } from '@mastema/contracts';

import type { CharacterSpawn } from './characters';
import type { RunningSim, Sim, SimRules } from './sim';

export interface Finds {
  /** For each character, by id, how many potions he carries. Plain data, for the hash. */
  readonly potions: number[];
}

/**
 * The potions of a new run, or `null` for one in which nobody carries any, which hashes nothing of
 * them. It throws for a potion without the rules of one, and for a count that nobody can carry.
 */
export function createFinds(
  characters: readonly CharacterSpawn[],
  rules: SimRules | undefined,
): Finds | null {
  const potions = characters.map((spawn) => spawn.potions ?? 0);
  if (potions.every((count) => count === 0)) return null;
  const [potion] = Object.values(rules?.items ?? {});
  if (!potion) throw new Error('A run with a potion needs the rules of one');
  if (!potions.every((count) => Number.isInteger(count) && count >= 0 && count <= potion.most)) {
    throw new Error(`Nobody can carry so many potions: ${potions.join(', ')}`);
  }
  return { potions };
}

/** How many potions a character carries. */
export const potionsOf = (sim: Sim, character: number): number =>
  (sim as RunningSim).finds?.potions[character] ?? 0;

/**
 * The place of an item among those of the rules, by which a hand keeps what it is at; -1 for what is
 * none.
 */
export const placeOfItem = ({ items }: SimRules, id: string): number =>
  items ? Object.keys(items).indexOf(id) : -1;

/** The item at a place among those of the rules. */
export function itemAt({ items }: SimRules, place: number): Item {
  const item = items && Object.values(items)[place];
  if (!item) throw new Error(`There is no item ${String(place)}`);
  return item;
}
