// Generated from schemas/combat-rules.schema.json by `make contracts`. Do not edit.

/**
 * The numbers of combat that are the same for every character and skill.
 */
export interface CombatRules {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The share of the windup after which an attack is committed. No unit.
   */
  commitmentShare: number;
  /**
   * A hit from behind, which no guard covers.
   */
  rear: {
    /**
     * The whole angle behind a character that counts as its rear, in degrees.
     */
    arc: number;
    /**
     * Multiplies the damage of a hit from the rear. No unit.
     */
    damage: number;
  };
  /**
   * A raised guard.
   */
  guard: {
    /**
     * The share of its walking speed at which a guarding character moves. No unit.
     */
    walkShare: number;
    /**
     * The share of the usual energy that returns while guarding. No unit.
     */
    energyShare: number;
    /**
     * How long a raised guard stays up at least, in seconds.
     */
    atLeast: number;
    /**
     * How long a broken guard staggers its owner, in seconds.
     */
    breakStagger: number;
  };
  /**
   * A hit that meets a guard just raised.
   */
  parry: {
    /**
     * How long from raising the guard a hit is parried, in seconds.
     */
    window: number;
    /**
     * How long the guard must have been down for the window to open, in seconds.
     */
    rearm: number;
    /**
     * How long a parry staggers the attacker, in seconds.
     */
    stagger: number;
  };
  /**
   * Dropping an attack before commitment.
   */
  feint: {
    /**
     * The energy it costs. No unit.
     */
    energy: number;
    /**
     * How long before the character is free, in seconds.
     */
    recovery: number;
  };
  /**
   * How energy returns.
   */
  energy: {
    /**
     * The energy that returns each second. No unit.
     */
    perSecond: number;
    /**
     * How long after spending before it returns, in seconds.
     */
    delay: number;
  };
  /**
   * How long a skill or a dodge that cannot start yet waits, in seconds.
   */
  buffer: number;
  /**
   * The largest angle between the facing and the way of movement at which a character can run, in degrees.
   */
  runAngle: number;
  /**
   * How near the point aimed at an enemy must be to be the target, in metres.
   */
  targetRadius: number;
}
