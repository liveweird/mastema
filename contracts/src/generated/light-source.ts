// Generated from schemas/light-source.schema.json by `make contracts`. Do not edit.

/**
 * Something that gives light, such as a torch.
 */
export interface LightSource {
  /**
   * The name that other content and code use for this light source.
   */
  id: string;
  /**
   * Red, green and blue, each from 0 to 1.
   *
   * @minItems 3
   * @maxItems 3
   */
  colour: [number, number, number];
  /**
   * Light level at the source. No unit: 1 is fully lit.
   */
  brightness: number;
  /**
   * How far the light goes, in metres.
   */
  reach: number;
  /**
   * How the brightness wavers.
   */
  flicker: {
    /**
     * The largest share of the brightness that flicker adds or takes away, from 0 (steady) to 1.
     */
    amount: number;
    /**
     * How many times a second the light wavers, in cycles per second (hertz). At most 15: at 60 ticks a second anything faster has too few ticks per cycle to show.
     */
    perSecond: number;
  };
  /**
   * Whether the picture draws shadows from this light.
   */
  castsShadows: boolean;
  /**
   * Where the light goes: on every side, or into a cone.
   */
  shape: PointShape | ConeShape;
  /**
   * What the picture draws at the light. The rules do not read it.
   */
  drawnAs: 'flame' | 'shaft' | 'fungus' | 'rune';
  /**
   * Putting it out by hand where it stands; null for a light that cannot be put out.
   */
  putOut: null | Handling;
  /**
   * Lighting it by hand, with a lit torch; null for a light that nobody can light.
   */
  kindle: null | Handling;
  /**
   * What its fire does to whoever stands in it; null for a light that burns nobody.
   */
  burns: null | Fire;
}
/**
 * Light on every side.
 */
export interface PointShape {
  /**
   * Which shape this is.
   */
  kind: 'point';
}
/**
 * Light into a cone, as a spot light gives it: all of it within the inner angle of the axis, none beyond the outer. The inner angle is under the outer.
 */
export interface ConeShape {
  /**
   * Which shape this is.
   */
  kind: 'cone';
  /**
   * Up to this angle from the axis the light is whole, in degrees.
   */
  inner: number;
  /**
   * From this angle from the axis there is no light, in degrees.
   */
  outer: number;
}
/**
 * What it takes to work a light by hand.
 */
export interface Handling {
  /**
   * How long it takes, in seconds.
   */
  seconds: number;
  /**
   * How far it is heard by a listener of normal hearing, in metres.
   */
  noise: number;
}
/**
 * A fire that hurts.
 */
export interface Fire {
  /**
   * How near to it, seen from above, the middle of a character is as he burns, in metres. It is also how far in height the fire reaches from its flame.
   */
  radius: number;
  /**
   * How near to it, seen from above, the edge of a broad character is as he burns, in metres: his middle burns within his own radius and this, where that is farther than the radius of the fire.
   */
  edge: number;
  /**
   * The id of the effect that it gives to whoever stands that near.
   */
  effect: string;
}
