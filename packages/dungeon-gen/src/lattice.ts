/**
 * Cells, storeys and the doorways between them. Sockets are taken in the order of their places, so
 * that the order in which a file lists them decides nothing.
 */
import type { Template, TemplateSocket } from '@mastema/contracts';

export type Side = TemplateSocket['side'];

export const SIDES: readonly Side[] = ['-x', '+x', '-z', '+z'];

const OPPOSITE: Readonly<Record<Side, Side>> = { '-x': '+x', '+x': '-x', '-z': '+z', '+z': '-z' };

const STEP_X: Readonly<Record<Side, number>> = { '-x': -1, '+x': 1, '-z': 0, '+z': 0 };
const STEP_Z: Readonly<Record<Side, number>> = { '-x': 0, '+x': 0, '-z': -1, '+z': 1 };

/** A doorway of the lattice: one side of one cell, on one storey. */
export interface Door {
  readonly x: number;
  readonly z: number;
  readonly storey: number;
  readonly side: Side;
}

/** Where a template stands: the corner of its footprint where x and z are least, and its storey. */
export interface Spot {
  readonly x: number;
  readonly z: number;
  readonly storey: number;
}

/** The doorway that a doorway opens into: the same border, seen from the other side. */
export const across = ({ x, z, storey, side }: Door): Door => ({
  x: x + STEP_X[side],
  z: z + STEP_Z[side],
  storey,
  side: OPPOSITE[side],
});

export const keyOfDoor = ({ x, z, storey, side }: Door): string => [x, z, storey, side].join();

/** The order of two doorways by their places: by storey, then z, then x, then side. */
export const byPlace = (a: Door, b: Door): number =>
  a.storey - b.storey || a.z - b.z || a.x - b.x || SIDES.indexOf(a.side) - SIDES.indexOf(b.side);

/** The cell of a template's own that a socket is in. */
function cellOf({ cells }: Template, { side, cell }: TemplateSocket): { x: number; z: number } {
  if (side === '-x') return { x: 0, z: cell };
  if (side === '+x') return { x: cells.x - 1, z: cell };
  if (side === '-z') return { x: cell, z: 0 };
  return { x: cell, z: cells.z - 1 };
}

export function socketAt(template: Template, index: number): TemplateSocket {
  const socket = template.sockets[index];
  if (!socket) throw new Error(`${template.id} has no socket ${String(index)}`);
  return socket;
}

/** The doorway of a socket of a template that stands at `spot`. */
export function doorOf(template: Template, spot: Spot, index: number): Door {
  const socket = socketAt(template, index);
  const own = cellOf(template, socket);
  return {
    x: spot.x + own.x,
    z: spot.z + own.z,
    storey: spot.storey + socket.storey,
    side: socket.side,
  };
}

/** The places in `sockets` of a template, in the order of where they lie. */
export function socketsByPlace(template: Template): readonly number[] {
  const origin = { x: 0, z: 0, storey: 0 };
  return template.sockets
    .map((_, index) => index)
    .sort((a, b) => byPlace(doorOf(template, origin, a), doorOf(template, origin, b)));
}

/**
 * Where a template has to stand for its socket to meet the doorway `door`, or null when the socket
 * faces the wrong way for that.
 */
export function spotAt(template: Template, index: number, door: Door): Spot | null {
  const target = across(door);
  if (socketAt(template, index).side !== target.side) return null;
  const own = doorOf(template, { x: 0, z: 0, storey: 0 }, index);
  return { x: target.x - own.x, z: target.z - own.z, storey: target.storey - own.storey };
}
