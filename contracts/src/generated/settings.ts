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
}
