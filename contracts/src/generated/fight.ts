// Generated from schemas/fight.schema.json by `make contracts`. Do not edit.

/**
 * Who fights in a room and where each starts. It takes the place of the spawns of the room, its torches are lights beside those of the room, and all else of the room stays.
 */
export interface Fight {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The id of the room it is fought in.
   */
  room: string;
  /**
   * How long the measure lets it go on before it counts it as not won, in seconds. The game itself has no time limit.
   */
  timeOut: number;
  /**
   * Who takes part, and where each starts. The first is the player. A light that the room has carried stays with the same place in this list.
   */
  spawns: Spawn[];
  /**
   * Who begins with a lit torch in his hand, by their places in the list of spawns, 0 for the first. Each such torch is a light of the fight, after those of the room.
   *
   * Items: A place in the list of spawns.
   */
  torches: number[];
}
/**
 * Where a character starts.
 */
export interface Spawn {
  /**
   * The id of the character.
   */
  character: string;
  /**
   * Who decides what it does.
   */
  control: 'player' | 'brain';
  /**
   * The id of the personality that a brain uses for it.
   */
  personality: string;
  /**
   * Where its feet are, in metres.
   */
  position: {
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
   * Where it looks, in degrees seen from above: 0 along +x, 90 along +z, 180 along −x, 270 along −z.
   */
  facing: number;
}
