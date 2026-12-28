// The finds of a run and what is carried of them (docs/adr/0013-what-is-found-and-carried.md): where
// each find lies, who has taken it, and how many potions each character carries. A find is only
// there or gone: nothing is in its way and nobody senses it. The hand does the taking and the
// drinking (`combat/hand.ts`).
import type { Item, RoomFind } from '@mastema/contracts';

import { type CharacterSpawn, copyOf } from './characters';
import type { RunningSim, Sim, SimRules } from './sim';

export interface Finds {
  /** For each character, by id, how many potions he carries. Plain data, for the hash. */
  readonly potions: number[];
  /** What the run has lying on its floors. */
  readonly places: readonly RoomFind[];
  /** For each of them, the id of the one who took it, or -1 while it lies there. Plain data too. */
  readonly takenBy: number[];
}

/**
 * The finds and potions of a new run, or `null` for one without a find in which nobody carries any,
 * which hashes nothing of them. It throws for a potion without the rules of one, and for a count that
 * nobody can carry.
 */
export function createFinds(
  characters: readonly CharacterSpawn[],
  places: readonly RoomFind[] = [],
  rules: SimRules | undefined,
): Finds | null {
  const potions = characters.map((spawn) => spawn.potions ?? 0);
  if (places.length === 0 && potions.every((count) => count === 0)) return null;
  for (const { item } of places) {
    if (!rules?.items?.[item]) throw new Error(`A find needs the rules of its item, the ${item}`);
  }
  const [potion] = Object.values(rules?.items ?? {});
  if (!potion) throw new Error('A run with a potion needs the rules of one');
  if (!potions.every((count) => Number.isInteger(count) && count >= 0 && count <= potion.most)) {
    throw new Error(`Nobody can carry so many potions: ${potions.join(', ')}`);
  }
  return { potions, places: copyOf(places), takenBy: places.map(() => -1) };
}

/** How many potions a character carries. */
export const potionsOf = (sim: Sim, character: number): number =>
  (sim as RunningSim).finds?.potions[character] ?? 0;

/** Who has taken a find of the run, -1 while it lies there, or `null` where there is no such one. */
export const findOf = (sim: Sim, find: number): number | null =>
  (sim as RunningSim).finds?.takenBy[find] ?? null;

/** The id of the item of a find of the run, or `null` where there is no such one. */
export const itemOfFind = (sim: Sim, find: number): string | null =>
  (sim as RunningSim).finds?.places[find]?.item ?? null;

/** Whether a character has room for one more of what lies there. */
export const canCarry = (sim: RunningSim, character: number, { item }: RoomFind): boolean =>
  potionsOf(sim, character) < (sim.rules?.items?.[item]?.most ?? 0);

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
