// Generated from schemas/ammunition.schema.json by `make contracts`. Do not edit.

/**
 * Something that is loosed at a target and flies there, such as an arrow.
 */
export interface Ammunition {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The name the player reads.
   */
  name: string;
  /**
   * How fast it flies, in metres a second.
   */
  speed: number;
  /**
   * How far it flies level before it goes down to the floor, in metres.
   */
  range: number;
  /**
   * The health a hit takes, before the resistance of the one hit: that of the skill that looses it is added. No unit.
   */
  damage: number;
  /**
   * The kind of harm of its damage, and of that which the skill that looses it adds.
   */
  harm: 'slash' | 'pierce' | 'blunt';
  /**
   * The energy a blocked hit takes from the defender, before its own factor: that of the skill that looses it is added. No unit.
   */
  guardCost: number;
  /**
   * How long a hit staggers, in seconds: the stagger of the skill that looses it is added.
   */
  stagger: number;
  /**
   * How often it can be picked up again after it has struck, by what it struck.
   */
  survives: {
    /**
     * The share that survives a hit on a body. No unit.
     */
    body: number;
    /**
     * The share that survives a hit on stone. No unit.
     */
    stone: number;
  };
  /**
   * The effects that a hit of it gives, after those of the skill that looses it.
   */
  gives: Gift[];
}
/**
 * One effect that a hit gives.
 */
export interface Gift {
  /**
   * The id of the effect.
   */
  effect: string;
  /**
   * hit: to whom it hits. critical: to whom it hits critically.
   */
  on: 'hit' | 'critical';
}
