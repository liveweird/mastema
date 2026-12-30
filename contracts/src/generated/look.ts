// Generated from schemas/look.schema.json by `make contracts`. Do not edit.

/**
 * The model that it is built on, by its file name in assets/characters or tools/assets/stock/characters. A sculpt may be drawn in its place.
 */
export type Model = 'knight' | 'rogue-hooded' | 'barbarian' | 'goblin-skirmisher';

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
   * The bones that differ from those of the file, so that one skeleton with its clips serves bodies of any build. A bone is named once.
   */
  bones: Bone[];
  /**
   * How high its hips are above the floor when it lies dead, in metres, so that its back is on the floor.
   */
  rests: number;
  /**
   * The parts of the body in the file that are left out.
   */
  without: string[];
  /**
   * Simple shapes that hang on the bones: ears, a hump, rags. A bone is named once.
   */
  attached: Attached[];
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
   * What the right hand takes besides the weapon, for skills of its own, or null.
   */
  second: Held | null;
  /**
   * What the left hand holds, or null.
   */
  shield: Held | null;
  /**
   * Where it holds the torch that it carries, or null for one who never does. The light itself is where the simulation has it.
   */
  torch: Grip | null;
  /**
   * The colours of palette-based parts in a model. The palette is 8 fields wide and 4 high. Leave it empty when every part brings its own textures.
   */
  palette: Field[];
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
     * Putting out or lighting a fire.
     */
    interact: Part;
    /**
     * Taking something up from the floor.
     */
    pickUp: Part;
    /**
     * Drinking an item, over all the time that it takes, or null for one who never drinks.
     */
    drink: Part | null;
    /**
     * Throwing what it holds.
     */
    throw: Part;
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
export interface Bone {
  /**
   * The bone, as the file names it.
   */
  bone: string;
  /**
   * The size of the bone and of all that hangs on it, as a share of what it would be.
   */
  scale: number;
  /**
   * How far it is from the bone it hangs on, as a share of what the file has. That makes the limb between them longer and no thicker. 1 for the root and the hips, which the clips move.
   */
  length: number;
  /**
   * How far it bows ahead of where a clip has it, about its own side, in degrees. 0 for the root, the hips and the legs, which a walk moves.
   */
  lean: number;
}
export interface Attached {
  /**
   * The bone that they move with, as the file names it.
   */
  bone: string;
  /**
   * Lengths are in units of the file, from the bone, along its own axes.
   */
  shapes: Shape[];
}
/**
 * A closed skin drawn over rings, one above the other, each an ellipse with so many corners. A flat one is a blade, an ear or a rag.
 */
export interface Shape {
  /**
   * The field of the palette that colours it, by its name. It runs from the last ring to the first.
   */
  what: string;
  /**
   * Where the height 0 of its rings is.
   */
  at: Point;
  /**
   * How it is turned there: about x, then y, then z.
   */
  turn: Turn;
  /**
   * Whether there is a second one on the other side, with x the other way.
   */
  mirrored: boolean;
  /**
   * How many corners a ring has. With 4 they lie on its two axes, which gives a blade its ridge.
   */
  sides: number;
  /**
   * Whether each face is flat, or all are shaded as one round skin.
   */
  sharp: boolean;
  /**
   * From the lowest to the highest, two or more.
   */
  rings: Ring[];
}
export interface Point {
  /**
   * Along x, in units of the file.
   */
  x: number;
  /**
   * Along y, in units of the file.
   */
  y: number;
  /**
   * Along z, in units of the file.
   */
  z: number;
}
export interface Turn {
  /**
   * About x, in degrees.
   */
  x: number;
  /**
   * About y, in degrees.
   */
  y: number;
  /**
   * About z, in degrees.
   */
  z: number;
}
export interface Ring {
  /**
   * How high it is.
   */
  up: number;
  /**
   * Its middle along x.
   */
  x: number;
  /**
   * Its middle along z.
   */
  z: number;
  /**
   * How wide it is along x; 0 with a depth of 0 is a point.
   */
  wide: number;
  /**
   * How deep it is along z.
   */
  deep: number;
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
  /**
   * What is drawn in place of the mesh of the node, about its origin and in units of the file; none to draw that mesh.
   */
  shapes: Shape[];
  /**
   * For the thing of a weapon, the id of the item in content/items with which it is in the hand, and it is not drawn without it; null for one's own.
   */
  wielded: null | string;
  /**
   * For a thing that is in the hand for some skills alone, or null for one that always is.
   */
  only: Only | null;
}
export interface Only {
  /**
   * The skills during which it is in the hand, by their ids in content/skills.
   *
   * @minItems 1
   */
  for: [string, ...string[]];
  /**
   * Where it hangs at all other times.
   */
  stowed: Slung;
  /**
   * Whether it takes both hands: what the left one holds hangs meanwhile where a torch puts it.
   */
  both: boolean;
}
export interface Slung {
  /**
   * The bone of its back that it moves with, as the file names it.
   */
  bone: string;
  /**
   * Where its own origin is, from the bone.
   */
  at: Point;
  /**
   * How it is turned there: about x, then y, then z.
   */
  turn: Turn;
}
export interface Grip {
  /**
   * The bone that it moves with, as the file names it.
   */
  bone: string;
  /**
   * The hand that is closed round it, from the bone.
   */
  at: Point;
  /**
   * How far the flame is above that hand, in metres.
   */
  above: number;
  /**
   * Where what the left hand holds hangs while the torch is in this hand, or what takes both hands is in the other; null for one whose left hand holds nothing.
   */
  shield: Slung | null;
}
/**
 * One field of the palette. Its colour runs from the top to the bottom.
 */
export interface Field {
  /**
   * What it colours, for the reader and for the shapes that take their colour from it.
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
  /**
   * How much it shines as metal does: 0 for cloth, leather and skin.
   */
  metal: number;
  /**
   * How rough it is: 0 is a mirror, 1 is dull.
   */
  rough: number;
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
   * How far one round carries the body as it is built, before the model is scaled, in metres, so that a foot on the floor does not slide.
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
  /**
   * The part of another clip that the whole recovery shows, in place of the rest of this one, such as a reload; or null.
   */
  recovery: Part | null;
}
