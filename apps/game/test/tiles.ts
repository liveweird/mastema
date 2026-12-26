// The measuring dungeons: copies of a room side by side. It is a harness, not a level.
import { createHash } from 'node:crypto';

import type { Room } from '@mastema/contracts';
import { hashSim, type Point, RULES_VERSION, simOf, step, TICKS_PER_SECOND } from '@mastema/sim';

import { entry, ROOMS } from '../src/content';
import { setupOf } from '../src/duel';
import { createWorld } from '../src/world/world';
import { withBot } from './difficulty/batch';
import type { KeptRun } from './difficulty/kept';

/** From one copy to the next, in metres. */
const APART = { x: 22, z: 16 } as const;

/**
 * A room of copies of `room`, in rows along x, about the origin. Its player stands in the first copy
 * only, all others in each. A light whose carrier is not in a copy stays where the room puts it.
 */
export function tiled(room: Room, columns: number, rows: number): Room {
  const boxes: Room['boxes'] = [];
  const pieces: Room['pieces'] = [];
  const lights: Room['lights'] = [];
  const spawns: Room['spawns'] = [];
  const areas: Room['areas'] = [];
  const doorways: Room['doorways'] = [];
  for (let copy = 0; copy < columns * rows; copy += 1) {
    const x = ((copy % columns) - (columns - 1) / 2) * APART.x;
    const z = (Math.floor(copy / columns) - (rows - 1) / 2) * APART.z;
    const moved = <T extends Point>(point: T): T => ({ ...point, x: point.x + x, z: point.z + z });
    // The place in the new list of each spawn of the room that is in this copy.
    const ids = new Map<number, number>();
    for (const [id, spawn] of room.spawns.entries()) {
      if (copy > 0 && spawn.control === 'player') continue;
      ids.set(id, spawns.length);
      spawns.push({ ...spawn, position: moved(spawn.position) });
    }
    for (const box of room.boxes) boxes.push({ ...box, centre: moved(box.centre) });
    // A doorway of this copy joins the areas of this copy, which come after those before it.
    const first = areas.length;
    for (const area of room.areas) areas.push({ ...area, centre: moved(area.centre) });
    for (const doorway of room.doorways) {
      const [one, other] = doorway.between;
      doorways.push({
        ...doorway,
        centre: moved(doorway.centre),
        between: [one + first, other + first],
      });
    }
    for (const piece of room.pieces) pieces.push({ ...piece, position: moved(piece.position) });
    for (const light of room.lights) {
      const carriedBy = light.carriedBy === null ? null : (ids.get(light.carriedBy) ?? null);
      lights.push({
        ...light,
        position: moved(light.position),
        towards: light.towards && moved(light.towards),
        carriedBy,
        mount: light.carriedBy !== null && carriedBy === null ? 'none' : light.mount,
      });
    }
  }
  return { ...room, id: `${room.id}-tiled`, boxes, pieces, lights, spawns, areas, doorways };
}

/** Where the second goblin of each copy starts. */
const SECOND = { x: -6, y: 0, z: 4 };

/** Twelve catacombs: 25 characters, the player and two goblins in each copy. */
export function measuringDungeon(): Room {
  const room = entry(ROOMS, 'catacomb');
  const [, goblin] = room.spawns;
  if (!goblin) throw new Error('The catacomb has no goblin');
  return tiled({ ...room, spawns: [...room.spawns, { ...goblin, position: SECOND }] }, 4, 3);
}

/** Where the second goblin of each copy of the room `doors` starts: on the Warrior's side. */
const BESIDE = { x: 4.5, y: 0, z: 2 };

/** Twelve copies of the room `doors`: 25 characters and 12 doors, each shut at the start. */
export function doorRooms(): Room {
  const room = entry(ROOMS, 'doors');
  const [, goblin] = room.spawns;
  if (!goblin) throw new Error('The room doors has no goblin');
  return tiled({ ...room, spawns: [...room.spawns, { ...goblin, position: BESIDE }] }, 4, 3);
}

const SEED = 1;
/** How long a run is held, in ticks. */
export const HELD = 30 * TICKS_PER_SECOND;

/**
 * The measuring dungeon with a brain for everyone, run for 30 seconds: the hash of every second.
 *
 * In Jolt, the world of the game and of the kept fights. The plain world of the tests parts from it
 * here for a moment, for Jolt's boxes are 1 mm smaller, and takes some eight times as long. In Jolt
 * only an arrow asks the ray, and there is none here: these hashes hold the sweep and not the ray.
 */
export async function runDungeon(): Promise<KeptRun> {
  const setup = setupOf(withBot(measuringDungeon()), SEED);
  const fingerprint = createHash('sha256').update(JSON.stringify(setup)).digest('hex');
  const world = await createWorld(setup.boxes);
  try {
    const sim = simOf(setup, world);
    const checkpoints = [];
    while (sim.tick < HELD) {
      step(sim);
      if (sim.tick % TICKS_PER_SECOND === 0) {
        checkpoints.push({ tick: sim.tick, hash: hashSim(sim) });
      }
    }
    return { rulesVersion: RULES_VERSION, setup: fingerprint, checkpoints };
  } finally {
    world.destroy();
  }
}
