// Generated from schemas/item.schema.json by `make contracts`. Do not edit.

/**
 * Something that is carried: a potion or an elixir, which is used up, a weapon, which is changed to and back and never spent, or a flask, which is thrown and used up. It is no skill: it has no key among them. It is drunk, wielded or thrown, exactly one.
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
  slot: 'potion' | 'elixir' | 'weapon' | 'oil';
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
  /**
   * How it is thrown and what it spills, or null for what is not thrown.
   */
  throw: null | FlaskThrow;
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
/**
 * How an item is thrown. It flies as a torch does, over bodies, breaks where it comes down and is spent as it leaves the hand.
 */
export interface FlaskThrow {
  /**
   * The id of the kind of thing that burns which lies where it breaks. No room states a thing of that kind.
   */
  spills: string;
  /**
   * How far it can be thrown, seen from above, in metres.
   */
  range: number;
  /**
   * How long it is in the air, in seconds.
   */
  seconds: number;
  /**
   * How far it is heard as it breaks, in metres.
   */
  noise: number;
}
