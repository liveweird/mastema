// The first error that a page cannot go on from. It seals the store, so that nothing more is written,
// has the game stand for good and shows the screen (crash-screen.ts). No DOM, so that tests run it in
// Node.
import type { Listening } from '../input/input';
import { type LevelName, titled } from '../level';
import { type Facts, messageOf, type Report, reportOf } from './report';

/** The script is one of the page's own. A trap in its WebAssembly is named by no origin. */
const ours = (script: string, origin: string): boolean =>
  script.includes(`${origin}/`) || script.includes('wasm://');

/**
 * Whether an `error` event of the window stops the game: one of another origin, as of a browser's
 * extension, does not, nor does a notice of the browser's, which throws nothing.
 */
export function errorStops(
  { error, filename }: { readonly error?: unknown; readonly filename?: string },
  origin: string,
): boolean {
  if (error === null || error === undefined || filename === undefined) return false;
  return filename.startsWith(`${origin}/`) || filename.startsWith('wasm://');
}

/**
 * Whether a dropped promise stops the game. What the browser refuses by itself, such as a full screen
 * or work on a lost graphics device, is a `DOMException` or has no script in its stack.
 */
export function rejectionStops(reason: unknown, origin: string): boolean {
  if (!(reason instanceof Error) || reason instanceof DOMException) return false;
  return (reason.stack ?? '')
    .split('\n')
    .some((line) => /^\s+at /.test(line) && ours(line, origin));
}

/** The run that a page plays. */
export interface Playing {
  readonly playerClass: string;
  /** `null` for a room. */
  readonly dungeon: number | null;
  readonly level: LevelName;
}

/** What a crash asks of the game on the page. */
export interface CrashedGame {
  /** Halts it for good, and closes what lies over the picture. */
  readonly stop: () => void;
  readonly tick: () => number;
  /** The run as a file, or `null` where there is none. */
  readonly run: () => unknown;
}

/** What the screen shows and saves. */
export interface Fallen {
  readonly message: string;
  /** The version, and as much of the game as is known. */
  readonly where: string;
  /** Made when it is asked for. */
  readonly report: () => Report;
}

export interface CrashOptions {
  readonly seal: () => void;
  readonly show: (fallen: Fallen) => void;
  readonly version: string;
  readonly href: () => string;
  readonly userAgent: string;
}

export interface Crash {
  /** The page has failed. The first call counts. */
  readonly failed: (error: unknown) => void;
  readonly hasFailed: () => boolean;
  /** Names the run that the page is to play, before the game is there. */
  readonly playing: (run: Playing) => void;
  /** Hands it the game, which is stopped at once where the page has failed already. */
  readonly follow: (game: CrashedGame) => void;
  /** Hears the window's errors and dropped promises. */
  readonly listen: (window: Listening, origin: string) => void;
}

/** What of a game that may be broken cannot be had is left out. */
function tried<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

function factsOf(playing: Playing | undefined, game: CrashedGame | undefined): Facts {
  if (!playing) return {};
  const { playerClass, dungeon, level } = playing;
  const tick = (game && tried(game.tick)) ?? 0;
  return { class: playerClass, ...(dungeon !== null && { dungeon, level }), tick };
}

function whereOf(version: string, { class: played, dungeon, level, tick }: Facts): string {
  return [
    `Version ${version}`,
    played === undefined ? null : titled(played),
    dungeon === undefined ? null : `Dungeon ${String(dungeon)}`,
    level === undefined ? null : titled(level),
    tick === undefined ? null : `tick ${String(tick)}`,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

export function createCrash({ seal, show, version, href, userAgent }: CrashOptions): Crash {
  let failed = false;
  let playing: Playing | undefined;
  let game: CrashedGame | undefined;
  const stop = (): void => {
    tried(() => game?.stop());
  };
  const fail = (error: unknown): void => {
    if (failed) return;
    failed = true;
    // First: whatever stops the game would else save its run.
    seal();
    stop();
    const facts = factsOf(playing, game);
    show({
      message: messageOf(error),
      where: whereOf(version, facts),
      report: () => {
        const run = game ? tried(game.run) : null;
        return reportOf({ error, version, href: href(), userAgent, facts, run });
      },
    });
  };
  return {
    failed: fail,
    hasFailed: () => failed,
    playing: (run) => {
      playing = run;
    },
    follow: (made) => {
      game = made;
      if (failed) stop();
    },
    listen: (window, origin) => {
      window.addEventListener('error', (event) => {
        // As an `ErrorEvent` and a `PromiseRejectionEvent` say it, which only a browser has.
        const thrown = event as Event & { readonly error?: unknown; readonly filename?: string };
        if (errorStops(thrown, origin)) fail(thrown.error);
      });
      window.addEventListener('unhandledrejection', (event) => {
        const { reason } = event as Event & { readonly reason?: unknown };
        if (rejectionStops(reason, origin)) fail(reason);
      });
    },
  };
}
