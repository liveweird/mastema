// Generated from schemas/piece.schema.json by `make contracts`. Do not edit.

/**
 * A model of part of a room, and what of it is solid. It stands on y = 0, centred on x and z.
 */
export interface Piece {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * The path of its GLB under assets/. The model names the materials it is made of.
   */
  model: string;
  /**
   * Whether the picture may fade it when it hides somebody.
   */
  fades: boolean;
  /**
   * What blocks bodies, sight and light, and casts the shadows. Boxes that meet overlap by 5 cm or more. Empty for a piece that is only drawn.
   */
  boxes: PieceBox[];
}
/**
 * A solid box.
 */
export interface PieceBox {
  /**
   * The middle of the box, in metres from the middle of the piece on the floor.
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
   * Whether the model fills the box: nothing of it that can be seen lies more than 0.15 m inside. The picture then stops light at the near side of the box too. Only for a box over 0.3 m thick.
   */
  filled: boolean;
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
