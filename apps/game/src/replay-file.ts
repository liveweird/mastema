// A recorded fight run again in the world that the game plays in. No PlayCanvas here, so that tests
// run it in Node as well.
import { checkRecording, hashSim, type Recording, replay } from '@mastema/sim';

import { createWorld } from './world/world';

/** What became of a recorded fight, as plain data. */
export interface ReplayResult {
  /** How many ticks it ran. */
  readonly ticks: number;
  /** `hashSim` after the last of them. */
  readonly hash: number;
  /** The tick of the first checkpoint that came out otherwise than in the file, or `null`. */
  readonly differsAt: number | null;
}

/** Runs the fight of a file from start to end, in a world of its own. Throws for a broken file. */
export async function replayFile(file: Recording): Promise<ReplayResult> {
  checkRecording(file);
  const world = await createWorld(file.setup.boxes);
  try {
    const { sim, differsAt } = replay(file, world);
    return { ticks: sim.tick, hash: hashSim(sim), differsAt };
  } finally {
    world.destroy();
  }
}
