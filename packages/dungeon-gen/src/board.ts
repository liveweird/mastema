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

/** A point to go back to: how much there was. */
export interface Mark {
  readonly placed: number;
  readonly joins: number;
}

/** The lowest and the highest floor of the template on a cell, in storeys. */
interface Floors {
  readonly low: number;
  readonly high: number;
}

/** A cell as one number: what is asked of the cells is asked often, and a number is quick. */
const keyOf = (x: number, z: number): number => x * 65536 + z;

const keyOfEnd = ({ placed, socket }: JoinEnd): string => [placed, socket].join();

function cellsOf({ cells }: Template, spot: Spot): { x: number; z: number }[] {
  return Array.from({ length: cells.x }, (_, i) =>
    Array.from({ length: cells.z }, (_, j) => ({ x: spot.x + i, z: spot.z + j })),
  ).flat();
}

/** The lowest and highest of a row of values. */
function spread(least: readonly number[], most: readonly number[]): number {
  return Math.max(...most) - Math.min(...least);
}

export class Board {
  readonly placed: Placed[] = [];
  readonly joins: [JoinEnd, JoinEnd][] = [];
  /** The two templates that each loop joins. A loop is noted once it is whole. */
  readonly loops: [number, number][] = [];
  readonly #cells = new Map<number, Floors>();
  readonly #joined = new Set<string>();
  /**
   * How many cells the layout may span along x or z. A cell is kept free on each side, for what a
   * template reaches past its footprint.
   */
  readonly #span: number;
  readonly #storeys: number;
  /**
   * How many cells towards -x and -z of itself a template can hide, by how many storeys it lies
   * higher: the first entry is for one storey (ADR 0010).
   */
  readonly #behind: readonly { readonly x: number; readonly z: number }[];

  constructor({ cell, storey, storeys, hides }: DungeonKind) {
    this.#span = Math.floor((2 * MOST_METRES) / cell) - 2;
    this.#storeys = storeys;
    this.#behind = Array.from({ length: storeys - 1 }, (_, i) => {
      const height = (i + 1) * storey + hides.lowWall;
      return { x: Math.ceil((height * hides.x) / cell), z: Math.ceil((height * hides.z) / cell) };
    });
  }

  get(index: number): Placed {
    const placed = this.placed[index];
    if (!placed) throw new Error(`nothing is placed at ${String(index)}`);
    return placed;
  }

  /** Whether a floor `up` storeys higher hides what lies `x` and `z` cells behind it. */
  #hides(up: number, x: number, z: number): boolean {
    const behind = this.#behind[up - 1];
    return behind !== undefined && x <= behind.x && z <= behind.z;
  }

  /**
   * Whether a template at a spot would hide a lower one from the camera, or be hidden by a higher
   * one. The camera looks from +x and +z, so what hides lies that way from what it hides.
   */
  #blocksSight(template: Template, spot: Spot): boolean {
    const [low, high] = [spot.storey, spot.storey + template.rise];
    // The most storeys hide the furthest.
    const furthest = this.#behind.at(-1);
    if (!furthest) return false;
    return cellsOf(template, spot).some(({ x, z }) => {
      for (let i = 0; i <= furthest.x; i++) {
        for (let j = 0; j <= furthest.z; j++) {
          const under = this.#cells.get(keyOf(x - i, z - j));
          if (under && this.#hides(high - under.low, i, j)) return true;
          const over = this.#cells.get(keyOf(x + i, z + j));
          if (over && this.#hides(over.high - low, i, j)) return true;
        }
      }
      return false;
    });
  }

  /**
   * Whether a template can stand at a spot: no cell of it is taken on any storey, the layout stays
   * within its span and its storeys, and nothing comes to lie higher where the camera would have it
   * hide what lies lower.
   */
  fits(template: Template, spot: Spot): boolean {
    if (cellsOf(template, spot).some(({ x, z }) => this.#cells.has(keyOf(x, z)))) return false;
    const all = [...this.placed, { template, spot }];
    const bounded =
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
      ) < this.#storeys;
    return bounded && !this.#blocksSight(template, spot);
  }

  /** Puts a template down, which has to fit, and gives its place in `placed`. */
  add(template: Template, spot: Spot, part: Part): number {
    const floors = { low: spot.storey, high: spot.storey + template.rise };
    for (const { x, z } of cellsOf(template, spot)) this.#cells.set(keyOf(x, z), floors);
    return this.placed.push({ template, part, spot }) - 1;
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
      for (const { x, z } of cellsOf(template, spot)) this.#cells.delete(keyOf(x, z));
    }
    for (const [a, b] of this.joins.splice(joins)) {
      this.#joined.delete(keyOfEnd(a));
      this.#joined.delete(keyOfEnd(b));
    }
  }
}
