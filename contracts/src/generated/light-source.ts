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
   * Whether the light can be put out.
   */
  canBePutOut: boolean;
  /**
   * Whether the picture draws shadows from this light.
   */
  castsShadows: boolean;
}
