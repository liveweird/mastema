// The rules of the lights of a room. tests/dungeons.test.ts asks them of every dungeon.
//
// Which lights are within sight of a place: those that can light a floor that the camera shows a
// player there. Only so many cast shadows at once (render/shadow-budget.ts). That rule errs towards
// more lights: walls are not looked at, nor how high the light hangs over the floor, nor whether
// there is floor where the picture would show it.
//
// And which lights that cast no shadow a box hides, where the picture would still show them.
import type { Room, RoomBox, RoomLight } from '@mastema/contracts';
import {
  createSim,
  type IWorldQuery,
  type LightPlacement,
  lightLevelAt,
  type Point,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';

import { CAMERAS, entry, LIGHT_SOURCES } from '../src/content';
import { type FloorPoint, floorShown } from '../src/render/camera';
import { distanceTo, ROUNDING, solid, top } from './room-rules';
import { steps } from './shape-rules';

/** The most lit casters within sight of a place: the player's torch has the eighth shadow. */
export const MOST_CASTERS = 7;
/** A window as that of the browser tests. A wider one shows more to the sides. */
const ASPECT = 16 / 9;
/** The player can have the camera this many times as far off, and its look ahead goes with it. */
const { lookAhead, zoom } = entry(CAMERAS, 'standard');

/** How far a place is from what four corners hold, seen from above: 0 inside them. */
function distanceFrom(corners: readonly FloorPoint[], x: number, z: number): number {
  let sides = 0;
  let nearest = Infinity;
  let from = corners.at(-1);
  for (const to of corners) {
    if (from) {
      const edge = { x: to.x - from.x, z: to.z - from.z };
      sides += Math.sign(edge.x * (z - from.z) - edge.z * (x - from.x));
      const along = ((x - from.x) * edge.x + (z - from.z) * edge.z) / (edge.x ** 2 + edge.z ** 2);
      const share = Math.max(0, Math.min(1, along));
      nearest = Math.min(
        nearest,
        Math.hypot(x - from.x - share * edge.x, z - from.z - share * edge.z),
      );
    }
    from = to;
  }
  // Inside, the place lies on the same side of all four.
  return Math.abs(sides) === corners.length ? 0 : nearest;
}

export interface Sight {
  /** Where the player is: `mark 3`, `doorway 0 at 3 m` or `light 5 at 0 m`. */
  readonly name: string;
  /** The places in the room's list of the lights that cast and are within sight, lit or not. */
  readonly casters: readonly number[];
}

/**
 * What is within sight of a player at every mark, spawn, doorway and light of a room. The floors of
 * the room are at the heights of its marks and spawns and under its doorways, and all of them count,
 * those over and under the player too. A light states no floor, so it is asked from each under it.
 */
export function sights(room: Room, marks: readonly Point[]): Sight[] {
  const world = new FakeWorld(solid(room));
  const doorways = room.doorways.map(({ centre }) => ({ ...centre, y: world.ground(0, centre) }));
  const spawns = room.spawns.map(({ position }) => position);
  const floors = [...new Set([...marks, ...spawns, ...doorways].map(({ y }) => y))];

  const shown = new Map<number, FloorPoint[]>();
  const shownFrom = (over: number): FloorPoint[] => {
    const known = shown.get(over) ?? floorShown(ASPECT, over, zoom.farthest);
    shown.set(over, known);
    return known;
  };
  const casts = ({ source }: RoomLight): boolean => entry(LIGHT_SOURCES, source).castsShadows;
  const within = (at: Point): number[] => {
    const views = floors.map((floor) => shownFrom(floor - at.y));
    return room.lights.flatMap((light, i) => {
      if (!casts(light)) return [];
      // The camera goes this far ahead of the player, any way.
      const reach = entry(LIGHT_SOURCES, light.source).reach + lookAhead * zoom.farthest;
      const [x, z] = [light.position.x - at.x, light.position.z - at.z];
      return views.some((corners) => distanceFrom(corners, x, z) <= reach) ? [i] : [];
    });
  };
  const sight = (name: string, at: Point): Sight => ({ name, casters: within(at) });

  return [
    ...marks.map((at, i) => sight(`mark ${String(i)}`, at)),
    ...spawns.map((at, i) => sight(`spawn ${String(i)}`, at)),
    ...doorways.map((at, i) => sight(`doorway ${String(i)}`, at)),
    ...room.lights.flatMap(({ position }, i) =>
      floors
        .filter((y) => y <= position.y)
        .map((y) => sight(`light ${String(i)} at ${String(y)} m`, { ...position, y })),
    ),
  ];
}

/**
 * Those of a place's casters that burn at the start where they stand. A torch in a hand goes with its
 * bearer and takes a shadow by how near it is, as the player's does, and is not counted.
 */
export const litOf = (room: Room, { casters }: Sight): number[] =>
  casters.filter((i) => room.lights[i]?.lit === true && room.lights[i].carriedBy === null);

/** The places of `seen`, the sights of a room, that have more lit casters than shadows are kept for. */
export const crowded = (room: Room, seen: readonly Sight[]): string[] =>
  seen.flatMap((sight) => {
    const lit = litOf(room, sight);
    return lit.length > MOST_CASTERS ? [`${sight.name} sees lights ${lit.join(', ')}`] : [];
  });

/** The level that one light of a room adds at a point, at its brightest, in the given world. */
export function addedBy(room: Room, index: number, world: IWorldQuery): (point: Point) => number {
  const light = room.lights[index];
  if (!light) throw new Error('No such light');
  const source = entry(LIGHT_SOURCES, light.source);
  const { brightness, flicker } = source;
  const peak = { ...source, brightness: brightness * (1 + flicker.amount) };
  const steady: LightPlacement = {
    source: { ...peak, flicker: { amount: 0, perSecond: 0 } },
    position: light.position,
    towards: light.towards,
  };
  const sim = createSim({ seed: 1, world, lights: [steady] });
  return (point) => lightLevelAt(sim, point);
}

/**
 * Whether the top of a box is at height 0, as the floor of most rooms is. How it is drawn does not
 * say so, for under slabs of stone the floor itself is not drawn.
 */
const atNought = (box: RoomBox): boolean => Math.abs(top(box)) < ROUNDING;

/** The lowest height looked at, in metres: on the floor itself a point would count as inside it. */
export const JUST_ABOVE = 0.01;
/** How far apart the points are that are looked at, in metres. */
const BY = 0.2;

/** Points over the floor of a room, at these heights, within `around` of a point seen from above. */
export function overTheFloor(
  room: Room,
  { x, z }: Point,
  around: number,
  heights: readonly number[],
): Point[] {
  const floors = solid(room).filter(atNought);
  return steps(x - around, x + around, BY).flatMap((px) =>
    steps(z - around, z + around, BY)
      .filter((pz) => floors.some((floor) => distanceTo(floor, { x: px, y: 0, z: pz }) === 0))
      .flatMap((pz) => heights.map((py) => ({ x: px, y: py, z: pz }))),
  );
}

/** Whether a point is in a box or on a face of it, where a sum may miss it by its last bits. */
const within = ({ centre, size }: Pick<RoomBox, 'centre' | 'size'>, point: Point): boolean =>
  (['x', 'y', 'z'] as const).every(
    (axis) => Math.abs(point[axis] - centre[axis]) <= size[axis] / 2 + ROUNDING,
  );

/** Whether any point of a box is no further than `far` from a point. */
function reaches({ centre, size }: RoomBox, point: Point, far: number): boolean {
  let square = 0;
  for (const axis of ['x', 'y', 'z'] as const) {
    const apart = Math.max(0, Math.abs(point[axis] - centre[axis]) - size[axis] / 2);
    square += apart * apart;
  }
  return square <= far * far;
}

/** The level that a light may add where a box hides it: the picture does not show so little. */
const UNSEEN = 0.03;

/**
 * The lights without a shadow that a box hides somewhere where they would add 0.03 or more to the
 * light level. The picture cannot shade such a light, so there it would look lit and count as dark
 * (decision 11 of docs/milestones/m2.md). In a room with areas, as every dungeon is, a place counts
 * in any of them, whatever its height: behind a wall or under a floor lies the next template. What
 * lies in none, as the empty storey between two rooms, nobody sees or stands in. In a room without
 * areas a place counts over a floor at 0.
 */
export function shiningThrough(room: Room): string[] {
  const boxes = solid(room);
  const floors = boxes.filter(atNought);
  const open = new FakeWorld([]);
  return room.lights.flatMap((light, index) => {
    const { castsShadows, reach } = entry(LIGHT_SOURCES, light.source);
    if (castsShadows) return [];
    const { position } = light;
    // Only a box within reach can stand between the light and a point that it would reach.
    const near = boxes.filter((box) => reaches(box, position, reach));
    const world = new FakeWorld(near);
    const unhidden = addedBy(room, index, open);
    // One height lies just above 0, and so just above every floor a whole storey over it.
    const lowest = JUST_ABOVE + Math.ceil((position.y - reach - JUST_ABOVE) / BY) * BY;
    const heights = steps(lowest, position.y + reach, BY);
    const points = steps(position.x - reach, position.x + reach, BY).flatMap((x) =>
      steps(position.z - reach, position.z + reach, BY).flatMap((z) => {
        const floored =
          room.areas.length === 0 &&
          floors.some((floor) => distanceTo(floor, { x, y: 0, z }) === 0);
        return heights
          .map((y) => ({ x, y, z }))
          .filter(
            (point) => (floored && point.y > 0) || room.areas.some((area) => within(area, point)),
          );
      }),
    );
    // Without a place to look at, the rule would say nothing.
    if (points.length === 0) throw new Error(`The room ${room.id} has no floor by its light`);
    const found = points.some(
      (point) =>
        unhidden(point) >= UNSEEN &&
        !world.lineOfSight(position, point) &&
        !near.some((box) => within(box, point)),
    );
    return found ? [`light ${String(index)}, a ${light.source}`] : [];
  });
}
