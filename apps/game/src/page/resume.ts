// What the page of a game that is saved does with a saved run, before the game is built: it takes up
// that of its dungeon, class and level, begins anew where nothing is saved, and else asks before it gives
// the run up. An address with `resume=1` asks nothing and leaves for the title, which says what is in
// the way. The run is run again by save/catch-up.ts. No DOM, so that tests run it in Node.
import type { Duel } from '../duel';
import { DEFAULT_LEVEL } from '../level';
import type { Options } from '../options';
import { catchUp } from '../save/catch-up';
import { findSavedRun, type TakenRun } from '../save/saved';
import { giveUpSavedRun, markDiffers } from '../save/stored';
import type { Store } from '../store/store';
import { offerOf } from './offer';
import { savedDungeon } from './save';

/**
 * The run that the page takes up, `null` where it begins anew, or `'title'`. `ask` is given the line
 * of a run that a new one here would give up, and resolves to whether it is to be given up.
 */
export async function openingOf(
  options: Options,
  store: Store,
  ask: (line: string) => Promise<boolean>,
): Promise<TakenRun | 'title' | null> {
  if (savedDungeon(options) === null) return null;
  const saved = findSavedRun(store);
  if (saved === null) return null;
  const { dungeon, playerClass, level, resume } = options;
  if (saved.kind === 'run') {
    const { file } = saved;
    const same = file.dungeon === dungeon && file.playerClass === playerClass;
    if (same && (file.level ?? DEFAULT_LEVEL) === level) return saved;
  }
  if (resume || !(await ask(offerOf(saved)?.line ?? ''))) return 'title';
  giveUpSavedRun(store);
  return null;
}

/**
 * A task of its own lets the page draw and answer. Not a timer, which a hidden tab holds back to one
 * a second.
 */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

export interface TakingUp {
  readonly store: Store;
  /** Told what to show, and what share of the run has been run again. */
  readonly progress: (text: string, share: number) => void;
  readonly now?: () => number;
  readonly breathe?: () => Promise<void>;
  /** Whether the page has failed, which ends it. */
  readonly stopped?: () => boolean;
}

/**
 * Runs the saved run again on the duel of the page. Resolves to whether it came out as it was saved:
 * where it did not, the save is marked so, and the run is not to be played. It rejects where the game
 * fails on the way, which says nothing of the save.
 */
export async function takeUp(
  duel: Duel,
  { recording, held }: Pick<TakenRun, 'recording' | 'held'>,
  {
    store,
    progress,
    now = () => performance.now(),
    breathe = nextTask,
    stopped = () => false,
  }: TakingUp,
): Promise<boolean> {
  const differsAt = await catchUp({
    duel,
    recording,
    now,
    breathe,
    stopped,
    progress: (share) => {
      progress(`Taking up your run, ${String(Math.floor(share * 100))} %`, share);
    },
  });
  if (differsAt !== null) {
    markDiffers(store, held, differsAt);
    return false;
  }
  if (stopped()) return false;
  duel.takenUp();
  return true;
}
