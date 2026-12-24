// Generated from schemas/personality.schema.json by `make contracts`. Do not edit.

/**
 * How a brain fights. A character that the player controls has one too, for when a brain takes over.
 */
export type Personality = UtilityPersonality | DummyPersonality;

/**
 * A brain that scores its options and picks among the best.
 */
export interface UtilityPersonality {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * Which brain this is.
   */
  brain: 'utility';
  /**
   * How much each option counts.
   */
  weights: {
    /**
     * The weight of coming nearer. No unit.
     */
    approach: number;
    /**
     * The weight of going round the enemy. No unit.
     */
    circle: number;
    /**
     * The weight of backing away. No unit.
     */
    retreat: number;
    /**
     * The weight of its fastest attack. No unit.
     */
    attack: number;
    /**
     * The weight of its hardest attack. No unit.
     */
    heavyAttack: number;
    /**
     * The weight of an attack that interrupts. No unit.
     */
    interrupt: number;
    /**
     * The weight of starting an attack to drop it. No unit.
     */
    feint: number;
    /**
     * The weight of raising the guard. No unit.
     */
    block: number;
    /**
     * The weight of dodging. No unit.
     */
    dodge: number;
  };
  /**
   * How long ago what it acts on happened, in seconds.
   */
  reaction: number;
  /**
   * How often it scores its options, in seconds.
   */
  decideEvery: number;
  /**
   * It picks among the options whose score is within this share of the best. No unit.
   */
  randomness: number;
  /**
   * The share of the blows that it means to parry, if it can. No unit.
   */
  parryShare: number;
  /**
   * How far off its timed answers can be, in seconds.
   */
  timingError: number;
  /**
   * The share of threats that it does not answer. No unit.
   */
  lapses: number;
  /**
   * The share of its health under which retreat gains weight. No unit.
   */
  courage: number;
  /**
   * How far from its enemy it likes to stand, centre to centre, in metres.
   */
  keepDistance: number;
  /**
   * Whether it goes to look for enemies while it knows of none, instead of staying at its post.
   */
  roams: boolean;
}
/**
 * A brain that only repeats its attacks, and never moves or turns.
 */
export interface DummyPersonality {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * Which brain this is.
   */
  brain: 'dummy';
  /**
   * How often it starts the next of its skills, in seconds.
   */
  everySeconds: number;
}
