// Generated from schemas/skill.schema.json by `make contracts`. Do not edit.

/**
 * Something a character does to hurt an enemy, such as Cleave.
 */
export interface Skill {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The name the player reads.
   */
  name: string;
  /**
   * Where it lands.
   */
  aim: SectorAim | CircleAim;
  /**
   * instant: the area follows the facing until commitment. delayed: the area lies fixed on the floor from the first tick.
   */
  timing: 'instant' | 'delayed';
  /**
   * How long before it can hit, in seconds.
   */
  windup: number;
  /**
   * How long it can hit, in seconds.
   */
  active: number;
  /**
   * How long after that before the character is free, in seconds.
   */
  recovery: number;
  /**
   * The energy it costs, taken at commitment. No unit.
   */
  energy: number;
  /**
   * The health a hit takes. No unit.
   */
  damage: number;
  /**
   * The energy a blocked hit takes from the defender, before its own factor. No unit.
   */
  guardCost: number;
  /**
   * How long a hit staggers, in seconds.
   */
  stagger: number;
  /**
   * Whether it stops a committed attack.
   */
  interrupts: boolean;
  /**
   * How long before it can be used again, in seconds. 0 for no wait.
   */
  cooldown: number;
  /**
   * The share of its walking speed at which the character can still move while using it. No unit.
   */
  walkShare: number;
  /**
   * How far the character leaps forward in the active phase, in metres.
   */
  leap: number;
}
/**
 * A part of a circle in front of the character, centred on its facing.
 */
export interface SectorAim {
  /**
   * cone: whatever is in it. target: it turns to the current target by itself.
   */
  kind: 'cone' | 'target';
  /**
   * From the centre of the attacker to the far edge of the area, in metres.
   */
  reach: number;
  /**
   * The whole angle of the area, in degrees.
   */
  arc: number;
}
/**
 * A circle on the floor.
 */
export interface CircleAim {
  /**
   * A circle around the point aimed at.
   */
  kind: 'circle';
  /**
   * The radius of the area, in metres.
   */
  radius: number;
  /**
   * The farthest the centre of the area can be from the centre of the attacker, in metres.
   */
  range: number;
}
