// Generated from schemas/character.schema.json by `make contracts`. Do not edit.

/**
 * Someone who fights, such as the Warrior: a body and what it can do.
 */
export interface Character {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * Characters of different sides are enemies.
   */
  side: 'adventurers' | 'greenskins';
  /**
   * The radius of the upright cylinder that is the body, in metres.
   */
  radius: number;
  /**
   * How tall the body is, in metres.
   */
  height: number;
  /**
   * How high the eyes are above the feet, in metres.
   */
  eyeHeight: number;
  /**
   * The most health, and the health at the start. No unit.
   */
  health: number;
  /**
   * The most energy, and the energy at the start. No unit.
   */
  energy: number;
  /**
   * How fast it moves at each pace, in metres a second.
   */
  speed: {
    /**
     * Sneaking, in metres a second.
     */
    sneak: number;
    /**
     * Walking, in metres a second.
     */
    walk: number;
    /**
     * Running, in metres a second.
     */
    run: number;
  };
  /**
   * How fast it turns, in degrees a second.
   */
  turnSpeed: number;
  /**
   * What it can see.
   */
  sight: {
    /**
     * The whole angle of the sight cone, in degrees, centred on the facing.
     */
    cone: number;
    /**
     * How far a fully lit body is seen inside the cone, in metres.
     */
    lit: number;
    /**
     * How far an unlit body is seen inside the cone, in metres.
     */
    dark: number;
    /**
     * How near a body is seen on any side, in metres.
     */
    around: number;
  };
  /**
   * Multiplies the reach of every noise for this listener. No unit: 1 is normal.
   */
  hearing: number;
  /**
   * Its raised guard.
   */
  guard: {
    /**
     * The whole angle in front that the guard covers, in degrees.
     */
    arc: number;
    /**
     * Multiplies the guard cost of a blocked skill. No unit.
     */
    costFactor: number;
  };
  /**
   * Its dodge.
   */
  dodge: {
    /**
     * The energy a dodge costs. No unit.
     */
    energy: number;
    /**
     * How far a dodge covers, in metres.
     */
    distance: number;
    /**
     * How long the movement of a dodge takes, in seconds.
     */
    duration: number;
    /**
     * How long no hit lands, from the start of the dodge, in seconds.
     */
    invulnerable: number;
    /**
     * How long it cannot act after the movement, in seconds.
     */
    recovery: number;
  };
  /**
   * The skills it has, by id.
   */
  skills: string[];
}
