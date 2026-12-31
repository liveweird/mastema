// Generated from schemas/template.schema.json by `make contracts`. Do not edit.

/**
 * Things that burn and stand together.
 *
 * @minItems 1
 * @maxItems 2
 */
export type TemplatePile = [RoomBurnable] | [RoomBurnable, RoomBurnable];

/**
 * A part that dungeons are built from: a room, a passage or a stair, on the lattice of its kind of dungeon. Its x and z are counted from the corner of its footprint where both are least, and its y from the floor of its lowest storey, in metres. It is never turned or mirrored: the camera looks from +x and +z, so its walls on those sides are low. Its boxes reach 5 cm past its footprint, so that neighbours overlap.
 */
export interface Template {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * What it is in a dungeon.
   */
  kind: 'room' | 'passage' | 'stair';
  /**
   * What a room can be in a dungeon. Empty for a passage and a stair.
   */
  roles: ('entrance' | 'hall' | 'side' | 'exit')[];
  /**
   * Its footprint, as a rectangle of cells of the lattice.
   */
  cells: {
    /**
     * How many cells it covers along x.
     */
    x: number;
    /**
     * How many cells it covers along z.
     */
    z: number;
  };
  /**
   * How many storeys it takes beyond its first, on which nothing else then lies: 1 for a stair, whose floors lie that far apart, and for a room too high for one storey, 0 for any other.
   */
  rise: 0 | 1;
  /**
   * The doorways by which it can be joined to another.
   *
   * @minItems 1
   */
  sockets: [TemplateSocket, ...TemplateSocket[]];
  /**
   * The solid boxes that belong to no piece and no plug, with their faces square to the axes. Boxes that meet overlap.
   */
  boxes: RoomBox[];
  /**
   * The pieces it is built from, plugs apart.
   */
  pieces: RoomPiece[];
  /**
   * Its lights. None of them is carried.
   */
  lights: RoomLight[];
  /**
   * Places in it that have a meaning.
   */
  marks: TemplateMark[];
  /**
   * What may stand in it beside the rest, or a pyre in the place of its fire: candidates of which a dungeon draws some, after its layout.
   */
  dressing: {
    /**
     * Lights without a shadow that may stand, of which a room of a dungeon gets one at the most.
     */
    glows: RoomLight[];
    /**
     * Shafts of daylight that may stand, of which a room of a dungeon gets one at the most.
     */
    shafts: RoomLight[];
    /**
     * Cobwebs that may hang, each drawn for itself.
     */
    cobwebs: RoomPiece[];
    /**
     * Pyres that may burn in the place of its lit light, of which a room of a dungeon gets one at the most.
     */
    pyres: TemplatePyre[];
    /**
     * Piles of things that burn that may stand, of which a room of a dungeon gets one at the most.
     *
     * @maxItems 4
     */
    burnables:
      | []
      | [TemplatePile]
      | [TemplatePile, TemplatePile]
      | [TemplatePile, TemplatePile, TemplatePile]
      | [TemplatePile, TemplatePile, TemplatePile, TemplatePile];
  };
}
/**
 * A doorway: the middle 2 m of one cell side on the border of the footprint.
 */
export interface TemplateSocket {
  /**
   * The side of the footprint that it is in, by the way it faces.
   */
  side: '+x' | '-x' | '+z' | '-z';
  /**
   * Which cell of that side, counted from 0 where x and z are least: along z on a side that faces along x, and along x on one that faces along z.
   */
  cell: number;
  /**
   * The storey of its floor, 0 the lowest of the template.
   */
  storey: number;
  /**
   * What closes it when nothing joins it.
   */
  plug: Plug;
  /**
   * The box of the doorway that a join of this socket gives the room, on a socket towards −x or −z; null on one towards +x or +z, whose join takes the box of the socket that faces it.
   */
  doorway: SocketDoorway | null;
}
/**
 * What fills a doorway.
 */
export interface Plug {
  /**
   * Its solid boxes.
   */
  boxes: RoomBox[];
  /**
   * Its pieces.
   */
  pieces: RoomPiece[];
}
/**
 * A solid box.
 */
export interface RoomBox {
  /**
   * What it is drawn as. One that is drawn as nothing is as solid as the others.
   */
  stone: 'floor' | 'wall' | 'none';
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
 * A piece that stands in the room.
 */
export interface RoomPiece {
  /**
   * The id of the piece.
   */
  piece: string;
  /**
   * Where the middle of its foot stands, in metres.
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
   * How far it is turned, in degrees seen from above, counted as `facing` is: at 90 what pointed along +x points along +z.
   */
  turn: 0 | 90 | 180 | 270;
}
/**
 * The box of a doorway, as a room states it: not solid of itself, and filled by a door while that is shut. It is thinner along x or along z, the way through it, and it overlaps the walls beside it and the floor under it by 5 cm or more.
 */
export interface SocketDoorway {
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
   * Where the flame is, in metres. A carried light is at its carrier instead, and this counts for nothing.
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
   * What holds it up in the picture: a stand on the floor, an arm from a wall, the hand of a character, or nothing.
   */
  mount: 'stand' | 'wall' | 'hand' | 'none';
  /**
   * For a light with a cone, a point that the axis of the cone goes through; for any other, null.
   */
  towards: Towards | null;
  /**
   * The spawn that carries it, as its place in `spawns` from 0, or null. It is carried exactly when its mount is the hand.
   */
  carriedBy: number | null;
}
/**
 * A point that a cone of light points at, in metres.
 */
export interface Towards {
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
}
/**
 * A place in a template.
 */
export interface TemplateMark {
  /**
   * What the place is for: where the player starts, the way out, treasure, where an item may lie, where an enemy is put, or the middle of a room.
   */
  mark: 'start' | 'exit' | 'treasure' | 'find' | 'post' | 'middle';
  /**
   * Where feet stand there, in metres.
   */
  position: MarkPosition;
}
/**
 * A place in a template, in metres.
 */
export interface MarkPosition {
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
}
/**
 * A pyre, which nobody can put out, and what it takes the place of.
 */
export interface TemplatePyre {
  /**
   * What it takes the place of, as places in the lists of the template.
   */
  instead: {
    /**
     * The place of the lit light in `lights`.
     */
    light: number;
    /**
     * The place in `pieces` of what holds that light.
     */
    piece: number;
  };
  light: RoomLight;
  piece: RoomPiece;
}
/**
 * A thing that burns, where it stands.
 */
export interface RoomBurnable {
  /**
   * The id of what it is, in burnables/.
   */
  kind: string;
  /**
   * Where the middle of its foot stands, in metres.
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
   * How far it is turned, as a piece is.
   */
  turn: 0 | 90 | 180 | 270;
}
