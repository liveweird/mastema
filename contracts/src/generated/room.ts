// Generated from schemas/room.schema.json by `make contracts`. Do not edit.

/**
 * A place to fight in: what stands in it, what lights it and who starts where. y is up. Most floors are at height 0, and a body stands on any top that is under it.
 */
export interface Room {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The id of the atmosphere that it is drawn in.
   */
  atmosphere: string;
  /**
   * The solid boxes that belong to no piece, with their faces square to the axes. Boxes that meet overlap.
   */
  boxes: RoomBox[];
  /**
   * The pieces it is built from. Their boxes are as solid as its own.
   */
  pieces: RoomPiece[];
  /**
   * The lights. Their order decides how each one flickers.
   */
  lights: RoomLight[];
  /**
   * Who starts in the room. A character's id in a run is its place in this list.
   */
  spawns: Spawn[];
  /**
   * What the ear takes for one room each: a sound goes straight within one, and from one to another through doorways. No two overlap: one over another, they touch. A room without doorways has none.
   *
   * @maxItems 64
   */
  areas: RoomArea[];
  /**
   * The gaps in its walls that join two of its areas. A door is known by the place of its doorway in this list.
   *
   * @maxItems 64
   */
  doorways: RoomDoorway[];
  /**
   * Where a run can be left. A room with none has none, and its fight ends as ever; one with an exit is over only when one of the exit's side has left or none of them lives.
   *
   * @maxItems 64
   */
  exits: RoomExit[];
  /**
   * What is there to be taken by hand and counted. A room with none has none.
   *
   * @maxItems 64
   */
  treasures: RoomTreasure[];
  /**
   * What lies there to be picked up by hand and used, such as a potion. A room with none has none.
   *
   * @maxItems 64
   */
  finds: RoomFind[];
  /**
   * The things that burn: each stands there, solid, until it is set alight, and burns for as long in all as its kind says. A room with none has none.
   *
   * @maxItems 64
   */
  burnables: RoomBurnable[];
  /**
   * The webs over things. Each hangs over a treasure or a light of the room until a hand cuts or burns it, or a blow fells it, and meanwhile the hand gets at the web in place of the thing. A room with none has none.
   *
   * @maxItems 64
   */
  webs: RoomWeb[];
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
/**
 * A room to the ear: a box that holds a part of the room.
 */
export interface RoomArea {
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
 * A gap in a wall that joins two areas. Its box is not solid of itself: a door is that very box, there while it is shut and gone while it is open. It is thinner along x or along z, which is the way from one area to the other, and it overlaps the walls beside it and the floor under it by 5 cm or more.
 */
export interface RoomDoorway {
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
  /**
   * The two areas that it joins, as their places in `areas` from 0.
   *
   * @minItems 2
   * @maxItems 2
   */
  between: [number, number];
  /**
   * Whether it has a door, and how that stands at the start. With none it is a gap for good. A web is a door that is whole at the start, is cut once and never closes again.
   */
  door: 'none' | 'open' | 'shut' | 'web';
}
/**
 * A way out of a run: a character of its side that no brain commands leaves by it with its hand. It is stated by the box of what closes it, such as the grate of a well. That box is not solid of itself: the pieces of the room are. The hand works on its face towards the one who leaves, at the place of that face nearest to him, at the height of his eyes and no higher or lower than the box. It is thinner along the axis in which one leaves.
 */
export interface RoomExit {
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
  /**
   * The side whose way out it is.
   */
  side: 'adventurers' | 'greenskins';
}
/**
 * A thing that the hand of a character takes, if no brain commands him. It has no weight and buys nothing: a run counts it and adds up its worth.
 */
export interface RoomTreasure {
  /**
   * Where it stands: the middle of its foot, on the top of its floor, in metres.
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
   * What it is worth, without a unit. It is only a score.
   */
  worth: number;
}
/**
 * An item that lies on a floor, or that a spawn holds until he falls. The hand of a character picks it up where it lies, if no brain commands him and he has room for one more.
 */
export interface RoomFind {
  /**
   * The id of the item.
   */
  item: string;
  /**
   * Where it stands: the middle of its foot, on the top of its floor, in metres. Of one that is held, where its holder starts: it lies by where he falls.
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
   * The spawn that holds it, as its place in `spawns` from 0, or null where it lies on a floor. A held one lies nowhere while its holder lives, and by his body once he is dead and in no fall.
   */
  heldBy: number | null;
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
/**
 * A web over a thing. A thing has one at the most. A light under one is unlit at the start, is carried by nobody and can be kindled.
 */
export interface RoomWeb {
  /**
   * What it hangs over: a treasure or a light.
   */
  over: 'treasure' | 'light';
  /**
   * The place of that thing in `treasures` or in `lights`, from 0.
   */
  thing: number;
}
