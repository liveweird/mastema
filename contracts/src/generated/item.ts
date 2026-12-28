// Generated from schemas/item.schema.json by `make contracts`. Do not edit.

/**
 * Something that is carried and used up, such as a potion or an elixir. It is no skill: it has no key among them. Drinking it heals, gives an effect or both.
 */
export interface Item {
  /**
   * The name that other content and code use for this. The file has the same name. No skill has it.
   */
  id: string;
  /**
   * The name the player reads.
   */
  name: string;
  /**
   * The id of the piece by which it is drawn where it lies.
   */
  piece: string;
  /**
   * Where it is carried. Each slot has its own key, and all items of one slot share its room.
   */
  slot: 'potion' | 'elixir';
  /**
   * How many items of its slot one can carry, of whichever kind, as a count. All items of a slot state the same.
   */
  most: number;
  drink: Drink;
}
/**
 * What drinking it takes and does.
 */
export interface Drink {
  /**
   * How long the hand takes to drink it, in seconds. It is spent as that ends.
   */
  seconds: number;
  /**
   * The health it gives back, never above the most, in whole points. No unit. Null for one that heals nothing.
   */
  heals: null | number;
  /**
   * The id of the effect that lies on the drinker once it is drunk, or null for one that gives none.
   */
  gives: null | string;
}
