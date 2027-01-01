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
    /**
     * How far away a lit light that it does not expect is noticed, in metres.
     */
    flame: number;
    /**
     * How much later it reads what it sees at light level 0, in seconds. Less in more light.
     */
    readsLate: number;
  };
  /**
   * Multiplies the reach of every noise for this listener. No unit: 1 is normal.
   */
  hearing: number;
  /**
   * Multiplies the noise of its steps, at every pace, and of its dodge. Not that of the work of its hand, of its fighting or of its fall. No unit: 1 is normal, 0 is silent.
   */
  tread: number;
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
    /**
     * How long a parry of its own staggers the attacker, in seconds.
     */
    parryStagger: number;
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
   * Where it holds a light, from its feet and by the way it faces. On the floor it is nearer to its middle than the radius of its body, so that the light is never inside a wall.
   */
  carry: {
    /**
     * In front, in metres; behind when less than 0.
     */
    forward: number;
    /**
     * To its left, in metres; to its right when less than 0.
     */
    left: number;
    /**
     * Above its feet, in metres.
     */
    height: number;
  };
  /**
   * The skills it has, by id.
   */
  skills: string[];
  /**
   * Whether it has a shield, which some skills need.
   */
  shield: boolean;
  /**
   * How well it stands up to the stagger of a blow. It changes neither the stagger of a parry nor that of a broken guard.
   */
  poise: {
    /**
     * Multiplies the stagger of a blow. No unit: 1 is the skill's own, 0 is none.
     */
    factor: number;
    /**
     * The shortest stagger of a blow that shows, in seconds, before the factor. A shorter one is ignored.
     */
    least: number;
  };
  /**
   * Multiplies the damage of a blow for each kind of harm. Harm from an effect is not scaled.
   */
  resists: {
    /**
     * For a cut. No unit: 1 takes it whole.
     */
    slash: number;
    /**
     * For a thrust or an arrow. No unit: 1 takes it whole.
     */
    pierce: number;
    /**
     * For a crushing blow. No unit: 1 takes it whole.
     */
    blunt: number;
  };
  /**
   * What it carries into a fight and can run out of.
   */
  supplies: {
    /**
     * What it can carry to loose, one entry for each kind. Its hand takes none of a kind that has no entry here.
     */
    ammunition: {
      /**
       * The ammunition, by id.
       */
      kind: string;
      /**
       * How many of this kind it has at the start, as a count.
       */
      count: number;
      /**
       * How many of this kind it can carry, as a count. With that many its hand takes no more.
       */
      most: number;
    }[];
    /**
     * The bandages it has at the start, as a count.
     */
    bandages: number;
  };
  /**
   * How much it fears fire. All 0 for one that has no fear of it. A run without any fire leaves the key out.
   */
  fearsFire: {
    /**
     * How far from the flame of a fire that it has seen it keeps, in metres, seen from above. One with more than 0 also runs as it burns.
     */
    keeps: number;
    /**
     * How near a fire that it has seen adds to its fear, in metres.
     */
    near: number;
    /**
     * What such a fire adds to its fear, which is from 0 to 1. No unit.
     */
    fear: number;
  };
}
