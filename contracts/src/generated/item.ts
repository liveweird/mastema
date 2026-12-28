// Generated from schemas/item.schema.json by `make contracts`. Do not edit.

/**
 * Something that is carried and used up, such as a potion. It is no skill: it has no key among them.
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
   * How many of it one can carry, as a count.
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
   * The health it gives back, never above the most, in whole points. No unit.
   */
  heals: number;
}
