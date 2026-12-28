// The finds of a run and what is carried of them (docs/adr/0013-what-is-found-and-carried.md): where
// each find lies, who has taken it, and which items each character carries. A find is only there or
// gone: nothing is in its way and nobody senses it. The hand does the taking and the drinking
// (`combat/hand.ts`).
import type { Item, RoomFind } from '@mastema/contracts';

import { type CharacterSpawn, copyOf } from './characters';
import type { RunningSim, Sim, SimRules } from './sim';

export interface Finds {
  /**
   * For each character, by id, the ids of the items that he carries, in the order in which he got
   * them. Plain data, for the hash.
   */
  readonly carried: string[][];
  /** What the run has lying on its floors. */
  readonly places: readonly RoomFind[];
  /** For each of them, the id of the one who took it, or -1 while it lies there. Plain data too. */
  readonly takenBy: number[];
}

/** The rules of an item by its id. It throws for one that the rules do not hold. */
function rulesOfItem(rules: SimRules | undefined, id: string): Item {
  const item = rules?.items?.[id];
  if (!item) throw new Error(`A find, or one who carries it, needs the rules of the item ${id}`);
  return item;
}

/** How many of a list of items are of a slot. */
function countIn(rules: SimRules | undefined, list: readonly string[], slot: Item['slot']): number {
  let count = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (rules?.items?.[list[i] ?? '']?.slot === slot) count += 1;
  }
  return count;
}

/**
 * The finds and what is carried in a new run, or `null` for one without a find in which nobody
 * carries anything, which hashes nothing of them. It throws for an item without its rules, and for
 * more of a slot than anybody can carry.
 */
export function createFinds(
  characters: readonly CharacterSpawn[],
  places: readonly RoomFind[] = [],
  rules: SimRules | undefined,
): Finds | null {
  const carried = characters.map((spawn) => [...(spawn.carries ?? [])]);
  if (places.length === 0 && carried.every((list) => list.length === 0)) return null;
  for (const { item } of places) rulesOfItem(rules, item);
  for (const list of carried) {
    for (const id of list) {
      const { slot, most } = rulesOfItem(rules, id);
      if (countIn(rules, list, slot) > most) {
        throw new Error(`Nobody can carry so many of the slot ${slot}: ${list.join(', ')}`);
      }
    }
  }
  return { carried, places: copyOf(places), takenBy: places.map(() => -1) };
}

/** How many of an item a character carries. */
export function carriedOf(sim: Sim, character: number, item: string): number {
  const list = (sim as RunningSim).finds?.carried[character];
  let count = 0;
  for (let i = 0; list && i < list.length; i += 1) if (list[i] === item) count += 1;
  return count;
}

/** The id of the first item of a slot that a character carries, or `null`. */
export function carriedIn(sim: Sim, character: number, slot: Item['slot']): string | null {
  const { finds, rules } = sim as RunningSim;
  const list = finds?.carried[character];
  for (let i = 0; list && i < list.length; i += 1) {
    const id = list[i];
    if (id !== undefined && rules?.items?.[id]?.slot === slot) return id;
  }
  return null;
}

/** Who has taken a find of the run, -1 while it lies there, or `null` where there is no such one. */
export const findOf = (sim: Sim, find: number): number | null =>
  (sim as RunningSim).finds?.takenBy[find] ?? null;

/** The id of the item of a find of the run, or `null` where there is no such one. */
export const itemOfFind = (sim: Sim, find: number): string | null =>
  (sim as RunningSim).finds?.places[find]?.item ?? null;

/** Whether a character has room for one more of what lies there. */
export function canCarry(sim: RunningSim, character: number, { item }: RoomFind): boolean {
  const rules = sim.rules?.items?.[item];
  if (!rules) return false;
  const list = sim.finds?.carried[character] ?? [];
  return countIn(sim.rules, list, rules.slot) < rules.most;
}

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
