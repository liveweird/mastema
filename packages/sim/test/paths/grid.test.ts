import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CELL, frameOf, freeCells, MARGIN, partsOf } from '../../src/paths/grid';
import { flatLayers } from '../../src/paths/layers';
import { linksOf } from '../../src/paths/links';
import { between, RUNS } from '../fixtures';
import { freeCellsBoxByBox } from '../reference/whole-grid-paths';
import { box, BRUTE, GOBLIN } from './scenes';

const PILLAR = box(-0.5, 0.5, -0.5, 0.5);

/** Whether the cell that holds the place is free. */
function freeAt(boxes: readonly (typeof PILLAR)[], x: number, z: number, body = GOBLIN): boolean {
  const frame = frameOf(boxes, [body]);
  const column = Math.floor((x - frame.originX) / CELL);
  const row = Math.floor((z - frame.originZ) / CELL);
  return freeCells(frame, boxes, body)[row * frame.columns + column] === 1;
}

describe('the grid', () => {
  it('has cells of a quarter of a metre, and keeps 5 cm besides the radius', () => {
    expect([CELL, MARGIN]).toEqual([0.25, 0.05]);
  });

  it('closes a cell whose centre is nearer to a box than the radius and 5 cm', () => {
    // The centres about the pillar's face at x = -0.5 are 0.125 m and 0.375 m out.
    expect(freeAt([PILLAR], -0.6, 0.1)).toBe(false);
    expect(freeAt([PILLAR], -0.8, 0.1)).toBe(true);
    // Too near for a wider body.
    expect(freeAt([PILLAR], -0.8, 0.1, BRUTE)).toBe(false);
    // 0.177 m from the corner is near, and 0.53 m is not, though each axis alone is near.
    expect(freeAt([PILLAR], -0.6, -0.6)).toBe(false);
    expect(freeAt([PILLAR], -0.8, -0.8)).toBe(true);
  });

  it('closes nothing for what a body walks over or under', () => {
    /** With two boxes far off and in the way, so that there is a grid to ask. */
    const near = (y0: number, y1: number) => [
      box(-0.5, 0.5, -0.5, 0.5, y0, y1),
      box(-4, -3, -4, -3),
      box(3, 4, 3, 4),
    ];

    expect(freeAt(near(0, 0.3), 0, 0)).toBe(true);
    expect(freeAt(near(1.2, 2), 0, 0)).toBe(true);
    expect(freeAt(near(0, 0.31), 0, 0)).toBe(false);
    expect(freeAt(near(1.19, 2), 0, 0)).toBe(false);
  });

  it('closes what it would close box by box, asking the near grid a block at a time', async () => {
    // Wide enough for many blocks of the near grid, with boxes and fires across their borders.
    const blocks = fc.array(
      fc
        .record({
          x: between(-12, 12),
          z: between(-12, 12),
          long: between(0.05, 9),
          wide: between(0.05, 2),
          high: fc.constantFrom(2, 2, 0.2),
        })
        .map(({ x, z, long, wide, high }) => box(x, x + long, z, z + wide, 0, high)),
      { maxLength: 30 },
    );
    const fires = fc.array(
      fc.record({
        x: between(-12, 12),
        // Low enough to reach a body on the floor.
        y: fc.constant(1),
        z: between(-12, 12),
        radius: between(0.2, 2),
        edge: fc.constant(0.45),
      }),
      { maxLength: 3 },
    );
    const bodies = fc.constantFrom(GOBLIN, BRUTE);

    await fc.assert(
      fc.property(blocks, fires, bodies, (boxes, burning, body) => {
        const frame = frameOf(boxes, [GOBLIN, BRUTE], burning);
        const got = freeCells(frame, boxes, body, burning);
        const wanted = freeCellsBoxByBox(frame, boxes, body, burning);
        const differs = got.findIndex((value, cell) => value !== wanted[cell]);

        expect([got.length, differs]).toEqual([wanted.length, -1]);
      }),
      RUNS,
    );
  });

  it('counts cells that a step leads between as one part', () => {
    const free = Uint8Array.from('..#..' + '.#..#' + '#..##', (sign) => (sign === '#' ? 0 : 1));
    const layers = flatLayers(5, 3);
    const parts = partsOf(layers, free, linksOf(layers, free));

    // The two on the left touch the rest only at corners, which no step cuts.
    expect([...parts]).toEqual([0, 0, -1, 1, 1, 0, -1, 1, 1, -1, -1, 1, 1, -1, -1]);
  });

  it('has a free ring around all that is in the way, and no more', () => {
    const frame = frameOf([PILLAR, box(-50, 50, -50, 50, -0.3, 0)], [GOBLIN, BRUTE]);
    const free = freeCells(frame, [PILLAR], BRUTE);
    const ring = [...free.keys()].filter((cell) => {
      const column = cell % frame.columns;
      const row = Math.floor(cell / frame.columns);
      return column === 0 || row === 0 || column === frame.columns - 1 || row === frame.rows - 1;
    });

    expect(ring.filter((cell) => free[cell] !== 1)).toEqual([]);
    expect(frame).toEqual({ originX: -1.5, originZ: -1.5, columns: 12, rows: 12 });
  });

  it('has no cell when nothing is in the way', () => {
    expect(frameOf([box(-5, 5, -5, 5, -0.3, 0)], [GOBLIN])).toMatchObject({ columns: 0, rows: 0 });
  });
});
