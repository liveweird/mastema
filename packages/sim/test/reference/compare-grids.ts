// Builds the grids and the measure of them, and holds every node, link, part and shut part to it.
import { expect } from 'vitest';

import type { Body, Box } from '../../src';
import type { Fire } from '../../src/fires';
import { gridsOf } from '../../src/paths/grids';
import { type Layers, reached } from '../../src/paths/layers';
import { ACROSS, DOWN } from '../../src/paths/steps';
import { FakeWorld } from '../../src/testing/fake-world';
import { floorGrids } from './floor-grids';

type Numbers = Float64Array | Int32Array | Uint8Array;

/** The first place where the two differ, or -1. `expect` is too slow for each of so many. */
function differs(got: Numbers, wanted: Numbers): number {
  if (got.length !== wanted.length) return Math.min(got.length, wanted.length);
  for (let at = 0; at < wanted.length; at += 1) {
    if (!Object.is(got[at], wanted[at])) return at;
  }
  return -1;
}

function hold(what: string, got: Numbers, wanted: Numbers): void {
  const at = differs(got, wanted);
  if (at < 0) return;
  expect.fail(
    `${what} differ at ${String(at)}: ${String(got[at])} for ${String(wanted[at])}, ` +
      `of ${String(got.length)} and ${String(wanted.length)}`,
  );
}

/** How many pairs of nodes the steps of the links join, as the search takes them. */
export function pairsOf(layers: Layers, links: Uint8Array): number {
  const pairs = new Set<number>();
  const { columns, count, column, y } = layers;
  for (let node = 0; node < count; node += 1) {
    for (let step = 0; step < ACROSS.length; step += 1) {
      if (((links[node] ?? 0) & (1 << step)) === 0) continue;
      const cell = (column[node] ?? 0) + (DOWN[step] ?? 0) * columns + (ACROSS[step] ?? 0);
      const next = reached(layers, cell, y[node] ?? 0);
      pairs.add(Math.min(node, next) * count + Math.max(node, next));
    }
  }
  return pairs.size;
}

/** What was built, told as counts, so that a test can say that it met every kind of thing. */
export interface Built {
  readonly nodes: number;
  readonly extra: number;
  readonly links: number;
  readonly shut: number;
  readonly closed: number;
}

export function heldGrids(
  boxes: readonly Box[],
  bodies: readonly Body[],
  fires: readonly Fire[] = [],
): Built {
  const world = new FakeWorld(boxes);
  const got = gridsOf(world, boxes, bodies, fires);
  const wanted = floorGrids(world, boxes, bodies, fires);

  expect(got.frame).toEqual(wanted.frame);
  expect(got.layers.count).toBe(wanted.layers.count);
  for (const key of ['y', 'above', 'column', 'level', 'bare', 'brink', 'raised', 'firm'] as const) {
    hold(key, got.layers[key], wanted.layers[key]);
  }
  expect(got.grids.length).toBe(wanted.grids.length);
  let links = 0;
  let shut = 0;
  let closed = 0;
  for (const [at, grid] of got.grids.entries()) {
    const other = wanted.grids[at];
    if (!other) continue;
    expect([grid.radius, grid.open]).toEqual([other.radius, other.open]);
    for (const key of ['free', 'links', 'parts', 'shut'] as const) {
      hold(`${key} of ${String(grid.radius)}`, grid[key], other[key]);
    }
    // The heap of a search has room for this many steps, and no more.
    expect(grid.pairs).toBeGreaterThanOrEqual(pairsOf(got.layers, grid.links));
    for (let node = 0; node < grid.links.length; node += 1) {
      if ((grid.links[node] ?? 0) !== 0) links += 1;
      if (grid.free[node] !== 1) closed += 1;
    }
    for (const one of grid.shut) shut += one;
  }
  const { columns, rows } = got.frame;
  return { nodes: got.layers.count, extra: got.layers.count - columns * rows, links, shut, closed };
}
