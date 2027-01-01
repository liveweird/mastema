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
 * and anything lower than this, never stops a body. What is exactly this high is within it at every
 * height, whatever the rounding (`moreThanStep` in `sweep.ts`).
 */
export const STEP = 0.3;

/**
 * How far a body holds itself from what it meets as it moves, in metres, square to the surface.
 */
export const CLEARANCE = 0.01;
/**
 * No farther than this from the middle or from a handle of a door, along the floor, stands the flame
 * of that door and of nothing else, in metres.
 */
export const AT_A_DOOR = 0.5;

/** What the simulation asks of the world around it. */
export interface IWorldQuery {
  /** Whether nothing solid stands between the two points. */
  lineOfSight(from: Point, to: Point): boolean;
  /**
   * How far a thin thing that flies straight from `from` to `to` gets, from 0 to 1, before it goes
   * into something solid; Infinity when nothing stops it. To touch a face or an edge stops nothing.
   */
  ray(from: Point, to: Point): number;
  /**
   * Whether something stops the body on a level, straight move from `from` to `to`. If so, `hit`
   * says how far it got and which way the surface faces. If not, `hit` is left as it was.
   *
   * The body is a cylinder that begins `STEP` above `from` and ends at its height. It stays at the height of `from`:
   * `to.y` counts for nothing. A body may touch a box, slide along it and leave it. One that
   * starts inside a box gets a fraction of 0 and the shortest level way out, whatever its move.
   */
  sweep(body: Body, from: Point, to: Point, hit: SweepHit): boolean;
  /**
   * The height of what lies under a disc of this radius about `at`: the highest top, no more than
   * `STEP` above `at`, of a box under the disc, however far below `at` it is; -Infinity for none. A
   * radius of 0 asks under a point. The border counts: a point on a face of a box, and a disc that
   * only touches an edge, lie over it. A box with a higher top is never under a body's feet: it
   * stops a sweep from `at`, or hangs over the head.
   */
  ground(radius: number, at: Point): number;
  /**
   * How far a sound goes from one point to another, in metres, never less than the straight way:
   * Infinity where no doorway leads. Only a world with doorways has it: elsewhere a sound goes
   * straight.
   */
  readonly sound?: (from: Point, to: Point) => number;
}

/** A place that a way leads through: on the floor, and at the height of the feet of one who is there. */
export interface Waypoint {
  x: number;
  y: number;
  z: number;
}

/** The most waypoints that one question gives. */
export const WAYPOINTS = 16;

/** What the simulation asks of the ways through its world. */
export interface PathQuery {
  /** Whether it was built for a body of this radius. */
  holds(radius: number): boolean;

  /**
   * Writes the way for a body of this radius from `from` to `to` into `out`, from its start, and
   * returns how many waypoints it wrote: at most `WAYPOINTS`, and 0 when there is no way. Points
   * that `out` already holds are written over. The y of `from` and `to` is the height of the feet
   * there: a place in the air counts as the one below it.
   *
   * A way goes only where the movement's own rule goes: up and down by steps, and over no edge. The
   * waypoints follow `from` and end at `to`. Where the body cannot stand at `from` or `to`, the way
   * starts or ends at a free cell of the grid near it instead. A longer way gives its first
   * `WAYPOINTS`: ask again from the last. So 0 only ever says that there is no way: a body that is
   * already at the end of one gets 1 waypoint, where it is. A radius that the query was not built
   * for is an error.
   */
  route(radius: number, from: Point, to: Point, out: Waypoint[]): number;

  /**
   * Whether this body walks straight from `from`, with its feet at `from.y`, to `to` by the
   * movement's own rule, and arrives within a step of the height of `to`. Fires do not count.
   */
  straight(body: Body, from: Point, to: Point): boolean;

  /**
   * How much of the straight way from `from` to `to` one gets before it leads into a fire, from 0 to
   * 1, with 1 for a way that meets none. Below 1 it writes into `hit` the way out of that fire from
   * there. Whoever stands in a fire is free to leave it. A fire counts that burns at some height from
   * that of one end to that of the other, and it reaches as far as it burns a body of this radius.
   */
  untilFire(from: Point, to: Point, hit: SweepHit, radius: number): number;

  /**
   * Whether a body of this radius at a place would be in a fire, or so near to one that no way of it
   * ends there. A place in the air counts as the floor below it, and a fire counts that would burn
   * the tallest body there.
   */
  burnsAt(place: Point, radius: number): boolean;
}

/**
 * What a brain asks of the doors that it believes shut. Its `IWorldQuery` has them among the walls,
 * and nothing that a way leads through.
 */
export interface DoorQuery {
  /**
   * The door that it believes shut and that a level, straight move from `from` to `to` meets, with no
   * wall met before it: its place among the doorways, or -1. A move to a place on this side of a door
   * leads through none, unless it goes `onward` from there: a way is made with every door open, so it
   * can bend where a shut one leaves the body no room.
   */
  before(body: Body, from: Point, to: Point, onward: boolean): number;
  /** Writes where a hand works that door for one at `from` with its eyes `eye` above its feet. */
  handle(door: number, from: Point, eye: number, out: { x: number; y: number; z: number }): void;
}
