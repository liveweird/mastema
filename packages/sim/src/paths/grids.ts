// The grid of each radius: which nodes are free, the steps between them, the connected parts and
// which of those are shut. Built once, from the boxes and fires of the setup.
import { type Body, type Box, CLEARANCE, type IWorldQuery } from '../world-query';
import type { Fire } from '../fires';
import { createNear } from '../near';
import { TOUCH } from '../sweep';
import {
  type Frame,
  frameOf,
  freeCells,
  MARGIN,
  middleOf,
  partsOf,
  pocketsOf,
  shutPerched,
  sizesOf,
} from './grid';
import { type Layers, layersOf } from './layers';
import { linkingFor, linksOf } from './links';
import { createWalk, type Walk } from './walk';

/** How many cells to each side of a place are looked at for one that it leads to straight. */
export const NEAR = 3;

/** The grid for bodies of one radius. */
export interface Grid {
  readonly radius: number;
  readonly free: Uint8Array;
  /** The steps that lead from each node. */
  readonly links: Uint8Array;
  /** The connected part of each free node. */
  readonly parts: Int32Array;
  /**
   * 1 for each part that a place where nobody can stand is never given to: a pocket, which the body
   * can leave though no step of the grid does, or one that lies wholly on top of other things.
   */
  readonly shut: Uint8Array;
  /** The part with the most cells: the open floor. */
  readonly largest: number;
  /** How many pairs of nodes are linked, some maybe counted twice: see `Linking`. */
  readonly pairs: number;
  /** The body as movement sweeps it: what stops this stops the character. */
  readonly grown: Body;
  /** The body as a way is pulled straight with: as much room as a free cell keeps. */
  readonly roomy: Body;
}

/** The nodes over all floors and a grid for each radius of the bodies, in the order they come. */
export function gridsOf(
  world: Pick<IWorldQuery, 'sweep' | 'ground'>,
  boxes: readonly Box[],
  bodies: readonly Body[],
  fires: readonly Fire[] = [],
): { frame: Frame; layers: Layers; walk: Walk; grids: readonly Grid[] } {
  const frame = frameOf(boxes, bodies, fires);
  const { originX, originZ, columns } = frame;
  const layers = layersOf(frame, boxes);
  const near = createNear(boxes);
  const walk = createWalk(world, boxes, near, frame, layers);
  const column = (node: number): number => middleOf(originX, (layers.column[node] ?? 0) % columns);
  const row = (node: number): number =>
    middleOf(originZ, Math.floor((layers.column[node] ?? 0) / columns));
  const heightOf = (node: number): number => layers.y[node] ?? 0;
  const linking = linkingFor(layers);

  const gridOf = (radius: number): Grid => {
    // The tallest of a radius, so that nothing is in the way of one that the grid forgot.
    const height = Math.max(
      ...bodies.filter((body) => body.radius === radius).map((body) => body.height),
    );
    const free = freeCells(frame, boxes, { radius, height }, fires, near, layers);
    const grown = { radius: radius + CLEARANCE, height };
    /** Whether the body walks from the middle of one node to that of the other. */
    const walks = (from: number, to: number, trusted: boolean): boolean => {
      const [x, z, toX, toZ] = [column(from), row(from), column(to), row(to)];
      const arrives = walk.to(grown, radius, x, z, heightOf(from), toX, toZ, trusted);
      return Math.abs(arrives - heightOf(to)) <= TOUCH;
    };
    // A step between two free cells at one height is clear of every box: only the ground is asked.
    const links = linksOf(layers, free, (from, to) => walks(from, to, true), linking);
    const { pairs } = linking;
    const parts = partsOf(layers, free, links);
    const sizes = sizesOf(parts);
    const largest = sizes.indexOf(Math.max(...sizes));
    const shut = new Uint8Array(sizes.length);
    // First, for it is told at once and spares a look for a way out of the top of every wall.
    shutPerched(layers, parts, largest, shut);
    pocketsOf(layers, parts, sizes, NEAR, (from, to) => walks(from, to, false), shut);
    return {
      radius,
      free,
      links,
      parts,
      shut,
      largest,
      pairs,
      grown,
      roomy: { radius: radius + MARGIN, height },
    };
  };
  const grids = [...new Set(bodies.map(({ radius }) => radius))].map(gridOf);
  return { frame, layers, walk, grids };
}
