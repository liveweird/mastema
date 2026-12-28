// The world of a room, as the simulation asks about it. No PlayCanvas here, so tests run it in Node.
import {
  type Box,
  createGround,
  createNear,
  createRay,
  createSweep,
  type IWorldQuery,
} from '@mastema/sim';

import { createJoltWorld } from './jolt-world';

export interface World extends IWorldQuery {
  /** Gives the memory of the physics engine back. Destroy one world before building the next. */
  destroy(): void;
}

/**
 * Jolt answers what blocks a line of sight. The simulation's own sweep moves the characters, its own
 * ray stops the arrows, and its own ground question says what is under a body.
 */
export async function createWorld(boxes: readonly Box[]): Promise<World> {
  const jolt = await createJoltWorld(boxes);
  const near = createNear(boxes);
  return {
    lineOfSight: (from, to) => jolt.lineOfSight(from, to),
    sweep: createSweep(boxes, near),
    ray: createRay(boxes, near),
    ground: createGround(boxes, near),
    destroy: () => {
      jolt.destroy();
    },
  };
}

/** As `createWorld`, for the page of a game, whose player is told what failed. */
export async function startWorld(boxes: readonly Box[]): Promise<World> {
  try {
    return await createWorld(boxes);
  } catch (cause) {
    // Jolt's own message would mean nothing to the player.
    throw new Error('Mastema could not start its physics', { cause });
  }
}
