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
   * How far off the player can have the camera, as a share of where it stands of itself. The look ahead goes with it.
   */
  zoom: {
    /**
     * The least share.
     */
    nearest: number;
    /**
     * The largest share.
     */
    farthest: number;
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
   * How far the free camera goes, which the player moves over a halted run.
   */
  free: {
    /**
     * The nearest that it comes to what it looks at, in metres.
     */
    nearest: number;
    /**
     * The furthest off, in metres.
     */
    farthest: number;
    /**
     * The least angle of its look down, in degrees: at 0 it would look level.
     */
    lowest: number;
    /**
     * The steepest angle of its look down, in degrees.
     */
    highest: number;
    /**
     * The least height that it keeps over the floor of the player, in metres.
     */
    above: number;
    /**
     * How far what it looks at may lie from where the camera of the run looked, along the floor, in metres.
     */
    leash: number;
    /**
     * How far over that floor what it looks at may lie, in metres.
     */
    rise: number;
  };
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
