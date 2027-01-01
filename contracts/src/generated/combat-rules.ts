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
     * The energy that a guard costs a second once it has been up for `atLeast`. None returns while it is up.
     */
    drain: number;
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
   * What the rules of fire are beyond the kinds of things that burn (burnables/). Only a run with a fire has these: a light that burns, or a thing that can.
   */
  fire: {
    /**
     * How one who stands in the flames of a light or a thing catches fire.
     */
    catches: {
      /**
       * How long one stands in flames without leaving them until one catches, in seconds.
       */
      after: number;
      /**
       * The id of the effect in effects/ that one then has. It starts anew on every tick in the flames, so it harms and runs out only out of them.
       */
      effect: string;
      /**
       * The id of the source in light-sources/ that the light of one who burns has.
       */
      light: string;
    };
    /**
     * How many lights wait, dark, in a run with a fire, to be lent to the things and the creatures that burn, as a count. The picture has its lights from the load on: save and reload after a change.
     */
    lights: number;
    /**
     * How near a fire a whole thing warms, from middle to middle seen from above, in metres.
     */
    heat: number;
    /**
     * How far apart in height the two flames may be at the most, in metres, for one fire to warm a thing or to share a light with it: so neither reaches to another storey.
     */
    rise: number;
    /**
     * How near a whole thing a lit torch that comes down sets it alight, from its middle seen from above, in metres.
     */
    landed: number;
    /**
     * How near the fire by which a light burns another thing that catches, or a creature that burns, shares that light, from middle to middle seen from above, in metres.
     */
    share: number;
    /**
     * How much the brightness and the reach of a shared light grow with each thing or creature more that shares it, as a share of those of one. No unit.
     */
    grows: number;
    /**
     * The most that the brightness and the reach of a shared light grow to, as a share of those of one. No unit.
     */
    most: number;
    /**
     * How fast a shared light grows and shrinks, in shares of those of one a second.
     */
    swells: number;
    /**
     * How fast a shared light goes to another of its things when the one by which it stands is burnt, in metres a second. The picture draws nothing faster on its way.
     */
    glides: number;
    /**
     * How an arrow or a bolt is lit at a fire, and what one that burns does.
     */
    arrow: {
      /**
       * Lighting the next arrow at a fire with a free hand.
       */
      kindle: {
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
       * The id of the effect in effects/ that one has whose next arrow burns. It is gone with the arrow that is loosed, or when its time is over.
       */
      effect: string;
      /**
       * How long a burning arrow burns where it comes to rest, in seconds.
       */
      burns: number;
      /**
       * How far beside a whole thing, and how far over its top, an arrow that comes to rest sets it alight, in metres.
       */
      near: number;
    };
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
     * Striking a light with the flint on a dark light that stays where it is and can be lit, or on the dark torch in the hand. Whoever no brain commands has a flint.
     */
    flint: {
      /**
       * How long it takes, in seconds.
       */
      seconds: number;
      /**
       * How far it is heard by a listener of normal hearing while it lasts, in metres.
       */
      noise: number;
    };
    /**
     * Putting the torch in the hand away, which puts it out, or taking it again. It is silent.
     */
    swap: {
      /**
       * How long it takes, in seconds.
       */
      seconds: number;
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
