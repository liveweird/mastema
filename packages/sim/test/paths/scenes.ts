import {
  type Body,
  type Box,
  CLEARANCE,
  createPaths,
  type PathQuery,
  type Point,
  type Waypoint,
} from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';

export const GOBLIN: Body = { radius: 0.3, height: 1.2 };
export const BRUTE: Body = { radius: 0.55, height: 2.1 };

export const at = (x: number, z: number): Point => ({ x, y: 0, z });

/** A box by its ends on the floor, and how high it starts and ends. */
export function box(x0: number, x1: number, z0: number, z1: number, y0 = 0, y1 = 2): Box {
  return {
    centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
    size: { x: x1 - x0, y: y1 - y0, z: z1 - z0 },
  };
}

/** Four walls, 0.5 m thick, around the square from -`half` to `half` about x, z. */
export function ring(x: number, z: number, half: number): Box[] {
  const out = half + 0.5;
  return [
    box(x - out, x + out, z - out, z - half),
    box(x - out, x + out, z + half, z + out),
    box(x - out, x - half, z - out, z + out),
    box(x + half, x + out, z - out, z + out),
  ];
}

export function pathsIn(boxes: readonly Box[], ...bodies: Body[]): PathQuery {
  return createPaths(new FakeWorld(boxes), boxes, bodies);
}

/** The way from one place to another, both ends first and last, or `null` where there is none. */
export function lineOf(
  paths: PathQuery,
  { radius }: Body,
  from: Point,
  to: Point,
): Waypoint[] | null {
  const out: Waypoint[] = [];
  const count = paths.route(radius, from, to, out);
  return count === 0 ? null : [{ x: from.x, y: from.y, z: from.z }, ...out.slice(0, count)];
}

export function lengthOf(line: readonly Waypoint[]): number {
  return line.slice(1).reduce((sum, { x, z }, leg) => {
    const last = line[leg] ?? { x, z };
    return sum + Math.sqrt((x - last.x) * (x - last.x) + (z - last.z) * (z - last.z));
  }, 0);
}

/** Whether a body can be there: what movement sweeps meets no box. */
export function canStand(world: FakeWorld, body: Body, point: Point): boolean {
  return !stops(world, body, point, point);
}

/** Whether movement would be stopped on the way: it sweeps the body grown by the clearance. */
export function stops(world: FakeWorld, body: Body, from: Waypoint, to: Waypoint): boolean {
  const grown = { radius: body.radius + CLEARANCE, height: body.height };
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  return world.sweep(grown, at(from.x, from.z), at(to.x, to.z), hit);
}

/** The legs of a way that movement would be stopped on. */
export function stoppedLegs(world: FakeWorld, body: Body, line: readonly Waypoint[]): number[] {
  return line.slice(1).flatMap((to, leg) => {
    const from = line[leg] ?? to;
    return stops(world, body, from, to) ? [leg] : [];
  });
}
