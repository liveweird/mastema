// The halt's menu, the dialog of index.html, and what can call it up. When the halt begins and ends
// is halt.ts. The run is saved from here too (save.ts), for it is written at each halt.
import { listenForHalt } from '../input/input';
import { KEYS } from '../input/keys';
import type { Options } from '../options';
import type { TakenRun } from '../save/saved';
import type { PageSettings } from '../store/settings';
import type { Store } from '../store/store';
import { find } from './find';
import { attachFullScreen } from './full-screen';
import type { Game, Live } from './game';
import { createHalt, listenForLeaving } from './halt';
import { attachSaving } from './save';
import { attachSettings } from './settings';
import { titleAddress } from './start';

export interface HaltMenu {
  /** For the game to ask, from before it is built. */
  readonly halted: () => boolean;
  /** Hands it the game, once that is there. */
  readonly connect: (game: Game) => void;
  /** Closes it for good, for a game that has failed. */
  readonly drop: () => void;
  /** Call once the saved run has been run again: the game is halted, and the menu shows. */
  readonly takenUp: () => void;
}

/**
 * Listens for all that halts the run, and shows the menu while it is halted. Call it before the game
 * is built: a halt during the loading makes it begin halted, and the keys of the halt are then heard
 * before the game hears them. With `taken`, the game stands until that run has been run again.
 */
export function attachHaltMenu(
  dialog: HTMLDialogElement,
  options: Options,
  {
    panel,
    settings,
    store,
    taken,
  }: {
    readonly panel: HTMLDialogElement;
    readonly settings: PageSettings;
    readonly store: Store;
    /** The saved run that this page takes up. */
    readonly taken?: TakenRun | undefined;
  },
): HaltMenu {
  let game: Game | undefined;
  /** Writes the run at once, where it is one that is saved. */
  let save: () => void = () => undefined;
  /** What was changed in the settings: a game that was still loading has yet to take it. */
  let chosen: Live = {};
  const over = attachSettings(panel, settings, (changed) => {
    chosen = { ...chosen, ...changed };
    game?.apply(changed);
  });
  const button = (selector: string): HTMLButtonElement => find(dialog, selector, HTMLButtonElement);
  const halt = createHalt({
    paused: options.paused,
    bench: options.bench,
    dungeon: options.dungeon,
    takingUp: taken !== undefined,
    ended: () => (game?.duel.ending ?? null) !== null,
    changed: (halted) => {
      if (halted) {
        save();
        dialog.showModal();
      } else dialog.close();
      game?.followHalt();
    },
  });
  listenForHalt(window, KEYS, halt.press, over.shown);
  listenForLeaving(window, document, halt.leave);

  button('[data-resume]').addEventListener('click', halt.resume);
  const chooses = button('[data-settings]');
  chooses.addEventListener('click', () => {
    over.open(chooses);
  });
  attachFullScreen(button('[data-full-screen]'), document);
  const again = button('[data-again]');
  if (options.dungeon !== null) again.textContent = 'This dungeon again';
  again.addEventListener('click', () => {
    // A game that is still loading is at its start as it is.
    game?.again();
    halt.resume();
  });
  button('[data-title]').addEventListener('click', () => {
    save();
    location.assign(titleAddress(location));
  });
  // Where the browser closes it by itself. The word comes late: it may be open again by then.
  dialog.addEventListener('close', () => {
    if (!dialog.open) halt.resume();
  });

  return {
    halted: halt.halted,
    connect: (made) => {
      game = made;
      const notSaved = find(dialog, '[data-not-saved]', HTMLElement);
      const address = {
        href: () => location.href,
        replace: (href: string) => {
          history.replaceState(history.state, '', href);
        },
        reload: () => {
          location.reload();
        },
      };
      const saving = { store, notSaved, window, document, address, taken };
      save = attachSaving(game.duel, options, saving);
      game.apply(chosen);
      if (halt.halted()) game.followHalt();
    },
    drop: () => {
      over.close();
      halt.drop();
    },
    takenUp: halt.takenUp,
  };
}
