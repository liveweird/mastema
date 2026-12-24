// Generated from schemas/camera.schema.json by `make contracts`. Do not edit.

/**
 * How the player looks at a room.
 */
export interface Camera {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The angle from the bottom of the picture to its top, in degrees.
   */
  fieldOfView: number;
  /**
   * Where the camera stands, from the character it follows. It never stands straight above.
   */
  eye: {
    /**
     * Along x, in metres.
     */
    x: number;
    /**
     * How far up, in metres.
     */
    y: number;
    /**
     * Along z, in metres.
     */
    z: number;
  };
  /**
   * How far it looks ahead of the character, towards the cursor, at the most, in metres. At 0 the character stays in the middle.
   */
  lookAhead: number;
  /**
   * How long the camera takes to go half of the way to where it should be, in seconds. At 0 it is there at once.
   */
  halfLife: number;
  /**
   * Where it stands in a room without a player. It does not move there.
   */
  still: {
    /**
     * Where the camera stands.
     */
    eye: {
      /**
       * Along x, in metres.
       */
      x: number;
      /**
       * Along y, in metres.
       */
      y: number;
      /**
       * Along z, in metres.
       */
      z: number;
    };
    /**
     * What it looks at.
     */
    target: {
      /**
       * Along x, in metres.
       */
      x: number;
      /**
       * Along y, in metres.
       */
      y: number;
      /**
       * Along z, in metres.
       */
      z: number;
    };
  };
}
