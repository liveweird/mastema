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
    /**
     * The weight of running away from a fight that goes badly. No unit.
     */
    flee: number;
    /**
     * The weight of calling its allies. No unit.
     */
    call: number;
    /**
     * The weight of putting out a light. No unit.
     */
    snuff: number;
    /**
     * The weight of dressing its own wounds. No unit.
     */
    treat: number;
    /**
     * The weight of a skill that strengthens its user for a time. No unit.
     */
    buff: number;
    /**
     * The weight of going to pick up arrows for its quiver. No unit.
     */
    fetch: number;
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
   * How brave it is: the higher, the braver. No unit. It flees when its fear passes this. Below a share of its health that falls as courage rises, and is none at 1, it begins to back away: docs/design/ai.md has the formula.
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
  /**
   * For how long after it has seen an ally begin an attack on its foe it begins none of its own, in seconds.
   */
  waitsTurn: number;
  /**
   * How much shorter it waits its turn for each further ally near the fight, in seconds.
   */
  emboldened: number;
  /**
   * The share of the times that it goes for its foe's back, when an ally engages that foe. No unit: 0 never does.
   */
  flanks: number;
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
