/** The templates that have been placed so far, which cells they take and which sockets are joined. */
import type { DungeonKind, Template } from '@mastema/contracts';

import { byPlace, type Door, doorOf, socketsByPlace, type Spot } from './lattice';
import type { JoinEnd, Part } from './plan';

/** The furthest that a coordinate of a room may lie from its origin, by its schema, in metres. */
const MOST_METRES = 100;

export interface Placed {
  readonly template: Template;
  readonly part: Part;
  readonly spot: Spot;
}

export interface FreeDoor {
  readonly end: JoinEnd;
  readonly door: Door;
}

export interface Loop {
  /** The two templates that it joins. */
  readonly ends: readonly [number, number];
  /** The joins of its way, as places in `joins`: from `first`, up to and without `after`. */
  readonly first: number;
  readonly after: number;
}

/** A point to go back to: how much there was. */
export interface Mark {
  readonly placed: number;
  readonly joins: number;
}

/**
 * A cell of a storey as one number: what is asked of the cells is asked often, and a number is quick.
 * No z or storey of a layout comes near 32,768, so no two cells share one.
 */
const keyOf = (x: number, z: number, storey: number): number => (x * 65536 + z) * 65536 + storey;

const keyOfEnd = ({ placed, socket }: JoinEnd): string => [placed, socket].join();

/** The cells that a template at a spot takes: those of its footprint, on each of its storeys. */
function cellsOf({ cells, rise }: Template, spot: Spot): number[] {
  return Array.from({ length: cells.x }, (_, i) =>
    Array.from({ length: cells.z }, (_, j) =>
      Array.from({ length: rise + 1 }, (_, up) => keyOf(spot.x + i, spot.z + j, spot.storey + up)),
    ),
  ).flat(2);
}

/** The lowest and highest of a row of values. */
function spread(least: readonly number[], most: readonly number[]): number {
  return Math.max(...most) - Math.min(...least);
}

export class Board {
  readonly placed: Placed[] = [];
  readonly joins: [JoinEnd, JoinEnd][] = [];
  /** A loop is noted once it is whole. */
  readonly loops: Loop[] = [];
  /** Which template holds each cell that is taken, by its place in `placed`. */
  readonly #cells = new Map<number, number>();
  readonly #joined = new Set<string>();
  /**
   * How many cells the layout may span along x or z. A cell is kept free on each side, for what a
   * template reaches past its footprint.
   */
  readonly #span: number;
  readonly #storeys: number;

  constructor({ cell, storeys }: DungeonKind) {
    this.#span = Math.floor((2 * MOST_METRES) / cell) - 2;
    this.#storeys = storeys;
  }

  get(index: number): Placed {
    const placed = this.placed[index];
    if (!placed) throw new Error(`nothing is placed at ${String(index)}`);
    return placed;
  }

  /** The template that takes a cell on a storey, as its place in `placed`, if any does. */
  holder(x: number, z: number, storey: number): number | undefined {
    return this.#cells.get(keyOf(x, z, storey));
  }

  /**
   * Whether a template can stand at a spot: no cell of it is taken on any of its storeys, and the
   * layout stays within its span and its storeys. One template may lie over another.
   */
  fits(template: Template, spot: Spot): boolean {
    if (cellsOf(template, spot).some((key) => this.#cells.has(key))) return false;
    const all = [...this.placed, { template, spot }];
    return (
      spread(
        all.map(({ spot }) => spot.x),
        all.map(({ template, spot }) => spot.x + template.cells.x),
      ) <= this.#span &&
      spread(
        all.map(({ spot }) => spot.z),
        all.map(({ template, spot }) => spot.z + template.cells.z),
      ) <= this.#span &&
      spread(
        all.map(({ spot }) => spot.storey),
        all.map(({ template, spot }) => spot.storey + template.rise),
      ) < this.#storeys
    );
  }

  /** Puts a template down, which has to fit, and gives its place in `placed`. */
  add(template: Template, spot: Spot, part: Part): number {
    const index = this.placed.push({ template, part, spot }) - 1;
    for (const key of cellsOf(template, spot)) this.#cells.set(key, index);
    return index;
  }

  join(a: JoinEnd, b: JoinEnd): void {
    this.joins.push([a, b]);
    this.#joined.add(keyOfEnd(a)).add(keyOfEnd(b));
  }

  isJoined(end: JoinEnd): boolean {
    return this.#joined.has(keyOfEnd(end));
  }

  /** Whether two placed templates have a doorway between them. */
  meet(a: number, b: number): boolean {
    return this.joins.some(
      ([one, two]) =>
        (one.placed === a && two.placed === b) || (one.placed === b && two.placed === a),
    );
  }

  /** Whether two placed templates are both passages of loops. */
  bothLoops(a: number, b: number): boolean {
    return this.get(a).part === 'loop' && this.get(b).part === 'loop';
  }

  /** The exit, or -1 where none is placed yet. */
  exit(): number {
    return this.placed.findIndex(({ part }) => part === 'exit');
  }

  /** The last main room before the exit, or the entrance where there is none. */
  beforeExit(): number {
    const last = this.placed.findLastIndex(({ part }) => part === 'main');
    return Math.max(0, last);
  }

  /** What the joins lead to from `from` without passing through `without`. */
  reach(from: number, without?: number): ReadonlySet<number> {
    const seen = new Set(from === without ? [] : [from]);
    // The set grows while it is read, until nothing new is met.
    for (const here of seen) {
      for (const [a, b] of this.joins) {
        const to = a.placed === here ? b.placed : b.placed === here ? a.placed : without;
        if (to !== undefined && to !== without) seen.add(to);
      }
    }
    return seen;
  }

  /** The doorway of a socket of a placed template. */
  doorOf({ placed, socket }: JoinEnd): Door {
    const { template, spot } = this.get(placed);
    return doorOf(template, spot, socket);
  }

  /** The sockets of these placed templates that nothing joins, in the order of their places. */
  freeDoors(indices: readonly number[] = this.placed.map((_, index) => index)): FreeDoor[] {
    return indices
      .flatMap((placed) =>
        socketsByPlace(this.get(placed).template).map((socket) => ({ placed, socket })),
      )
      .filter((end) => !this.isJoined(end))
      .map((end) => ({ end, door: this.doorOf(end) }))
      .sort((a, b) => byPlace(a.door, b.door));
  }

  mark(): Mark {
    return { placed: this.placed.length, joins: this.joins.length };
  }

  /** Takes up again all that was placed and joined since `mark`. */
  restore({ placed, joins }: Mark): void {
    for (const { template, spot } of this.placed.splice(placed)) {
      for (const key of cellsOf(template, spot)) this.#cells.delete(key);
    }
    for (const [a, b] of this.joins.splice(joins)) {
      this.#joined.delete(keyOfEnd(a));
      this.#joined.delete(keyOfEnd(b));
    }
  }
}
