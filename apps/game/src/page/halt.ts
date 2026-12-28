// The halt, which the player sees as "Paused": when it begins and when it ends. All else follows it:
// the loop, the keys, the sounds, the picture and the menu (halt-menu.ts). No DOM, so that tests run
// it in Node.
import type { Listening } from '../input/input';
import type { Options } from '../options';

/** `paused` and `bench` say whether the game runs: a shot is paused, unless it is being measured. */
export interface HaltOptions extends Pick<Options, 'paused' | 'bench' | 'dungeon'> {
  /** Whether the run has ended. */
  readonly ended: () => boolean;
  /** Told of each change. */
  readonly changed: (halted: boolean) => void;
}

export interface Halt {
  readonly halted: () => boolean;
  /** A press of one of its keys: it begins the halt, and ends it. */
  readonly press: () => void;
  /** The window lost the focus, the tab was hidden or full screen was left. */
  readonly leave: () => void;
  /** Goes on. Only the player asks for it. */
  readonly resume: () => void;
  /** Goes on and never halts again, for a game that has failed. */
  readonly drop: () => void;
}

export function createHalt({ paused, bench, dungeon, ended, changed }: HaltOptions): Halt {
  let runs = !paused && !bench;
  let halted = false;
  const set = (next: boolean): void => {
    if (next === halted) return;
    halted = next;
    changed(next);
  };
  return {
    halted: () => halted,
    // In a room too, or one who has halted by chance could not get out.
    press: () => {
      if (runs) set(!halted);
    },
    // By itself only where there is a run to lose.
    leave: () => {
      if (runs && dungeon !== null && !ended()) set(true);
    },
    resume: () => {
      set(false);
    },
    drop: () => {
      runs = false;
      set(false);
    },
  };
}

/** What of the document is listened to. */
export interface Page extends Listening {
  readonly hidden: boolean;
  readonly fullscreenElement: unknown;
}

/** Tells of each way to leave a run that needs no key of the game. */
export function listenForLeaving(window: Listening, page: Page, leave: () => void): void {
  window.addEventListener('blur', leave);
  page.addEventListener('visibilitychange', () => {
    if (page.hidden) leave();
  });
  // In full screen the browser takes Escape to leave it, and no key comes down.
  page.addEventListener('fullscreenchange', () => {
    if (page.fullscreenElement === null) leave();
  });
}
