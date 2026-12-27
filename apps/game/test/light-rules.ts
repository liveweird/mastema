// Which lights of a room are within sight of a place: those that can light a floor that the camera
// shows a player there. Only so many cast shadows at once, and one without a shadow shines through
// walls (render/shadow-budget.ts). tests/dungeons.test.ts asks the rule of every dungeon.
//
// It errs towards more lights: walls are not looked at, nor how high the light hangs over the floor,
// nor whether there is floor where the picture would show it.
import type { Room, RoomLight } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';

import { CAMERAS, entry, LIGHT_SOURCES } from '../src/content';
import { type FloorPoint, floorShown } from '../src/render/camera';
import { solid } from './room-rules';

/** The most lit casters within sight of a place: the player's torch has the eighth shadow. */
export const MOST_CASTERS = 7;
/** A window as that of the browser tests. A wider one shows more to the sides. */
const ASPECT = 16 / 9;
const { lookAhead } = entry(CAMERAS, 'standard');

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
    const known = shown.get(over) ?? floorShown(ASPECT, over);
    shown.set(over, known);
    return known;
  };
  const casts = ({ source }: RoomLight): boolean => entry(LIGHT_SOURCES, source).castsShadows;
  const within = (at: Point): number[] => {
    const views = floors.map((floor) => shownFrom(floor - at.y));
    return room.lights.flatMap((light, i) => {
      if (!casts(light)) return [];
      // The camera goes this far ahead of the player, any way.
      const reach = entry(LIGHT_SOURCES, light.source).reach + lookAhead;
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

/** Those of a place's casters that burn at the start. */
export const litOf = (room: Room, { casters }: Sight): number[] =>
  casters.filter((i) => room.lights[i]?.lit);

/** The places of `seen`, the sights of a room, that have more lit casters than shadows are kept for. */
export const crowded = (room: Room, seen: readonly Sight[]): string[] =>
  seen.flatMap((sight) => {
    const lit = litOf(room, sight);
    return lit.length > MOST_CASTERS ? [`${sight.name} sees lights ${lit.join(', ')}`] : [];
  });
