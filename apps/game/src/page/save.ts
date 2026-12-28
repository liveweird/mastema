// Which games are saved, and what of the page has the run written at once. When else it is written,
// and what ends it, is save/writer.ts.
import type { Duel } from '../duel';
import type { Listening } from '../input/input';
import type { Options } from '../options';
import { createWriter, type WriterOptions } from '../save/writer';
import type { Store } from '../store/store';
import type { Page } from './halt';
import { version } from './version';

/**
 * The number of the dungeon whose run is saved, or `null` for a game that is not: only a dungeon that
 * is played is a run to keep, not a picture or a measurement, and no room or fight.
 */
export function savedDungeon({ dungeon, paused, shot, bench }: Options): number | null {
  return paused || shot || bench ? null : dungeon;
}

export interface Saving extends Partial<Pick<WriterOptions, 'newId' | 'now'>> {
  readonly store: Store;
  /** What says that the run is not saved, hidden while it is. */
  readonly notSaved: { hidden: boolean | string };
  readonly window: Listening;
  readonly document: Listening & Pick<Page, 'hidden'>;
}

/**
 * Saves the run of this game, if it is one, from its first tick: call it before that. Returns what
 * writes it at once, which does nothing for a game that is not saved.
 */
export function attachSaving(
  duel: Duel,
  options: Options,
  { store, notSaved, window, document, newId, now }: Saving,
): () => void {
  const dungeon = savedDungeon(options);
  if (dungeon === null) return () => undefined;
  const { write } = createWriter({
    duel,
    store,
    dungeon,
    playerClass: options.playerClass,
    build: version(),
    newId: newId ?? (() => crypto.randomUUID()),
    now: now ?? (() => new Date()),
    told: (saved) => {
      notSaved.hidden = saved;
    },
  });
  // Not `beforeunload`, which a browser need not send and which keeps a page from being kept.
  window.addEventListener('pagehide', write);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) write();
  });
  return write;
}
