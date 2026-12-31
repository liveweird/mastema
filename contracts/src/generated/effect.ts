// Generated from schemas/effect.schema.json by `make contracts`. Do not edit.

/**
 * Something that lies on a character for a time, such as a wound, a poison or a strengthening.
 */
export interface Effect {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The name the player reads.
   */
  name: string;
  /**
   * What it multiplies each number of its character by. No unit: 1 leaves the number as it is. All multipliers of one number are multiplied.
   */
  multiplies: {
    /**
     * The speed at every pace. No unit.
     */
    speed: number;
    /**
     * How far a dodge covers. No unit.
     */
    dodgeDistance: number;
    /**
     * The windup of every skill. No unit.
     */
    windup: number;
    /**
     * The angle of the sight cone. No unit.
     */
    sightCone: number;
    /**
     * How far it sees, lit, in the dark and around itself. No unit.
     */
    sightRange: number;
    /**
     * The stagger that a blow gives it. No unit: 0 and no blow staggers it. A parry and a broken guard still do.
     */
    stagger: number;
  };
  /**
   * The health it takes over time; null for an effect that takes none.
   */
  harm: null | HarmOverTime;
  /**
   * How long it lies on its character, in seconds; null until it is treated. When it is given anew, this time starts again, and that to its next harm runs on.
   */
  lasts: null | number;
  /**
   * How many of it can lie on one character at once, as a count. At 1 it does not stack.
   */
  stacks: number;
  /**
   * Whether it is a wound, which its character feels in its courage.
   */
  wound: boolean;
  /**
   * Whether a bandage takes it away.
   */
  bandage: boolean;
  /**
   * Whether a dodge takes it away, as it starts.
   */
  rolledOut: boolean;
  /**
   * Whether its character can dodge while it lies on it.
   */
  canDodge: boolean;
}
/**
 * Health taken at intervals.
 */
export interface HarmOverTime {
  /**
   * The health that each of them on a character takes each time, in whole points. No unit.
   */
  health: number;
  /**
   * How long from one time to the next, in seconds.
   */
  every: number;
}
