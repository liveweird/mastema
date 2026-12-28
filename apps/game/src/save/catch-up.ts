// A saved run run again from its commands, unseen: on the duel of the page, with all that listens to
// it attached, so that the picture and the rest come to be what they were. It goes in parts, so that
// the page stays alive. No DOM and no engine, so that tests run it in Node.
import type { Command, Recording } from '@mastema/sim';

import type { Duel } from '../duel';

/** How long a part runs before the page has its turn, in milliseconds. */
const PART = 50;

export interface CatchUp {
  /** At tick 0. */
  readonly duel: Pick<Duel, 'sim' | 'tick' | 'lastCheckpoint'>;
  readonly recording: Pick<Recording, 'ticks' | 'commands' | 'checkpoints'>;
  /** A clock, in milliseconds. */
  readonly now: () => number;
  /** Resolves once the page has had its turn. */
  readonly breathe: () => Promise<void>;
  /** Told before the first part and after each, with how much of the run is done, from 0 to 1. */
  readonly progress: (share: number) => void;
  /** Asked after each part: the page has failed, and the rest is not to be run. */
  readonly stopped?: () => boolean;
}

const NONE: readonly Command[] = [];

/**
 * Resolves to `null` once the run is where it was saved, or to the tick on which it came out
 * otherwise than it was saved, where it stops. A run that is begun anew on the way is left alone, as
 * is one that is `stopped`.
 */
export async function catchUp({
  duel,
  recording: { ticks, commands, checkpoints },
  now,
  breathe,
  progress,
  stopped = () => false,
}: CatchUp): Promise<number | null> {
  const { sim } = duel;
  let given = 0;
  let checked = 0;
  progress(0);
  let until = now() + PART;
  while (duel.sim === sim && sim.tick < ticks) {
    const next = sim.tick + 1;
    const due = commands[given];
    const isDue = due?.tick === next;
    if (isDue) given += 1;
    const check = checkpoints[checked];
    const isChecked = check?.tick === next;
    // A hash costs as much as many ticks, so only those are taken that the save has too.
    duel.tick(isDue ? due.given : NONE, isChecked);
    if (isChecked) {
      checked += 1;
      if (duel.lastCheckpoint().hash !== check.hash) return next;
    }
    if (sim.tick < ticks && now() >= until) {
      progress(sim.tick / ticks);
      await breathe();
      if (stopped()) return null;
      until = now() + PART;
    }
  }
  return null;
}
