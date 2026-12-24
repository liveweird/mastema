// Generated from schemas/atmosphere.schema.json by `make contracts`. Do not edit.

/**
 * What makes the picture of a room: its fog, its glow and its tone. The simulation knows none of this.
 */
export interface Atmosphere {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The light that falls on everything, whatever the lights do: red, green and blue, each from 0 to 1. It stays almost nothing, for the light level does not count it.
   *
   * @minItems 3
   * @maxItems 3
   */
  ambient: [number, number, number];
  /**
   * What the brightness of the whole picture is multiplied by. No unit: 1 leaves it as it is. It never adapts by itself, or the dark would look lit.
   */
  exposure: number;
  /**
   * How brightness becomes what the screen can show. Linear cuts off what is too bright; the others bend towards it.
   */
  toneMapping: 'linear' | 'aces' | 'agx';
  /**
   * How strongly bright things bleed into what is around them, from 0 (not at all) to 1.
   */
  bloom: number;
  /**
   * How corners and crevices are darkened: not at all, in the lighting itself, or over the finished picture.
   */
  occlusion: 'none' | 'lighting' | 'combine';
  /**
   * The fog that the lights shine through. It gives no light of its own.
   */
  fog: {
    /**
     * How thick it is at the floor, per metre: about the share of the light that a metre of it takes. At 0 there is no fog.
     */
    density: number;
    /**
     * How fast it thins with height, per metre: at 0 it is as thick everywhere.
     */
    heightFalloff: number;
    /**
     * What the fog makes of the light in it: red, green and blue, each from 0 to 1.
     *
     * @minItems 3
     * @maxItems 3
     */
    tint: [number, number, number];
    /**
     * What the light of flames and shafts in the fog is multiplied by. No unit.
     */
    localLight: number;
    /**
     * How many places along each line of sight the lights are looked up at. More is finer and slower.
     */
    steps: number;
    /**
     * The width of the fog's own picture, as a share of the whole one's.
     */
    resolution: number;
  };
  /**
   * How much the edges of the picture are darkened, from 0 (not at all) to 1.
   */
  vignette: number;
  /**
   * How strong the colours are. No unit: 0 is grey and 1 leaves them as they are.
   */
  saturation: number;
  /**
   * How far light and dark are apart. No unit: 1 leaves them as they are.
   */
  contrast: number;
  /**
   * The shadows that lights cast.
   */
  shadows: {
    /**
     * The most lights that cast shadows at once.
     */
    lights: number;
    /**
     * The side of the square texture that holds every shadow, in pixels.
     */
    atlas: number;
    /**
     * How much nearer than another a light has to be to take its shadow over, in metres.
     */
    swapMargin: number;
    /**
     * How large every flame is taken to be where it throws a shadow: its radius, in metres. The larger, the softer an edge far from what throws it. At 0 every edge is sharp.
     */
    flameRadius: number;
  };
}
