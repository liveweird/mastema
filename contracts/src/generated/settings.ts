// Generated from schemas/settings.schema.json by `make contracts`. Do not edit.

/**
 * What a player has chosen, as the game stores it in his browser. It is not content.
 */
export interface Settings {
  /**
   * How loud the game is, in whole percent of the loudness that content/feel sets.
   */
  loudness: number;
  /**
   * The size at which the picture is drawn, or null for the game to choose it.
   */
  resolution: {
    /**
     * The width in pixels.
     */
    width: number;
    /**
     * The height in pixels.
     */
    height: number;
  } | null;
  /**
   * How much is spent on the picture. High leaves nothing out.
   */
  quality: 'high' | 'medium' | 'low';
  /**
   * How much the camera shakes, in whole percent of what content/feel sets.
   */
  shake: number;
  /**
   * Whether the line with the frame times shows.
   */
  readout: boolean;
  /**
   * The keys that the player has chosen, each a KeyboardEvent.code or Mouse0 to Mouse2, by the act that it is for. An act that is left out has the key of apps/game/src/input/keys.ts, and so has every act where this is left out. The game also drops a key that two acts have, or that leaves an act without one.
   */
  keys?: {
    /**
     * A key: the halt and the sound take no mouse button.
     *
     * This interface was referenced by `undefined`'s JSON-Schema definition
     * via the `patternProperty` "^(pause|mute)$".
     */
    [k: string]: string;
  };
}
