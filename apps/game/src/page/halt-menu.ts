// The halt's menu, the dialog of index.html, and what can call it up. When the halt begins and ends
// is halt.ts.
import { listenForHalt } from '../input/input';
import { KEYS } from '../input/keys';
import type { Options } from '../options';
import type { Game } from './game';
import { createHalt, listenForLeaving } from './halt';
import { titleAddress } from './start';

export interface HaltMenu {
  /** For the game to ask, from before it is built. */
  readonly halted: () => boolean;
  /** Hands it the game, once that is there. */
  readonly connect: (game: Game) => void;
  /** Closes it for good, for a game that has failed. */
  readonly drop: () => void;
}

function button(dialog: HTMLElement, selector: string): HTMLButtonElement {
  const found = dialog.querySelector(selector);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`The menu is missing ${selector}`);
  return found;
}

/**
 * Listens for all that halts the run, and shows the menu while it is halted. Call it before the game
 * is built: a halt during the loading makes it begin halted, and the keys of the halt are then heard
 * before the game hears them.
 */
export function attachHaltMenu(dialog: HTMLDialogElement, options: Options): HaltMenu {
  let game: Game | undefined;
  const halt = createHalt({
    paused: options.paused,
    bench: options.bench,
    dungeon: options.dungeon,
    ended: () => (game?.duel.ending ?? null) !== null,
    changed: (halted) => {
      if (halted) dialog.showModal();
      else dialog.close();
      game?.followHalt();
    },
  });
  listenForHalt(window, KEYS, halt.press);
  listenForLeaving(window, document, halt.leave);

  button(dialog, '[data-resume]').addEventListener('click', halt.resume);
  const again = button(dialog, '[data-again]');
  if (options.dungeon !== null) again.textContent = 'This dungeon again';
  again.addEventListener('click', () => {
    // A game that is still loading is at its start as it is.
    game?.again();
    halt.resume();
  });
  button(dialog, '[data-title]').addEventListener('click', () => {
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
      if (halt.halted()) game.followHalt();
    },
    drop: halt.drop,
  };
}
