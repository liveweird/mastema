// Generated from schemas/skill.schema.json by `make contracts`. Do not edit.

/**
 * Something a character does, such as Cleave, a shout or a bandaging.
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
  aim: SectorAim | CircleAim | LineAim | SelfAim;
  /**
   * instant: the area follows the facing until commitment. delayed: the area lies fixed on the floor from the first tick. channelled: after the windup it goes on working for its active time, again and again, until it is broken off.
   */
  timing: 'instant' | 'delayed' | 'channelled';
  /**
   * How long before it can hit, in seconds.
   */
  windup: number;
  /**
   * How long it can hit, or for a channelled skill how long it works, in seconds.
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
   * The health a hit takes, before the resistance of the one hit. A shot adds that of its ammunition. No unit.
   */
  damage: number;
  /**
   * The factor on its damage when the one hit is not alerted to the attacker as the blow lands: 1 for no difference. An arrow takes that of the skill that loosed it. No unit.
   */
  ambush: number;
  /**
   * Whether it is not heard: its windup and its active part are not loud, and a blow of it that gets through makes no noise of the attacker. The one hit is heard if he lives, and of one whom it kills it makes no noise. A blow that meets a guard is as loud as any other.
   */
  quiet: boolean;
  /**
   * Whether it puts out a flame: as it becomes active, of the flames in its area that can be put out, that nobody holds and that its user has a clear line to, the one nearest to the middle goes out. Of the floor of the area are the flames as high or as low as a hand on it gets. The work of it is heard as far as the skill itself.
   */
  quenches: boolean;
  /**
   * The energy a blocked hit takes from the defender, before its own factor. A shot adds that of its ammunition. No unit.
   */
  guardCost: number;
  /**
   * How long a hit staggers, in seconds. A shot adds that of its ammunition.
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
  /**
   * The kind of harm of its damage, which the resistances of a character scale. none: the skill harms nobody itself, as a shout, or a shot whose arrow does. All the damage of a shot is of the kind of its ammunition, whatever stands here.
   */
  harm: 'slash' | 'pierce' | 'blunt' | 'none';
  /**
   * Whether it needs the hand that holds a torch, as a blow of the shield or a bow does: a torch in that hand refuses the skill.
   */
  needsHand: boolean;
  /**
   * Whether it harms everyone in its area, friend or foe. Any other skill harms only foes.
   */
  reckless: boolean;
  /**
   * Whether it is a call to allies. Its noise carries as far as the rules of groups say.
   */
  call: boolean;
  /**
   * Whether it dresses the wounds of its user: it spends one bandage and takes away every effect that a bandage treats.
   */
  treats: boolean;
  /**
   * The id of the ammunition that it looses, one from the quiver at each use; null when it looses none.
   */
  ammunition: null | string;
  /**
   * What a channelled skill does while it works; null for every other.
   */
  channel: null | Channel;
  /**
   * The effects that it gives. A shot gives those of its ammunition too.
   */
  gives: Gift[];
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
/**
 * A straight line from the character the way it faces, as a shot goes.
 */
export interface LineAim {
  /**
   * A straight line.
   */
  kind: 'line';
  /**
   * How far along the line it is aimed at the most, in metres.
   */
  length: number;
  /**
   * How far off its aim what it looses can fly to either side, in degrees.
   */
  scatter: number;
}
/**
 * The character itself.
 */
export interface SelfAim {
  /**
   * Its own user.
   */
  kind: 'self';
}
/**
 * The work of a channelled skill, which lasts for its active time.
 */
export interface Channel {
  /**
   * How long after the windup it first works, and from then on how long between two times, in seconds. A time that falls on the very end of the active time still counts.
   */
  every: number;
  /**
   * The energy that each time costs, beyond that of the skill. No unit.
   */
  energy: number;
}
/**
 * One effect that a skill gives, and to whom.
 */
export interface Gift {
  /**
   * The id of the effect.
   */
  effect: string;
  /**
   * hit: to whom it hits. critical: to whom it hits critically. use: to its own user, when its windup ends.
   */
  on: 'hit' | 'critical' | 'use';
}
