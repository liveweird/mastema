// The way a brain follows to a place that it cannot, or may not be able to, go straight to: when it
// asks for one, what it keeps of it and which of its waypoints it makes for. docs/design/ai.md says
// the same in words.
import { footingAt, withinStep } from '../footing';
import { secondsToTicks } from '../time';
import {
  CLEARANCE,
  type PathQuery,
  type Point,
  type SweepHit,
  type Waypoint,
  WAYPOINTS,
} from '../world-query';
import { isOpenTo, untilWay } from './felt';
import { isTaken } from './others';
import { AHEAD, isShutBy } from './steer';
import type { View } from './view';

/** The least time between two questions of one brain, in ticks. */
export const ASK_EVERY = 30;
/** How far a goal has to move before its way is asked again, in metres. */
const MOVED = 1;
/** A goal that it does not see is asked for from further off than this, in metres. */
const FAR = 3;
/** For how long it takes it that there is no way to a place, before it tries once more, in ticks. */
const TRY_AGAIN = secondsToTicks(5);
/**
 * How near a waypoint counts as passed, in metres, within a step of its height. Over half of what one
 * runs in a tick, so that nobody steps to and fro over it, and no more than a way keeps from a corner.
 */
const REACHED = 0.05;

/** The way a brain keeps. Plain data, for the hash walks it. */
export interface Route {
  /** The waypoints, made once and written over. Only the first `count` are of the way. */
  readonly points: Waypoint[];
  count: number;
  /** The place in `points` of the waypoint it makes for; `count` once it has passed them all. */
  next: number;
  /** Where the goal was when it last asked. */
  readonly goal: Waypoint;
  /** Whether it has the answer for that goal: a way, or that there is none. */
  asked: boolean;
  /** Whether the way leads not to the goal but to the place below or above it, at its own height. */
  under: boolean;
  /** The tick on which it last asked, and on which it last went by the way. */
  askedAt: number;
  usedAt: number;
}

export function createRoute(): Route {
  return {
    points: Array.from({ length: WAYPOINTS }, () => ({ x: 0, y: 0, z: 0 })),
    count: 0,
    next: 0,
    goal: { x: 0, y: 0, z: 0 },
    asked: false,
    under: false,
    askedAt: -ASK_EVERY,
    usedAt: 0,
  };
}

/** Whether this is a tick on which it scores its options anew, if nothing has made it do so before. */
export function isTurn({ tick, own, personality }: View): boolean {
  return (tick + own.id) % secondsToTicks(personality.decideEvery) === 0;
}

// Scratch, made once so that a tick allocates nothing.
const to = { x: 0, y: 0, z: 0 };
const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
const body = { radius: 0, height: 0 };
const footed = { y: 0 };
const ledge = { x: 0, y: 0, z: 0 };
const by = { x: 0, y: 0, z: 0 };

/** Where a ledge may lie from a place that is out past it: every edge runs along x or z. */
const SIDES: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/** The radius of the widest body that it knows the kind of. */
function widest({ own, others }: View): number {
  let radius = own.radius;
  // A loop, for a tick allocates nothing.
  for (const other of others) radius = Math.max(radius, other.radius);
  return radius;
}

/**
 * Whether the one that it fights hangs at the place further out than its own body would: it finds
 * nothing within a step under itself there, but one as wide as the widest does at the height of the
 * place. To the world that is a drop to it, and the floor of that place is far below; he is up here.
 * The place of a sign is that of the sign, as of a flame held up, and never the feet of a foe.
 */
function hangsBeyond(view: View, place: Point): boolean {
  const { world, own } = view;
  if (place !== view.known.place || view.known.sense === 'sign') return false;
  if (footingAt(world, own.radius, place, place.y, footed) !== 'drop') return false;
  return withinStep(place.y, world.ground(widest(view) + CLEARANCE, place));
}

/**
 * The place that it goes to for one who hangs beyond its rim: on the ledge beside him, at his height,
 * or the place itself where it finds none.
 */
function beside(view: View, place: Point): Point {
  const { world } = view;
  const far = widest(view) + CLEARANCE;
  for (const [x, z] of SIDES) {
    by.x = place.x + x * far;
    by.y = place.y;
    by.z = place.z + z * far;
    if (!withinStep(place.y, world.ground(0, by))) continue;
    ledge.x = by.x;
    ledge.y = place.y;
    ledge.z = by.z;
    return ledge;
  }
  return place;
}

/**
 * Whether its body walks straight to the place, up and down the steps on the way, and no fire burns
 * it. To one who hangs beyond its rim no walk is straight ahead: it would end below him.
 */
function clear(view: View, paths: PathQuery, place: Point): boolean {
  const { own } = view;
  body.radius = own.radius;
  body.height = own.height;
  if (hangsBeyond(view, place)) return false;
  if (untilWay(view, own.position, place, hit) < 1) return false;
  return paths.straight(body, own.position, place);
}

function apart(from: Waypoint, { x, z }: Waypoint): number {
  return Math.sqrt((from.x - x) * (from.x - x) + (from.z - z) * (from.z - z));
}

/**
 * Whether it has passed the waypoint: it is at it. But a few centimetres short of one may be a place
 * from which there is no room to go on, as beside a stair: while it does not walk straight from where
 * it is to the one after it, though one at the waypoint would, it goes on to the waypoint first.
 */
function isAt({ own, paths }: View, point: Waypoint, after: Waypoint | null): boolean {
  if (apart(own.position, point) > REACHED || !withinStep(own.position.y, point.y)) return false;
  if (!after || !paths) return true;
  body.radius = own.radius;
  body.height = own.height;
  return paths.straight(body, own.position, after) || !paths.straight(body, point, after);
}

/**
 * Whether the floor at the place is within a step of its own. Where there is nothing under the place
 * it takes it so.
 */
export function onItsFloor(view: View, place: Point): boolean {
  const { world, own } = view;
  if (hangsBeyond(view, place)) return withinStep(own.position.y, place.y);
  const under = world.ground(0, place);
  return under === -Infinity || withinStep(own.position.y, under);
}

/**
 * Whether the last that it heard of the ways is that none leads to this place, or only one that ends
 * further below it than `up`, or further above it than `down`, to get at what is there. It takes that
 * for a while, and then tries again.
 */
export function noWayTo(
  { own, tick }: View,
  route: Route,
  goal: Point,
  up: number,
  down: number,
): boolean {
  if (!route.asked || tick - route.askedAt >= TRY_AGAIN) return false;
  if (apart(goal, route.goal) > MOVED || !withinStep(goal.y, route.goal.y)) return false;
  const over = goal.y - own.position.y;
  return route.count === 0 || (route.under && (over > up || -over > down));
}

/** Drops the way. When it last asked still counts. */
function forget(route: Route): void {
  route.count = 0;
  route.next = 0;
  route.asked = false;
}

/** Whether what it holds will no longer do for this goal. */
function stale(view: View, paths: PathQuery, route: Route, goal: Point): boolean {
  // Far from the goal that it asked for, or on another floor than it.
  if (!route.asked || apart(goal, route.goal) > MOVED || !withinStep(goal.y, route.goal.y)) {
    return true;
  }
  const point = route.points[route.next];
  // Past the last: a way that was cut short goes on from here.
  if (!point || route.next >= route.count) return route.count === WAYPOINTS;
  // It has come off the way, round a body or by what it did meanwhile.
  return !clear(view, paths, point);
}

/**
 * Whether the way is the straight way to the goal. That it goes without the waypoint, which is where
 * the goal was when it asked.
 */
function isStraight({ count, goal }: Route, { x, z }: Waypoint): boolean {
  return count === 1 && x === goal.x && z === goal.z;
}

/** What it does about its way on its turn: it drops it, shortens it or asks for one. */
function look(view: View, route: Route, goal: Point, seen: boolean): void {
  const { paths, own, tick } = view;
  if (!paths?.holds(own.radius)) return;
  if ((seen || apart(own.position, goal) <= FAR) && clear(view, paths, goal)) {
    forget(route);
    return;
  }
  // One waypoint that it need not pass, for the one after it is straight ahead.
  const after = route.points[route.next + 1];
  if (after && route.next + 1 < route.count && clear(view, paths, after)) route.next += 1;
  if (tick - route.askedAt < ASK_EVERY || !stale(view, paths, route, goal)) return;
  const toward = hangsBeyond(view, goal) ? beside(view, goal) : goal;
  route.count = paths.route(own.radius, own.position, toward, route.points);
  route.under = false;
  // No way to it at its height, as to a thing that lies on a tomb: then to the place below it, at
  // the height at which it stands itself.
  if (route.count === 0 && goal.y !== own.position.y) {
    to.x = goal.x;
    to.y = own.position.y;
    to.z = goal.z;
    route.count = paths.route(own.radius, own.position, to, route.points);
    route.under = route.count > 0;
  }
  route.next = 0;
  route.goal.x = goal.x;
  route.goal.y = goal.y;
  route.goal.z = goal.z;
  route.asked = true;
  route.askedAt = tick;
}

/** Whether what it holds is a way to this goal, with some of it ahead. */
export const hasWayTo = (route: Route, goal: Point): boolean =>
  route.asked &&
  route.next < route.count &&
  apart(goal, route.goal) <= MOVED &&
  withinStep(goal.y, route.goal.y);

/**
 * The waypoint to make for on the way to `goal`, the place where it believes something is, or `null`
 * to go straight there. `seen` says whether it sees that place now.
 */
export function waypointTo(view: View, route: Route, goal: Point, seen: boolean): Waypoint | null {
  // A way that it has not gone by for a while starts from where it no longer is.
  if (view.tick - route.usedAt > ASK_EVERY) forget(route);
  route.usedAt = view.tick;
  if (isTurn(view)) look(view, route, goal, seen);
  for (; route.next < route.count; route.next += 1) {
    const point = route.points[route.next];
    const after = route.next + 1 < route.count ? (route.points[route.next + 1] ?? null) : null;
    // No way knows of a fire that it has only seen. A waypoint that it cannot pass by for one it
    // leaves out, where no wall stands between it and the next: `steer` takes it round.
    if (point && after && isShutBy(view, point, after) && isOpenTo(view, after)) continue;
    // One that a body stands on it leaves out as soon as it has to walk round that body.
    if (point && !isAt(view, point, after) && !isTaken(view, point, AHEAD)) {
      return isStraight(route, point) ? null : point;
    }
  }
  return null;
}
