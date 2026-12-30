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
  /**
   * A hit on a character who is staggered. As one from the rear, it is critical.
   */
  staggered: {
    /**
     * Multiplies the damage of a hit on the staggered. No unit.
     */
    damage: number;
  };
  /**
   * Leaving a run by an exit with a free hand. It is all or nothing, at the end.
   */
  exit: {
    /**
     * How long it takes, in seconds.
     */
    seconds: number;
    /**
     * How far it is heard while it lasts, in metres.
     */
    noise: number;
  };
  /**
   * What the rules of things that burn are beyond their kinds (burnables/). Only a run with such things has these.
   */
  fire: {
    /**
     * The most things that give light while they burn, as a count. A run has as many dark lights to lend them as it has things, up to this. The picture has its lights from the load on: save and reload after a change.
     */
    lights: number;
  };
  /**
   * What the rules of a web are beyond those of a door. A web across a way is cut as a door is opened, and one over a thing likewise. Only a run with a web has these.
   */
  web: {
    /**
     * Burning a web with a lit torch in the hand, at any pace. It is all or nothing, at the end.
     */
    burn: {
      /**
       * How long it takes, in seconds.
       */
      seconds: number;
      /**
       * How far it is heard while it lasts, in metres.
       */
      noise: number;
    };
    /**
     * How far a web over a thing stands round the place of the thing, seen from above, in metres. A blow that reaches that far fells it.
     */
    radius: number;
  };
  /**
   * Opening or shutting a door with a free hand. It is all or nothing, at the end. The pace of the worker as the work begins settles which way it is done.
   */
  door: {
    /**
     * How long it takes, in seconds.
     */
    seconds: number;
    /**
     * How far it is heard while it lasts, in metres.
     */
    noise: number;
    /**
     * The same for one who sneaks, at either work.
     */
    quiet: {
      /**
       * How long it takes, in seconds.
       */
      seconds: number;
      /**
       * How far it is heard while it lasts, in metres.
       */
      noise: number;
    };
  };
  /**
   * What a character can do with a free hand.
   */
  hand: {
    /**
     * How far from the middle of its body it reaches, seen from above, in metres.
     */
    reach: number;
    /**
     * The whole angle in front in which it reaches, in degrees.
     */
    arc: number;
    /**
     * How far above its feet it reaches, in metres.
     */
    above: number;
    /**
     * How far below its feet it reaches, in metres.
     */
    below: number;
    /**
     * How long it takes to pick a thing up from the floor, in seconds.
     */
    pickUp: number;
  };
  /**
   * A blow lands only on one whose feet are no more than this above or below those of its striker, in metres. It says nothing of arrows.
   */
  blowHeight: number;
  /**
   * A fall: a body with nothing within a step under it goes straight down.
   */
  fall: {
    /**
     * How much faster it falls in each second, in metres per second.
     */
    gravity: number;
    /**
     * The deepest fall that does no harm and does not stagger, in metres.
     */
    safe: number;
    /**
     * The health that each metre beyond the safe depth costs. No unit.
     */
    damagePerMetre: number;
    /**
     * How long one who lands from deeper than the safe depth is staggered, in seconds.
     */
    stagger: number;
    /**
     * How far such a landing is heard, in metres. A shallower one is as loud as running.
     */
    noise: number;
  };
  /**
   * A torch out of the hand.
   */
  torch: {
    /**
     * How high above the floor the flame of one that lies burns, in metres.
     */
    lies: number;
    /**
     * A stagger of this long or longer makes the carrier let it fall, in seconds.
     */
    letGoStagger: number;
    /**
     * Putting out one that lies on the floor.
     */
    putOut: {
      /**
       * How long it takes, in seconds.
       */
      seconds: number;
      /**
       * How far it is heard by a listener of normal hearing, in metres.
       */
      noise: number;
    };
    /**
     * Throwing it at a point aimed at.
     */
    throw: {
      /**
       * The farthest it goes, in metres.
       */
      range: number;
      /**
       * How long it is in the air, in seconds.
       */
      seconds: number;
      /**
       * How far the noise of its landing is heard by a listener of normal hearing, in metres.
       */
      noise: number;
    };
  };
}
