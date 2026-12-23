/** A point, or a size along each axis, in metres. y is up. */
export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A solid box with its faces square to the axes. */
export interface Box {
  readonly centre: Point;
  /** The whole length along each axis, not half of it. */
  readonly size: Point;
}

/** An upright cylinder, the shape of a character to the world. In metres. */
export interface Body {
  readonly radius: number;
  /** From the ground to the top of the head. More than `STEP`. */
  readonly height: number;
}

/** What stopped a swept body. `sweep` writes it, so that a caller can use one for every sweep. */
export interface SweepHit {
  /** How much of the move was made, from 0 at the start to 1 at the end. */
  fraction: number;
  /** A unit vector on the floor, out of what was met and towards the body. */
  normalX: number;
  normalZ: number;
}

/**
 * The height of the foot of a swept body above the point it moves from, in metres. So the floor,
 * and anything lower than this, never stops a body.
 */
export const STEP = 0.3;

/** What the simulation asks of the world around it. */
export interface IWorldQuery {
  /** Whether nothing solid stands between the two points. */
  lineOfSight(from: Point, to: Point): boolean;
  /**
   * Whether something stops the body on a level, straight move from `from` to `to`. If so, `hit`
   * says how far it got and which way the surface faces. If not, `hit` is left as it was.
   *
   * The body is a cylinder that begins `STEP` above `from` and ends at its height. It stays at the height of `from`:
   * `to.y` counts for nothing. A body may touch a box, slide along it and leave it. One that
   * starts inside a box gets a fraction of 0 and the shortest level way out, whatever its move.
   */
  sweep(body: Body, from: Point, to: Point, hit: SweepHit): boolean;
}
