// Generated from schemas/item.schema.json by `make contracts`. Do not edit.

/**
 * Something that is carried: a potion or an elixir, which is used up, or a weapon, which is changed to and back and never spent. It is no skill: it has no key among them. It is drunk or wielded, never both.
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
  slot: 'potion' | 'elixir' | 'weapon';
  /**
   * How many items of its slot one can carry, of whichever kind, as a count. All items of a slot state the same.
   */
  most: number;
  /**
   * What drinking it takes and does, or null for what is not drunk.
   */
  drink: null | Drink;
  /**
   * What changing to it takes and does, or null for what is no weapon.
   */
  wield: null | Wield;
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
/**
 * What changing to a weapon takes and does. It fits one who has every skill that it replaces.
 */
export interface Wield {
  /**
   * How long the hand takes to change to it, and from it back, in seconds.
   */
  seconds: number;
  /**
   * Each skill that it replaces, with the one that it gives at that place.
   *
   * @minItems 1
   * @maxItems 6
   */
  skills:
    | [Swap]
    | [Swap, Swap]
    | [Swap, Swap, Swap]
    | [Swap, Swap, Swap, Swap]
    | [Swap, Swap, Swap, Swap, Swap]
    | [Swap, Swap, Swap, Swap, Swap, Swap];
}
/**
 * One skill that gives way to another while a weapon is held.
 */
export interface Swap {
  /**
   * The id of the skill that it replaces.
   */
  for: string;
  /**
   * The id of the skill that it gives at that place. It looses no arrow.
   */
  skill: string;
}
