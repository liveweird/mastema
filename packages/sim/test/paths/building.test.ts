// The building of the grids against the measure: the grids as they were built before the building was
// made quick (test/reference/floor-grids.ts). Every node, link, part and shut part is the same.
import { describe, expect, it } from 'vitest';

import type { Box } from '../../src';
import type { Fire } from '../../src/fires';
import { partsOf, pocketsOf, sizesOf } from '../../src/paths/grid';
import { flatLayers, layersOf } from '../../src/paths/layers';
import { linkingFor, linksOf } from '../../src/paths/links';
import { createRng, type Rng } from '../../src/rng';
import { heldGrids } from '../reference/compare-grids';
import { pocketsOf as measuredPocketsOf } from '../reference/floor-grids';
import { box, BRUTE, GOBLIN, ring } from './scenes';

/** A tread's rise. */
const RISE = 0.125;
/** Heights that floors and tops take: steps and near steps of one another, and storeys. */
const HEIGHTS = [-2, -0.3, 0, 0, 0, 0, 0.2, 0.25, 0.3, 0.45, 0.6, 0.75, 1, 3, 3.2, 6];

/**
 * A random room of several floors: slabs that meet, overlap and leave gaps, flights of treads, low
 * boxes, walls, ceilings and fires. In half of the rooms everything lies on the lattice of the
 * cells; in the others most edges cut through cells.
 */
function room(rng: Rng, lattice: boolean) {
  const snap = (value: number): number => (lattice ? Math.round(value * 4) / 4 : value);
  const between = (min: number, max: number): number => snap(min + rng.next() * (max - min));
  const upTo = (most: number): number => Math.floor(rng.next() * most);
  const many = (most: number): number[] => Array.from({ length: upTo(most) });
  const height = (): number => HEIGHTS[upTo(HEIGHTS.length)] ?? 0;
  const half = rng.next() < 0.8 ? 4 : 9;

  /** A rectangle of the floor, at least a quarter of a metre wide each way. */
  const patch = (wide: number): [number, number, number, number] => {
    const x = between(-half, half);
    const z = between(-half, half);
    return [x, x + Math.max(0.25, between(0.2, wide)), z, z + Math.max(0.25, between(0.2, wide))];
  };
  const slab = (): Box => {
    const top = height();
    return box(...patch(2 * half), top - (rng.next() < 0.5 ? 0.3 : 3), top);
  };
  const flight = (): Box[] => {
    const x = between(-half, half);
    const z = between(-half, half);
    const long = rng.next() < 0.7 ? 0.3 : 0.5;
    const rise = rng.next() < 0.8 ? RISE : 0.28;
    const wide = between(0.5, 3);
    const along = rng.next() < 0.5;
    return Array.from({ length: 4 + upTo(24) }, (_, tread) => {
      const from = tread * long;
      // Each reaches under the next, as the treads of the templates do.
      const to = from + long + 0.05;
      const top = (tread + 1) * rise;
      return along
        ? box(x + from, x + to, z, z + wide, -0.3, top)
        : box(x, x + wide, z + from, z + to, -0.3, top);
    });
  };
  const thing = (): Box => {
    const x = between(-half, half);
    const z = between(-half, half);
    const long = Math.max(0.25, between(0.1, 4));
    const wide = Math.max(0.05, rng.next() < 0.2 ? rng.next() * 0.3 : between(0.1, 1.5));
    const across = rng.next() < 0.5;
    const base = height() + (rng.next() < 0.1 ? 1.5 : 0);
    const tall = rng.next() < 0.3 ? (rng.next() < 0.5 ? 0.2 : 0.35) : 2;
    return box(x, x + (across ? wide : long), z, z + (across ? long : wide), base, base + tall);
  };

  const boxes: Box[] = [
    // Under all of it, in most rooms: without it much of a room is over nothing.
    ...(rng.next() < 0.7 ? [box(-half - 2, half + 2, -half - 2, half + 2, -0.3, 0)] : []),
    ...many(8).map(slab),
    ...many(3).flatMap(flight),
    ...many(14).map(thing),
    ...(rng.next() < 0.2 ? ring(between(-3, 3), between(-3, 3), 1.5) : []),
  ];
  const fires: Fire[] =
    rng.next() < 0.4
      ? many(5).map(() => ({
          x: between(-half, half),
          y: height() + (rng.next() < 0.5 ? 0.9 : 1.6),
          z: between(-half, half),
          radius: Math.max(0.25, between(0.2, 1.5)),
          edge: 0.45,
        }))
      : [];
  return { boxes, fires };
}

describe('over random rooms of several floors, the grids are built as the measure builds them', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7])('every node, link, part and shut part (part %i)', (part) => {
    const rng = createRng(1_000 + part);
    const met = { extra: 0, links: 0, shut: 0, closed: 0 };
    for (let one = 0; one < 60; one += 1) {
      const { boxes, fires } = room(rng, one % 2 === 0);
      const built = heldGrids(boxes, one % 3 === 0 ? [GOBLIN, BRUTE] : [GOBLIN], fires);
      met.extra += built.extra;
      met.links += built.links;
      met.shut += built.shut;
      met.closed += built.closed;
    }

    // Each kind of thing turns up.
    expect(met.extra).toBeGreaterThan(1000);
    expect(met.links).toBeGreaterThan(10_000);
    expect(met.shut).toBeGreaterThan(50);
    expect(met.closed).toBeGreaterThan(1000);
  });
});

// One box holds up both cells, the second has a low block and the first a plate over it: the step
// there from the floor comes to the block, and the step back from the block to the plate. That is no
// step there and back, whatever the walk says of it: only the plate and the block are linked.
it('links no step whose way back comes to another node', () => {
  const boxes = [
    box(0, 0.5, 0, 0.25, -0.3, 0),
    box(0, 0.25, 0, 0.25, 0.35, 0.45),
    box(0.25, 0.5, 0, 0.25, 0, 0.2),
  ];
  const layers = layersOf({ originX: 0, originZ: 0, columns: 2, rows: 1 }, boxes);
  const linking = linkingFor(layers);
  // Every node free, though no body has room under the plate.
  const links = linksOf(layers, new Uint8Array(layers.count).fill(1), () => true, linking);

  expect(layers.count).toBe(3);
  // The floor, the block and the plate, in that order: the block leads west and the plate east.
  expect([...links]).toEqual([0, 1 << 3, 1 << 4]);
  expect(linking.pairs).toBe(1);
});

// Both floors are level and free right up to the border between them, two metres apart in height.
it('links no floor to a pit beside it', () => {
  const boxes = [
    box(-3, 0, -3, 3, -0.3, 0),
    box(0, 3, -3, 3, -2.3, -2),
    box(-3, 0, 3, 6, -2.3, -2),
  ];

  expect(heldGrids(boxes, [GOBLIN]).links).toBeGreaterThan(100);
});

// The look for a way out of a part passes over a node with nothing larger about it. Every question
// that it asks has to be asked as before, and in the same order.
it('asks for a way out of every part from the same places as the measure', () => {
  const rng = createRng(319);
  const side = 40;
  let asked = 0;
  for (let map = 0; map < 150; map += 1) {
    const layers = flatLayers(side, side);
    const free = new Uint8Array(layers.count);
    for (let node = 0; node < layers.count; node += 1) {
      free[node] = rng.next() < 0.6 ? 1 : 0;
      // Some nodes high up and some over nothing, which lie at 0.
      const pick = rng.next();
      if (pick < 0.15) layers.y[node] = 3;
      else if (pick < 0.4) layers.bare[node] = 1;
    }
    const parts = partsOf(layers, free, linksOf(layers, free, undefined, linkingFor(layers)));
    const sizes = sizesOf(parts);
    const asks = (look: typeof pocketsOf): [number[], Uint8Array] => {
      const questions: number[] = [];
      const shut = look(layers, parts, sizes, 3, (from, to) => {
        questions.push(from * layers.count + to);
        return (from + 7 * to) % 41 === 0;
      });
      return [questions, shut];
    };
    const [questions, shut] = asks(pocketsOf);
    const [wanted, shutBefore] = asks(measuredPocketsOf);
    asked += wanted.length;

    expect(questions).toEqual(wanted);
    expect(shut).toEqual(shutBefore);
  }
  expect(asked).toBeGreaterThan(10_000);
});
