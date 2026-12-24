// Generated from schemas/look.schema.json by `make contracts`. Do not edit.

/**
 * A model, by its file name in assets/characters.
 */
export type Model = 'knight' | 'rogue-hooded';

/**
 * How a character is drawn with a model: what it wears, its colours and which clip shows what it is doing.
 */
export interface Look {
  /**
   * The character this is the look of, by its id in content/characters. The file has the same name.
   */
  id: string;
  model: Model;
  /**
   * How large it is drawn, in metres for each unit of the file.
   */
  scale: number;
  /**
   * The size of its head, as a share of what the file has.
   */
  head: number;
  /**
   * Two eyes that glint in the dark, or null for one whose eyes do not. Lengths are in units of the file, from the bone of the head, which faces along z.
   */
  eyes: Eyes | null;
  /**
   * The nodes that are shown besides the body and what the hands hold. All others are taken away.
   */
  gear: string[];
  /**
   * What the right hand holds.
   */
  weapon: Held;
  /**
   * What the left hand holds, or null.
   */
  shield: Held | null;
  /**
   * The colours of the model. They take the place of the texture in the file, which is 8 fields wide and 4 high.
   *
   * @minItems 1
   */
  palette: [Field, ...Field[]];
  /**
   * The clips of everything but a skill.
   */
  clips: {
    /**
     * Standing free.
     */
    idle: Cycle;
    /**
     * Going slowly: sneaking, or walking behind a guard or in an attack.
     */
    sneak: Stride;
    /**
     * Walking ahead, and backwards when gone through the other way.
     */
    walk: Stride;
    /**
     * Running ahead.
     */
    run: Stride;
    /**
     * Going to its left, and back to its right when gone through the other way.
     */
    left: Stride;
    /**
     * Going to its right, and back to its left when gone through the other way.
     */
    right: Stride;
    /**
     * Raising the guard. The end is held.
     */
    guard: Part;
    /**
     * The guard in the parry window. Only the player's own figure shows it.
     */
    parry: Part;
    /**
     * A blow has just met the guard.
     */
    jarred: Part;
    /**
     * A short stagger: one that is over before this clip would be.
     */
    flinch: Part;
    /**
     * A longer stagger, as after a parry.
     */
    reel: Part;
    /**
     * Dropping an attack.
     */
    feint: Part;
    /**
     * Falling. The end is held.
     */
    death: Part;
    /**
     * A dodge, by the way it goes as the body sees it.
     */
    dodge: {
      /**
       * Ahead.
       */
      ahead: Part;
      /**
       * Backwards.
       */
      back: Part;
      /**
       * To its left.
       */
      left: Part;
      /**
       * To its right.
       */
      right: Part;
    };
  };
  /**
   * A clip for each skill of the character.
   *
   * @minItems 1
   */
  strikes: [Strike, ...Strike[]];
}
export interface Eyes {
  /**
   * From the middle of one to the middle of the other.
   */
  apart: number;
  /**
   * How far above the bone they are.
   */
  up: number;
  /**
   * How far in front of the bone they are.
   */
  ahead: number;
  /**
   * How wide each is.
   */
  size: number;
  /**
   * Red, green and blue, each from 0 to 1.
   *
   * @minItems 3
   * @maxItems 3
   */
  colour: [number, number, number];
}
/**
 * Something a hand holds. Its model may be another than that of the character.
 */
export interface Held {
  model: Model;
  /**
   * The node of the model that is shown for it.
   */
  node: string;
  /**
   * Its size, as a share of what the file has.
   */
  size: number;
  /**
   * How bright its colours are, as a share of those in the palette.
   */
  brightness: number;
}
/**
 * One field of the palette. Its colour runs from the top to the bottom.
 */
export interface Field {
  /**
   * What it colours, for the reader.
   */
  what: string;
  /**
   * Its place from the left, from 0.
   */
  column: number;
  /**
   * Its place from the top, from 0.
   */
  row: number;
  /**
   * Red, green and blue at the top, from 0 to 1.
   *
   * @minItems 3
   * @maxItems 3
   */
  top: [number, number, number];
  /**
   * Red, green and blue at the bottom, from 0 to 1.
   *
   * @minItems 3
   * @maxItems 3
   */
  bottom: [number, number, number];
}
/**
 * A clip that goes round and round.
 */
export interface Cycle {
  /**
   * The clip, as the model's file names it.
   */
  clip: string;
  /**
   * How long one round of the clip is, in seconds.
   */
  seconds: number;
}
/**
 * A clip of legs that carry the body along.
 */
export interface Stride {
  /**
   * The clip, as the model's file names it.
   */
  clip: string;
  /**
   * How long one round of the clip is, in seconds.
   */
  seconds: number;
  /**
   * How far one round carries the body before the model is scaled, in metres, so that a foot on the floor does not slide.
   */
  metres: number;
  /**
   * The way it carries the body, in degrees from straight ahead towards its left.
   */
  towards: number;
}
/**
 * Part of a clip, gone through once.
 */
export interface Part {
  /**
   * The clip, as the model's file names it.
   */
  clip: string;
  /**
   * The clip time at which it starts, in seconds.
   */
  from: number;
  /**
   * The clip time at which it ends, in seconds.
   */
  to: number;
}
/**
 * The clip of one skill. It is stretched so that these moments fall on those of the attack.
 */
export interface Strike {
  /**
   * The skill, by its id in content/skills.
   */
  skill: string;
  /**
   * The clip, as the model's file names it.
   */
  clip: string;
  /**
   * The clip time at which the weapon is drawn back furthest, in seconds. It is held there until just before the blow.
   */
  drawn: number;
  /**
   * The clip time at which the weapon is where it strikes, in seconds: the first tick that can hit.
   */
  contact: number;
  /**
   * The clip time at which the blow is spent, in seconds: the last tick that can hit.
   */
  through: number;
  /**
   * The clip time at which the attacker stands free again, in seconds.
   */
  end: number;
}
