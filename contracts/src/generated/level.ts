// Generated from schemas/level.schema.json by `make contracts`. Do not edit.

/**
 * How hard a run is, put on its characters and personalities as the game makes the setup of a run: factors on the enemies, but for harmTaken, which is on the player and his allies, and what the player carries at the start. The personality of his bot is never touched. What a factor makes of a number is held within the bounds that the number's own schema states. Normal is every factor 1 and carries nothing.
 */
export interface Level {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: 'easy' | 'normal' | 'hard';
  /**
   * Multiplies the health of each enemy, rounded to a whole number. No unit: above 1 it takes more blows to fell, below 1 fewer.
   */
  health: number;
  /**
   * Multiplies the energy of each enemy, its stamina, rounded to a whole number. No unit: above 1 it strikes, guards and dodges longer before it is spent, below 1 it tires sooner.
   */
  energy: number;
  /**
   * Multiplies how long ago what an enemy acts on happened. No unit: above 1 its reflexes are slower and it is easier, below 1 quicker and harder. Never under one tick.
   */
  reaction: number;
  /**
   * Multiplies how far off the timing of an enemy's blocks, parries and dodges can be. No unit: above 1 it mistimes them more and is easier, below 1 less and is harder.
   */
  timingError: number;
  /**
   * Multiplies the share of the blows that an enemy lets pass without an answer. No unit: above 1 it is easier, below 1 harder. The share is at most 1.
   */
  lapses: number;
  /**
   * Multiplies the courage of an enemy. No unit: above 1 it backs away and flees later and is harder, below 1 sooner and is easier. Courage is at most 1.
   */
  courage: number;
  /**
   * Multiplies the resists of the player and of his allies, so what a blow or an arrow takes from them. No unit: above 1 it takes more and is harder, below 1 less and is easier. What an effect or a fall takes is not scaled.
   */
  harmTaken: number;
  /**
   * The ids of the items that the player carries as a run begins, one for each of them. No more of a slot than its items state as their most.
   *
   * @maxItems 8
   */
  carries:
    | []
    | [string]
    | [string, string]
    | [string, string, string]
    | [string, string, string, string]
    | [string, string, string, string, string]
    | [string, string, string, string, string, string]
    | [string, string, string, string, string, string, string]
    | [string, string, string, string, string, string, string, string];
}
