import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { frameOf, freeCells, partsOf } from '../../src/paths/grid';
import { flatLayers } from '../../src/paths/layers';
import { linkingFor, linksOf } from '../../src/paths/links';
import { createSearch, DIAGONAL, STRAIGHT } from '../../src/paths/search';
import { between, RUNS } from '../fixtures';
import { createRng } from '../../src/rng';
import { createClearingSearch } from '../reference/clearing-search';
import { box, BRUTE, GOBLIN } from './scenes';

/** The search over one floor of cells, asked with the cells that are free. */
function searcher(columns: number, rows: number) {
  const layers = flatLayers(columns, rows);
  const search = createSearch(layers);
  return (free: Uint8Array, start: number, goal: number, out: Int32Array): number =>
    search(linksOf(layers, free), start, goal, out);
}

/** A search over a map drawn in rows: `#` is closed, `a` and `b` the ends. */
function searched(...rows: string[]): number[] {
  const columns = rows[0]?.length ?? 0;
  const map = rows.join('');
  const free = Uint8Array.from(map, (sign) => (sign === '#' ? 0 : 1));
  const way = new Int32Array(map.length);
  const count = searcher(columns, rows.length)(free, map.indexOf('a'), map.indexOf('b'), way);
  return [...way.subarray(0, count)];
}

/** What a way costs, by the steps in it. */
function costOf(way: Int32Array, count: number, columns: number): number {
  let cost = 0;
  for (let at = 1; at < count; at += 1) {
    const step = Math.abs((way[at] ?? 0) - (way[at - 1] ?? 0));
    cost += step === 1 || step === columns ? STRAIGHT : DIAGONAL;
  }
  return cost;
}

describe('the search', () => {
  it('counts whole numbers: 10 straight and 14 across', () => {
    expect([STRAIGHT, DIAGONAL]).toEqual([10, 14]);
  });

  it('gives the cells from one end to the other, both included', () => {
    expect(searched('a..', '...', '..b')).toEqual([0, 4, 8]);
    expect(searched('a...b')).toEqual([0, 1, 2, 3, 4]);
    expect(searched('ab')).toEqual([0, 1]);
  });

  it('cuts no corner', () => {
    expect(searched('a#', '.b')).toEqual([0, 2, 3]);
    expect(searched('a.', '#b')).toEqual([0, 1, 3]);
    expect(searched('a#', '#b')).toEqual([]);
  });

  it('breaks a tie between two ways by cost and then cell number', () => {
    expect(searched('...', 'a#b', '...')).toEqual([3, 0, 1, 2, 5]);
  });

  it('takes the cheaper way so far before the lower cell number', () => {
    // From the far corner to the middle of the left side: both first steps promise the same whole
    // way. The straight one, to cell 7, has cost less than the one across, to cell 4.
    expect(searched('...', 'b..', '..a')).toEqual([8, 7, 3]);
  });

  it('finds no way to a cell that is walled off', () => {
    expect(searched('a.#.', '..#b', '..#.')).toEqual([]);
  });

  it('finds the same way again after other questions', () => {
    const free = new Uint8Array(100).fill(1);
    const search = searcher(10, 10);
    const first = new Int32Array(100);
    const again = new Int32Array(100);
    const count = search(free, 3, 96, first);
    search(free, 90, 9, again);

    expect(search(free, 3, 96, again)).toBe(count);
    expect([...again.subarray(0, count)]).toEqual([...first.subarray(0, count)]);
  });

  it('after many questions finds what a search that clears the grid finds', () => {
    const rng = createRng(319);
    const search = searcher(24, 18);
    const measure = createClearingSearch(24, 18);
    const free = new Uint8Array(24 * 18);
    const got = new Int32Array(free.length);
    const wanted = new Int32Array(free.length);
    let none = 0;
    for (let question = 0; question < 3000; question += 1) {
      // A new map now and then: between two, a search meets what the last one left.
      if (question % 5 === 0) {
        for (let cell = 0; cell < free.length; cell += 1) free[cell] = rng.next() < 0.75 ? 1 : 0;
      }
      const start = Math.floor(rng.next() * free.length);
      const goal = Math.floor(rng.next() * free.length);
      free[start] = free[goal] = 1;
      const count = measure(free, start, goal, wanted);
      if (count === 0) none += 1;

      expect(search(free, start, goal, got)).toBe(count);
      for (let at = 0; at < count; at += 1) {
        if (got[at] !== wanted[at])
          expect([question, at, got[at]]).toEqual([question, at, wanted[at]]);
      }
    }
    expect(none).toBeGreaterThan(100);
  });

  it('needs room for one step for each pair of cells that are linked, and no more', () => {
    const rng = createRng(319);
    const side = 48;
    const layers = flatLayers(side, side);
    const measure = createClearingSearch(side, side);
    const free = new Uint8Array(side * side);
    const got = new Int32Array(free.length);
    const wanted = new Int32Array(free.length);
    let found = 0;
    for (let map = 0; map < 200; map += 1) {
      for (let cell = 0; cell < free.length; cell += 1) free[cell] = rng.next() < 0.9 ? 1 : 0;
      // From a corner to the far one: a search that meets most of the grid.
      const start = 0;
      const goal = free.length - 1;
      free[start] = free[goal] = 1;
      const linking = linkingFor(layers);
      const links = linksOf(layers, free, undefined, linking);
      const count = measure(free, start, goal, wanted);
      if (count > 0) found += 1;

      expect(createSearch(layers, linking.pairs)(links, start, goal, got)).toBe(count);
      expect([...got.subarray(0, count)]).toEqual([...wanted.subarray(0, count)]);
    }
    expect(found).toBeGreaterThan(150);
  });

  it('finds a way between two cells exactly when they are of one part', async () => {
    const maps = fc.array(fc.boolean(), { minLength: 48, maxLength: 48 });
    const picks = fc.tuple(fc.nat(), fc.nat());

    await fc.assert(
      fc.property(maps, picks, (map, [one, other]) => {
        const free = Uint8Array.from(map, (open) => (open ? 1 : 0));
        const open = [...free.keys()].filter((cell) => free[cell] === 1);
        fc.pre(open.length > 0);
        const start = open[one % open.length] ?? 0;
        const goal = open[other % open.length] ?? 0;
        const layers = flatLayers(8, 6);
        const parts = partsOf(layers, free, linksOf(layers, free));
        const way = new Int32Array(48);

        expect(searcher(8, 6)(free, start, goal, way) > 0).toBe(parts[start] === parts[goal]);
      }),
      { ...RUNS, numRuns: 500 },
    );
  });

  it('a wider body never finds a shorter way', async () => {
    const blocks = fc.array(
      fc
        .record({
          x: between(-4, 4),
          z: between(-4, 4),
          long: between(0.05, 2),
          wide: between(0.05, 2),
        })
        .map(({ x, z, long, wide }) => box(x, x + long, z, z + wide)),
      { minLength: 1, maxLength: 12 },
    );
    const picks = fc.tuple(fc.nat(), fc.nat());

    await fc.assert(
      fc.property(blocks, picks, (boxes, [one, other]) => {
        const frame = frameOf(boxes, [GOBLIN, BRUTE]);
        const narrow = freeCells(frame, boxes, GOBLIN);
        const wide = freeCells(frame, boxes, BRUTE);
        // Ends where both can stand.
        const open = [...wide.keys()].filter((cell) => wide[cell] === 1);
        const start = open[one % open.length] ?? 0;
        const goal = open[other % open.length] ?? 0;
        const search = searcher(frame.columns, frame.rows);
        const way = new Int32Array(wide.length);

        const count = search(wide, start, goal, way);
        fc.pre(count > 0);
        const wider = costOf(way, count, frame.columns);
        const found = search(narrow, start, goal, way);

        expect(found).toBeGreaterThan(0);
        expect(costOf(way, found, frame.columns)).toBeLessThanOrEqual(wider);
      }),
      { ...RUNS, numRuns: 300 },
    );
  });
});
