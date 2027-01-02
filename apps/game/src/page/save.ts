// Which games are saved, what of the page has the run written at once, and how the page's own address
// follows its save. When else it is written, and what ends it, is save/writer.ts.
import type { RunFile } from '@mastema/contracts';

import type { Duel } from '../duel';
import type { Listening } from '../input/held';
import type { Options } from '../options';
import { withResume } from '../restart';
import { createWriter, type WriterOptions } from '../save/writer';
import type { Store } from '../store/store';
import type { Page } from './halt';
import { version } from './version';

/**
 * The number of the dungeon whose run is saved, or `null` for a game that is not: only a dungeon that
 * is played is a run to keep, not a picture or a measurement, and no room or fight. Nor one with spare
 * fires, whose lighting no save could run again (`debug/trial-fires.ts`), nor with the trial spider,
 * which moves two of the room aside (`debug/trial-spider.ts`).
 */
export function savedDungeon({
  dungeon,
  paused,
  shot,
  bench,
  fires,
  spider,
}: Options): number | null {
  return paused || shot || bench || fires > 0 || spider !== null ? null : dungeon;
}

/** The page's own address, as the browser keeps it. */
export interface AddressBar {
  readonly href: () => string;
  /** Changes it where it is, with no new page and no new entry to go back to. */
  readonly replace: (href: string) => void;
  readonly reload: () => void;
}

export interface Saving extends Partial<Pick<WriterOptions, 'newId' | 'now' | 'taken'>> {
  readonly store: Store;
  /** What says that the run is not saved, hidden while it is. */
  readonly notSaved: { hidden: boolean | string };
  readonly window: Listening;
  readonly document: Listening & Pick<Page, 'hidden'>;
  readonly address: AddressBar;
}

/** What the page asks of the saving of its game. */
export interface SavingRun {
  /**
   * Writes the run at once, which does nothing for a game that is not saved and never throws: the
   * halt's menu opens whatever has become of the game.
   */
  readonly write: () => void;
  /** The run as a file, or `null` for a game that is not saved. */
  readonly file: () => RunFile | null;
  /**
   * Has this page write no more, for one that has failed: of a run that is broken a write cannot
   * even be worked out.
   */
  readonly stop: () => void;
}

/** Saves the run of this game, if it is one, from its first tick: call it before that. */
export function attachSaving(
  duel: Duel,
  options: Options,
  { store, notSaved, window, document, address, newId, now, taken }: Saving,
): SavingRun {
  const dungeon = savedDungeon(options);
  if (dungeon === null) {
    return { write: () => undefined, file: () => null, stop: () => undefined };
  }
  const { write, stale, file } = createWriter({
    duel,
    store,
    dungeon,
    playerClass: options.playerClass,
    level: options.level,
    build: version(),
    newId: newId ?? (() => crypto.randomUUID()),
    now: now ?? (() => new Date()),
    told: (saved) => {
      notSaved.hidden = saved;
    },
    stored: (held) => {
      address.replace(withResume(address.href(), held));
    },
    taken,
  });
  let stopped = false;
  const writeNow = (): void => {
    if (stopped) return;
    try {
      write();
    } catch (error) {
      console.error(error);
    }
  };
  // A page that the browser has kept, and shows again on Back or Forward, may lie behind the save.
  window.addEventListener('pageshow', (event) => {
    // As a `PageTransitionEvent` says it, which only a browser has.
    if ((event as Event & { readonly persisted?: boolean }).persisted && stale()) address.reload();
  });
  // Not `beforeunload`, which a browser need not send and which keeps a page from being kept.
  window.addEventListener('pagehide', writeNow);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) writeNow();
  });
  const stop = (): void => {
    stopped = true;
  };
  return { write: writeNow, file, stop };
}
