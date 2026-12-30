// The halt's menu, the dialog of index.html, and what can call it up. When the halt begins and ends
// is halt.ts. The run is saved from here too (save.ts), for it is written at each halt.
import { listenForHalt } from '../input/input';
import type { Options } from '../options';
import { readSavedRun } from '../save/stored';
import type { TakenRun } from '../save/saved';
import type { PageSettings } from '../store/settings';
import type { Store } from '../store/store';
import { attachBare } from './bare';
import { attachCameraMode } from './camera-mode';
import type { CrashedGame } from './crash';
import { fetchedOnce } from './fetched';
import { find } from './find';
import { attachFullScreen } from './full-screen';
import type { Game, Live } from './game';
import { createHalt, listenForLeaving } from './halt';
import type { HowToPanel } from './how-to-panel';
import { attachSaving, type SavingRun } from './save';
import { attachSettings } from './settings';
import { titleAddress } from './start';

/** `stop` closes the menu for good, for a page that has failed, before or after `connect`. */
export interface HaltMenu extends CrashedGame {
  /** For the game to ask, from before it is built. */
  readonly halted: () => boolean;
  /** Hands it the game, once that is there. */
  readonly connect: (game: Game) => void;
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
    howTo,
    camera,
    hint,
    settings,
    store,
    taken,
  }: {
    readonly panel: HTMLDialogElement;
    /** The dialog of "How to play". */
    readonly howTo: HTMLDialogElement;
    /** The dialog of the camera mode. */
    readonly camera: HTMLDialogElement;
    /** Says how the interface comes back. */
    readonly hint: HTMLElement;
    readonly settings: PageSettings;
    readonly store: Store;
    /** The saved run that this page takes up. */
    readonly taken?: TakenRun | undefined;
  },
): HaltMenu {
  let game: Game | undefined;
  let saving: SavingRun | undefined;
  /** Writes the run at once, where it is one that is saved. */
  const save = (): void => {
    saving?.write();
  };
  /** The saved run while it has yet to be run again: until then it says more than the game does. */
  let pending = taken?.file;
  let teaching: HowToPanel | undefined;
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
        bare.halted();
      } else dialog.close();
      game?.followHalt();
    },
  });
  const covered = (): boolean => over.shown() || (teaching?.shown() ?? false);
  const resume = button('[data-resume]');
  const bare = attachBare(window, options.bindings, {
    body: document.body,
    hint,
    elsewhere: covered,
    // What is hidden loses the focus.
    back: () => {
      if (dialog.open && !free.shown()) resume.focus();
    },
  });
  const free = attachCameraMode(camera, button('[data-camera]'), options.bindings, bare.camera);
  listenForHalt(window, options.bindings, halt.press, () => covered() || free.shown());
  listenForLeaving(window, document, halt.leave);

  resume.addEventListener('click', halt.resume);
  const teaches = button('[data-how]');
  const fetched = fetchedOnce(async () => {
    const { attachHowTo } = await import('./how-to-panel');
    return attachHowTo(howTo, () => options.bindings);
  });
  teaches.addEventListener('click', () => {
    void fetched().then((made) => {
      teaching = made;
      // The halt may have ended while it was fetched.
      if (dialog.open) made.open(teaches, options.playerClass);
    });
  });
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
      const needs = { store, notSaved, window, document, address, taken };
      saving = attachSaving(game.duel, options, needs);
      game.apply(chosen);
      if (halt.halted()) game.followHalt();
      // What draws anew has to wait until all is built.
      void made.begun.then(() => {
        bare.connect(made);
        free.connect(made.camera);
      });
    },
    takenUp: () => {
      pending = undefined;
      halt.takenUp();
    },
    stop: () => {
      // First, or closing the menu would end the halt.
      halt.fail();
      saving?.stop();
      over.close();
      teaching?.close();
      free.close();
      dialog.close();
      game?.followHalt();
    },
    tick: () => game?.duel.sim.tick ?? 0,
    run: () => {
      if (pending) return pending;
      try {
        return saving?.file() ?? null;
      } catch {
        // A game that is broken may not give its run up: the store still has it.
        return readSavedRun(store);
      }
    },
  };
}
