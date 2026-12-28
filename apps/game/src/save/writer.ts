// Writes the run in progress down as it goes (stored.ts), so that it can be taken up again, and ends
// it: its save is removed and it goes into the record. No engine and no DOM, so that tests run it in
// Node. What of the page has it write at once is in page/save.ts.
import type { RecordedRun } from '@mastema/contracts';
import { type Checkpoint, type Sim, TICKS_PER_SECOND } from '@mastema/sim';

import type { Duel } from '../duel';
import { countTreasure } from '../hud/treasure';
import type { Store } from '../store/store';
import { type ChunkWriter, createChunkWriter } from './codec';
import { hasEnded } from './record';
import { CHECK_EVERY, headOf, MOST_TICKS, type RunHead } from './run-file';
import {
  endRun,
  giveUpSavedRun,
  headText,
  removeSavedRun,
  savedId,
  writeChunk,
  writeHead,
} from './stored';

/**
 * Ticks between two writes while the run goes: 2 s. They fall on full seconds, whose hash the
 * recording has, so that no write of these works out its own.
 */
const WRITE_EVERY = 2 * TICKS_PER_SECOND;

export interface WriterOptions {
  readonly duel: Pick<Duel, 'sim' | 'ending' | 'recording' | 'lastCheckpoint' | 'listen'>;
  readonly store: Store;
  readonly dungeon: number;
  readonly playerClass: string;
  /** The version of the game. */
  readonly build: string;
  /** An id that no other run has. */
  readonly newId: () => string;
  readonly now: () => Date;
  /** Told as the run that goes on is no longer saved, and as one begins that is. */
  readonly told: (saved: boolean) => void;
}

export interface Writer {
  /** Writes what is new of the run at once. */
  readonly write: () => void;
}

/** What the writer holds of the run that goes on. */
interface Run {
  readonly sim: Sim;
  readonly head: RunHead;
  /** The commands since the last write. */
  readonly chunk: ChunkWriter;
  readonly checkpoints: Checkpoint[];
  chunks: number;
  /** The tick of the last write. */
  written: number;
  /** The head as the last write left it, or `null` before the first. */
  held: string | null;
  saved: boolean;
  ended: boolean;
}

/** Listens to the run. Call it before its first tick. */
export function createWriter(options: WriterOptions): Writer {
  const { duel, store, dungeon, playerClass, build, newId, now, told } = options;

  const begin = (): Run => ({
    sim: duel.sim,
    // Once for each run, of the setup that the duel holds for it, whatever content says by now.
    head: headOf(duel.recording(), {
      build,
      dungeon,
      playerClass,
      id: newId(),
      began: now().toISOString(),
    }),
    chunk: createChunkWriter(),
    checkpoints: [],
    chunks: 0,
    written: 0,
    held: null,
    saved: true,
    ended: false,
  });
  let run = begin();

  const stop = (): void => {
    if (!run.saved) return;
    run.saved = false;
    told(false);
  };

  /** Whether another page stands in the way of this write. */
  const overtaken = (): boolean => {
    const { id } = run.head;
    // Asked at each write: a run that any page has ended is never written again.
    if (hasEnded(store, id)) {
      if (savedId(store) === id) removeSavedRun(store);
      return true;
    }
    // The run that is begun later takes the save, and whoever finds it taken writes no more.
    if (run.held !== null) return headText(store) !== run.held;
    giveUpSavedRun(store);
    return false;
  };

  /** Writes all that is new, and returns whether the store took it. */
  const keep = (): boolean => {
    const { sim, chunk, checkpoints } = run;
    const { tick } = sim;
    if (chunk.ticks > 0 && !writeChunk(store, run.chunks++, chunk.take())) return false;
    run.held = writeHead(store, {
      ...run.head,
      ticks: tick,
      // And one on the last tick, as a file has it.
      checkpoints: tick % CHECK_EVERY === 0 ? checkpoints : [...checkpoints, duel.lastCheckpoint()],
      chunks: run.chunks,
      ...countTreasure(sim),
    });
    run.written = tick;
    return run.held !== null;
  };

  const write = (): void => {
    const { tick } = run.sim;
    if (!run.saved || run.ended || tick === run.written) return;
    // A longer run is not replayed, so what is saved stays as it was.
    if (tick > MOST_TICKS || overtaken() || !keep()) stop();
  };

  const end = (outcome: RecordedRun['outcome']): void => {
    if (run.ended) return;
    run.ended = true;
    const { sim, head } = run;
    // A run of which not one tick was played counts for nothing.
    if (sim.tick === 0) return;
    const { id, began } = head;
    endRun(store, {
      id,
      playerClass,
      dungeon,
      outcome,
      ...countTreasure(sim),
      ticks: sim.tick,
      began,
    });
  };

  // A run whose first ticks were not heard would be saved without their commands.
  if (run.sim.tick > 0) stop();

  duel.listen({
    ticked: (sim, commands) => {
      if (run.ended) return;
      // Here and now: a page that is closed on the next tick must not find the run alive.
      if (duel.ending) {
        end(duel.ending.escaped ? 'escaped' : 'died');
        return;
      }
      if (!run.saved) return;
      if (commands.length > 0) run.chunk.add(sim.tick, commands);
      if (sim.tick % CHECK_EVERY === 0) run.checkpoints.push(duel.lastCheckpoint());
      if (sim.tick % WRITE_EVERY === 0) write();
    },
    restarted: () => {
      end('givenUp');
      const unsaved = !run.saved;
      run = begin();
      if (unsaved) told(true);
    },
    abandoned: () => {
      end('givenUp');
    },
  });

  return { write };
}
