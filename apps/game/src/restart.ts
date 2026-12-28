// The two ways to fight again: the same seed, or a new one. The player has them once a fight has
// ended, and in a dungeon at any time, as the debug panel does everywhere. In a dungeon a new one is
// another dungeon, which takes a new page. No engine and no DOM here, so that tests run it in Node.
import type { Duel } from './duel';

export type Restart = 'same' | 'new';

/** How long after a death the end screen waits, in ticks, so that the fall is seen. */
export const END_DELAY = 45;

/**
 * Whether nobody stands against anybody, as in the room of the torch. Such a fight can never end, so
 * there is no end screen to wait for.
 */
function uncontested({ sim }: Duel): boolean {
  return sim.characters.every(({ stats }) => stats.side === sim.characters[0]?.stats.side);
}

/** For how many ticks the fight has been over; -1 while it goes on. */
export function overFor({ ending, sim }: Duel): number {
  return ending ? sim.tick - ending.at : -1;
}

/** Whether the end screen shows. It does not wait for one who has left: nobody falls there. */
export function endShows(duel: Duel): boolean {
  return duel.ending !== null && overFor(duel) >= (duel.ending.escaped ? 0 : END_DELAY);
}

export interface RestartOptions {
  readonly duel: Duel;
  /** A seed other than the one given. */
  readonly newSeed: (current: number) => number;
  /** Tells the player, in the URL, which seed now runs. */
  readonly showSeed: (seed: number) => void;
  /** Told after each try: why no fight could be built, or `null` once one has been. */
  readonly refused: (reason: string | null) => void;
  /** Whether the player need not wait for an end, as in a dungeon: a run is given up where it is. */
  readonly anyTime: boolean;
  /**
   * What `N` does where a new fight is another place, as in a dungeon: it asks for a new page.
   * Left out, `N` is the same place with a new seed.
   */
  readonly elsewhere?: (() => void) | undefined;
}

/**
 * Does nothing until the end screen shows, unless any time will do: in a dungeon, or where the debug
 * panel asks, or where the fight is one that cannot end. The panel starts the fight that is here
 * again, for a new page would lose what it has changed. It returns whether it did anything: content
 * that the panel has changed may make no fight.
 */
export function createRestart({
  duel,
  newSeed,
  showSeed,
  refused,
  anyTime,
  elsewhere,
}: RestartOptions): (kind: Restart, byPanel?: boolean) => boolean {
  return (kind, byPanel = false) => {
    if (!byPanel && !anyTime && !uncontested(duel) && !endShows(duel)) return false;
    if (!byPanel && kind === 'new' && elsewhere) {
      duel.abandon();
      elsewhere();
      return true;
    }
    const seed = kind === 'same' ? duel.seed : newSeed(duel.seed);
    const reason = duel.restart(seed);
    refused(reason);
    if (reason !== null) return false;
    if (kind === 'new') showSeed(seed);
    return true;
  };
}

/** A number by chance, for a new seed or a new dungeon. */
export function drawSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}

/** What `draw` gives, drawn again until it is not `current`. */
export function otherSeed(current: number, draw: () => number): number {
  let seed = draw();
  while (seed === current) seed = draw();
  return seed;
}

/** The URL with this seed in it, so that a reload gives the fight that is on screen. */
export function withSeed(href: string, seed: number): string {
  const url = new URL(href);
  url.searchParams.set('seed', String(seed));
  return url.href;
}

/**
 * The URL of this other dungeon. Its run takes its own seed, which the URL then need not say, and a
 * shot is of one dungeon alone. All else that it says stays, the player's class among it.
 */
export function withDungeon(href: string, dungeon: number): string {
  const url = new URL(href);
  url.searchParams.set('dungeon', String(dungeon));
  url.searchParams.delete('seed');
  url.searchParams.delete('shot');
  return withResume(url.href, false);
}

/**
 * The URL that takes its run up where it was left (`resume=1`), so that a reload lands there, or the
 * one that begins it.
 */
export function withResume(href: string, resume: boolean): string {
  const url = new URL(href);
  if (resume) url.searchParams.set('resume', '1');
  else url.searchParams.delete('resume');
  return url.href;
}
