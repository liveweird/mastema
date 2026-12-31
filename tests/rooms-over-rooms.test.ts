// Rooms over rooms (slice 19b of docs/milestones/m4-rooms.md), in dungeons of the real templates:
// what the ear and the senses ask of a place, and the cut of a thing. It is here because a package
// may not read content/.
import { type Dungeon, generate } from '@mastema/dungeon-gen';
import { createAreaAt, createSim, type Point, type Sim, soundDistance } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  DUNGEONS,
  entry,
  PIECES,
  TEMPLATES,
} from '../apps/game/src/content';
import { boxesOf } from '../apps/game/src/world/pieces';
import { stoodIn } from '../apps/game/test/shape-rules';

const KIND = entry(DUNGEONS, 'catacombs');
const { storey } = KIND;
const templates = Object.values(TEMPLATES);
const EYES = Math.max(...Object.values(CHARACTERS).map(({ eyeHeight }) => eyeHeight));

const dungeons: readonly Dungeon[] = Array.from({ length: 1000 }, (_, seed) =>
  generate(seed, KIND, templates),
);

/** A template over another, by their places in the plan, and the middle of a cell that both take. */
interface Pair {
  readonly under: number;
  readonly over: number;
  readonly x: number;
  readonly z: number;
}

/** The pairs of a dungeon whose upper template begins on the storey over the lower one. */
function pairs({ room, plan }: Dungeon): Pair[] {
  const placed = plan.templates.map(({ template, cell, storey: low }, i) => ({
    cell,
    low,
    high: low + entry(TEMPLATES, template).rise,
    cells: entry(TEMPLATES, template).cells,
    area: room.areas[i] ?? expect.fail(),
  }));
  return placed.flatMap((a, under) =>
    placed.flatMap((b, over): Pair[] => {
      const x = Math.max(a.cell.x, b.cell.x);
      const z = Math.max(a.cell.z, b.cell.z);
      const shared =
        x < Math.min(a.cell.x + a.cells.x, b.cell.x + b.cells.x) &&
        z < Math.min(a.cell.z + a.cells.z, b.cell.z + b.cells.z);
      if (!shared || b.low !== a.high + 1) return [];
      // The corner of an area is the corner of its template.
      const at = (axis: 'x' | 'z', cell: number): number =>
        a.area.centre[axis] - a.area.size[axis] / 2 + (cell - a.cell[axis] + 0.5) * KIND.cell;
      return [{ under, over, x: at('x', x), z: at('z', z) }];
    }),
  );
}

const stacked = dungeons.filter((dungeon) => pairs(dungeon).length > 0);

const simOf = ({ room }: Dungeon, doorways = room.doorways): Sim =>
  createSim({
    seed: 1,
    world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    lights: [],
    areas: room.areas,
    doorways,
  });

/**
 * A room with sockets on two storeys, a gallery hall or a pit: it is open from floor to floor, so a
 * sound goes up through it, and by a shorter way than a stair gives.
 */
const isOpenRoom = (template: string): boolean => {
  const { kind, sockets } = entry(TEMPLATES, template);
  return kind === 'room' && sockets.some(({ storey: up }) => up > 0);
};

/** The dungeon with the doorways of its open rooms walled up: its floors are joined by stairs alone. */
const byStairs = (dungeon: Dungeon): Sim =>
  simOf(
    dungeon,
    dungeon.room.doorways.filter(({ between }) =>
      between.every((area) => !isOpenRoom(dungeon.plan.templates[area]?.template ?? '')),
    ),
  );

describe('the dungeons with a room over another', () => {
  // A way from a floor to the floor over it goes by a stair, and so is longer than one, or through
  // the open air of a room of two storeys.
  it('let no sound through the floor between', () => {
    const through: string[] = [];
    let asked = 0;
    for (const dungeon of stacked) {
      const { room, plan } = dungeon;
      const sim = simOf(dungeon);
      const walled = byStairs(dungeon);
      const areaAt = createAreaAt(room.areas);
      /** The floor of the lowest storey of a template: the plan counts storeys from y = 0. */
      const floorOf = (placed: number): number => (plan.templates[placed]?.storey ?? NaN) * storey;
      for (const { under, over, x, z } of pairs(dungeon)) {
        const below: Point = { x, y: floorOf(under), z };
        const above: Point = { x, y: floorOf(over), z };
        asked += 1;
        const way = soundDistance(sim.world, below, above);
        const back = soundDistance(sim.world, above, below);
        const joined = room.doorways.some(
          ({ between }) => between.includes(under) && between.includes(over),
        );
        // Three cells of 4 m: what the shortest stair runs from doorway to doorway.
        const stairs = soundDistance(walled.world, below, above);
        const apart = areaAt(below) === under && areaAt(above) === over && !joined;
        if (!apart || stairs < 12 || back !== way) {
          through.push(`seed ${String(plan.seed)}: ${String(under)} and ${String(over)}`);
        }
      }
    }

    expect(asked).toBeGreaterThan(100);
    expect(through).toEqual([]);
  });

  // A sound goes straight from a place that is in no area, or in the wrong one.
  it('hold every place where a body stands, and its eyes, in one and the same area', () => {
    const lost: string[] = [];
    for (const { room, plan } of stacked.slice(0, 12)) {
      const boxes = boxesOf(room, PIECES, BURNABLES);
      const areaAt = createAreaAt(room.areas);
      const start = plan.marks.filter(({ mark }) => mark === 'start');
      const stood = stoodIn(
        room,
        new FakeWorld(boxes),
        start.map(({ position }) => position),
      );
      for (const place of stood) {
        const feet = areaAt(place);
        if (feet < 0 || areaAt({ ...place, y: place.y + EYES }) !== feet) {
          lost.push(`seed ${String(plan.seed)}: ${JSON.stringify(place)}`);
        }
      }
    }

    expect(lost.slice(0, 5)).toEqual([]);
  });

  // The cut takes a thing of a room with its area, by the middle of what is drawn of it.
  it('hold the middle of every solid box and every light in an area', () => {
    const lost = dungeons.flatMap(({ room, plan }) => {
      const areaAt = createAreaAt(room.areas);
      const middles = [
        ...boxesOf(room, PIECES, BURNABLES).map(({ centre }) => centre),
        // A shaft is of the room that it falls into: its light hangs over the ceiling.
        ...room.lights.map(({ position, towards }) => towards ?? position),
      ];
      const outside = middles.filter((point) => areaAt(point) < 0);
      return outside.length === 0
        ? []
        : [`seed ${String(plan.seed)}: ${JSON.stringify(outside[0])}`];
    });

    expect(lost.slice(0, 5)).toEqual([]);
  });
});
