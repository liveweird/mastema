// Generated from schemas/room.schema.json by `make contracts`. Do not edit.

/**
 * A place to fight in: what stands in it, what lights it and who starts where. y is up and the floor is at height 0.
 */
export interface Room {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The solid boxes, with their faces square to the axes. Boxes that meet overlap.
   */
  boxes: RoomBox[];
  /**
   * The lights. Their order decides how each one flickers.
   */
  lights: RoomLight[];
  /**
   * Who starts in the room. A character's id in a run is its place in this list.
   */
  spawns: Spawn[];
}
/**
 * A solid box.
 */
export interface RoomBox {
  /**
   * What it is drawn as.
   */
  stone: 'floor' | 'wall';
  /**
   * The middle of the box, in metres.
   */
  centre: {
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
   * The whole length of the box along each axis, in metres.
   */
  size: {
    /**
     * The whole length along x, in metres.
     */
    x: number;
    /**
     * The whole length along y, in metres.
     */
    y: number;
    /**
     * The whole length along z, in metres.
     */
    z: number;
  };
}
/**
 * A light in the room.
 */
export interface RoomLight {
  /**
   * The id of its light source.
   */
  source: string;
  /**
   * Where the flame is, in metres.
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
   * Whether it burns at the start.
   */
  lit: boolean;
  /**
   * What holds it up in the picture.
   */
  mount: 'stand' | 'wall';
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
