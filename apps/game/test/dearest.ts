// The dearest tick of a fight, as the game plays it (slice 21f of docs/milestones/m4-near.md). The
// same fight runs several times over. For each tick the fastest of its times counts, and of those
// the largest, so that a pause of the garbage collector or a neighbour's load does not count.
import type { Room } from '@mastema/contracts';
import { describeBrain, hashSim, type PathQuery, type Sim } from '@mastema/sim';

import { createDuel, type Duel, setupOf } from '../src/duel';
import { createWorld } from '../src/world/world';

const SEED = 1;

/** The dearest of the ticks, counted from 1, of runs that each give the time of every tick. */
export function dearestOf(runs: readonly (readonly number[])[]): { tick: number; ms: number } {
  const [first = []] = runs;
  let dearest = { tick: 0, ms: 0 };
  for (let at = 0; at < first.length; at += 1) {
    const ms = Math.min(...runs.map((run) => run[at] ?? Infinity));
    if (ms > dearest.ms) dearest = { tick: at + 1, ms };
  }
  return dearest;
}

/** What happened on a tick. */
interface Happened {
  /** The kinds of its events. */
  readonly events: readonly string[];
  /** How many brains chose what to do. */
  readonly chose: number;
  /** How many routes were asked. */
  readonly routes: number;
}

export interface Dearest extends Happened {
  readonly tick: number;
  readonly ms: number;
  /** Whether the game took a checkpoint on it. */
  readonly checkpoint: boolean;
  /** One `hashSim` after the last tick, with every brain at work, in milliseconds. */
  readonly hash: number;
  /** How many blows were committed in the whole fight. */
  readonly blows: number;
}

/** Runs the fight once, untimed, and tells what happens on each tick. */
function tell(duel: Duel, ticks: number): { happened: Happened[]; blows: number } {
  const { paths } = duel.sim as Sim & { readonly paths: PathQuery };
  const route = paths.route.bind(paths);
  let routes = 0;
  paths.route = (...question) => {
    routes += 1;
    return route(...question);
  };
  let blows = 0;
  const happened = Array.from({ length: ticks }, (): Happened => {
    routes = 0;
    duel.tick();
    const { sim } = duel;
    const events = sim.events.map(({ kind }) => kind);
    blows += events.filter((kind) => kind === 'committed').length;
    const chose = sim.characters.filter(
      ({ id }) => describeBrain(sim, id).decision?.chosenAt === sim.tick,
    ).length;
    return { events, chose, routes };
  });
  return { happened, blows };
}

/**
 * The dearest tick of the fight in the room, over `ticks` ticks: a whole tick of the game but for
 * the picture, so with the checkpoint of its recorder. `runs` runs of it are timed.
 */
export async function timeDearest(
  room: Room,
  { ticks, runs, begin }: { ticks: number; runs: number; begin?: (sim: Sim) => void },
): Promise<Dearest> {
  const world = await createWorld(setupOf(room, SEED).boxes);
  try {
    const duel = createDuel({ room, seed: SEED, world });
    // The first run also pays for the compiling of the code.
    begin?.(duel.sim);
    const { happened, blows } = tell(duel, ticks);
    let hash = Infinity;
    const times = Array.from({ length: runs }, () => {
      duel.restart();
      begin?.(duel.sim);
      const run = Array.from({ length: ticks }, () => {
        const before = performance.now();
        duel.tick();
        return performance.now() - before;
      });
      const before = performance.now();
      hashSim(duel.sim);
      hash = Math.min(hash, performance.now() - before);
      return run;
    });
    const { tick, ms } = dearestOf(times);
    const on = happened[tick - 1];
    if (!on) throw new Error('No tick was timed');
    const checkpoint = duel.recording().checkpoints.some((check) => check.tick === tick);
    return { tick, ms, checkpoint, hash, blows, ...on };
  } finally {
    world.destroy();
  }
}
