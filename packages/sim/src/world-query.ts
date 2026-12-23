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

/** What the simulation asks of the world around it. */
export interface IWorldQuery {
  /** Whether nothing solid stands between the two points. */
  lineOfSight(from: Point, to: Point): boolean;
}
