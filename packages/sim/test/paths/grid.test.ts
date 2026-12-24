import { describe, expect, it } from 'vitest';

import { CELL, frameOf, freeCells, MARGIN, partsOf } from '../../src/paths/grid';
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

  it('counts cells that a step leads between as one part', () => {
    const free = Uint8Array.from('..#..' + '.#..#' + '#..##', (sign) => (sign === '#' ? 0 : 1));
    const parts = partsOf({ originX: 0, originZ: 0, columns: 5, rows: 3 }, free);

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
