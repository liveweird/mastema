// Rooms and casts drawn from a seed, for fights of brains on many floors: the room of the heights with
// places to stand in it, and terraces with stairs, beams over pits and pillars.
import type { Room } from '@mastema/contracts';

import { entry, ROOMS } from '../apps/game/src/content';

type Spawn = Room['spawns'][number];
type Place = Spawn['position'];

export interface Drawn {
  readonly room: Room;
  readonly stands: readonly Place[];
}

/** The same draws from the same seed, the generator of no part of the game. */
export function draws(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const box = (
  [x0, x1]: [number, number],
  [z0, z1]: [number, number],
  [y0, y1]: [number, number],
  stone: 'floor' | 'wall' = 'floor',
): Room['boxes'][number] => ({
  stone,
  centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
  size: { x: x1 - x0, y: y1 - y0, z: z1 - z0 },
});

/** The room of the heights, with places on each of its floors. */
export function heightsRoom(seed: number): Drawn {
  const r = draws(seed);
  // x from and to, z from and to, and the floor.
  const floors: [number, number, number, number, number][] = [
    [2, 9, -1.5, 7, 0],
    [-8.5, -7.6, -8, -4, 3],
    [-6, -4.5, -8, -6.2, 3],
    [6, 9, -7.5, -4.5, 0.75],
    [-6.5, -1.5, 3, 4.7, -2],
    [-10, -7.6, -2, 8, 0],
    [-7, 2, -3.5, -0.6, 0],
    [3, 5, -7.5, -6.2, 0],
  ];
  const stands = floors.flatMap(([x0, x1, z0, z1, y]) =>
    Array.from({ length: 8 }, () => ({ x: x0 + r() * (x1 - x0), y, z: z0 + r() * (z1 - z0) })),
  );
  return { room: entry(ROOMS, 'heights'), stands };
}

/** Cells of 3 m at heights of their own, walled round, with stairs between some of them. */
export function terraces(seed: number): Drawn {
  const r = draws(seed);
  const CELL = 3;
  const count = 3 + Math.floor(r() * 2);
  const half = (count * CELL) / 2;
  const levels = [0, 0, 0, 0, -1.5, -0.5, 0.5, 1.5, -3];
  const heights = Array.from({ length: count }, () =>
    Array.from({ length: count }, () => levels[Math.floor(r() * levels.length)] ?? 0),
  );
  const height = (i: number, j: number): number => heights[i]?.[j] ?? 0;
  const boxes: Room['boxes'] = [];
  const stands: Place[] = [];
  const stairs = new Set<string>();
  const cell = (i: number, j: number, top: number): void => {
    const x0 = -half + i * CELL;
    const z0 = -half + j * CELL;
    boxes.push(box([x0 - 0.02, x0 + CELL + 0.02], [z0 - 0.02, z0 + CELL + 0.02], [-4, top]));
  };
  // Treads in a cell that rise along x from its height to its neighbour's.
  for (let i = 0; i + 1 < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      const a = height(i, j);
      const b = height(i + 1, j);
      if (Math.abs(a - b) <= 0.3 || Math.abs(a - b) > 1.5 || r() >= 0.6) continue;
      stairs.add(`${String(i)},${String(j)}`);
      const x0 = -half + i * CELL;
      const z0 = -half + j * CELL;
      const low = Math.min(a, b);
      const treads = Math.round((Math.max(a, b) - low) / 0.125) - 1;
      const run = Math.min(0.3, CELL / Math.max(1, treads));
      const narrow = r() < 0.5;
      const across: [number, number] = narrow ? [z0 + 0.5, z0 + 1.7] : [z0, z0 + CELL];
      cell(i, j, low);
      for (let k = 1; k <= treads; k += 1) {
        const along: [number, number] =
          b > a
            ? [x0 + CELL - (treads - k + 1) * run, x0 + CELL - (treads - k) * run + 0.05]
            : [x0 + (treads - k) * run - 0.05, x0 + (treads - k + 1) * run];
        boxes.push(box(along, across, [-4, low + k * 0.125]));
      }
    }
  }
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      if (stairs.has(`${String(i)},${String(j)}`)) continue;
      const x0 = -half + i * CELL;
      const z0 = -half + j * CELL;
      const top = height(i, j);
      cell(i, j, top);
      for (let k = 0; k < 6; k += 1) {
        stands.push({ x: x0 + 0.65 + r() * 1.7, y: top, z: z0 + 0.65 + r() * 1.7 });
      }
      // A beam at the height 0 across a low cell.
      if (top < 0 && r() < 0.6) {
        const wide = 0.4 + r() * 1.2;
        const at = 0.2 + r() * (CELL - 0.4 - wide);
        const across = r() < 0.5;
        const [left, right] = across ? [-0.02, CELL + 0.02] : [at, at + wide];
        const [far, near] = across ? [at, at + wide] : [-0.02, CELL + 0.02];
        boxes.push(box([x0 + left, x0 + right], [z0 + far, z0 + near], [-0.3, 0]));
      }
      // A pillar or a low wall.
      if (r() < 0.15) {
        const x = x0 + 0.8 + r() * 1.2;
        const z = z0 + 0.8 + r() * 1.2;
        boxes.push(box([x, x + 0.3 + r()], [z, z + 0.3 + r()], [top, top + 2.5], 'wall'));
      }
    }
  }
  const outer: [number, number] = [-half - 0.5, half + 0.5];
  boxes.push(box([-half - 0.5, -half], outer, [-4, 4], 'wall'));
  boxes.push(box([half, half + 0.5], outer, [-4, 4], 'wall'));
  boxes.push(box([-half, half], [-half - 0.5, -half], [-4, 4], 'wall'));
  boxes.push(box([-half, half], [half, half + 0.5], [-4, 4], 'wall'));
  const lights: Room['lights'] = Array.from({ length: 6 }, () => ({
    source: 'brazier',
    position: { x: -half + 1 + r() * (2 * half - 2), y: 3, z: -half + 1 + r() * (2 * half - 2) },
    lit: true,
    mount: 'none',
    towards: null,
    carriedBy: null,
  }));
  const room: Room = {
    ...entry(ROOMS, 'heights'),
    id: `terraces-${String(seed)}`,
    boxes,
    pieces: [],
    lights,
    spawns: [],
    areas: [],
    doorways: [],
  };
  return { room, stands };
}

const ENEMIES = ['goblin-skirmisher', 'goblin-archer', 'orc-warrior', 'orc-brute'];

/**
 * The room with the bot as the Warrior and one to four enemies, each on one of its places and facing
 * the Warrior, more or less. `near` keeps them within 6 m of him.
 */
export function populated({ room, stands }: Drawn, seed: number, near: boolean): Room {
  const r = draws(seed * 7919 + 1);
  const count = 1 + Math.floor(r() * 4);
  const taken: Place[] = [];
  const pick = (): Place | null => {
    for (let tries = 0; tries < 200; tries += 1) {
      const place = stands[Math.floor(r() * stands.length)];
      if (!place) return null;
      if (
        taken.some(
          (other) =>
            Math.hypot(other.x - place.x, other.z - place.z) < 1.3 &&
            Math.abs(other.y - place.y) < 2,
        )
      ) {
        continue;
      }
      const first = taken[0];
      if (near && first && Math.hypot(first.x - place.x, first.z - place.z) > 6) continue;
      taken.push(place);
      return place;
    }
    return null;
  };
  const first = pick();
  if (!first) throw new Error('There is no place');
  const spawns: Spawn[] = [
    {
      character: 'warrior',
      control: 'brain',
      personality: 'average-player',
      position: first,
      facing: Math.floor(r() * 360),
    },
  ];
  for (let i = 0; i < count; i += 1) {
    const place = pick();
    if (!place) break;
    const who = ENEMIES[Math.floor(r() * ENEMIES.length)] ?? 'goblin-skirmisher';
    const at = (Math.atan2(first.z - place.z, first.x - place.x) * 180) / Math.PI;
    const facing = Math.floor((at + 360 + (r() - 0.5) * 60) % 360);
    spawns.push({ character: who, control: 'brain', personality: who, position: place, facing });
  }
  return { ...room, spawns };
}
