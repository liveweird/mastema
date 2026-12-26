// The two ways to fight again: the same seed, or a new one. The player has them once a fight has
// ended, the debug panel at any time. No engine and no DOM here, so that tests run it in Node.
import type { Duel } from './duel';

export type Restart = 'same' | 'new';

/** How long after the end the end screen waits, in ticks, so that the fall is seen. */
export const END_DELAY = 45;

/**
 * Whether nobody stands against anybody, as in a dungeon with no enemies yet. Such a fight can never
 * end, so there is no end screen to wait for.
 */
function uncontested({ sim }: Duel): boolean {
  return sim.characters.every(({ stats }) => stats.side === sim.characters[0]?.stats.side);
}

/** For how many ticks the fight has been over; -1 while it goes on. */
export function overFor({ ending, sim }: Duel): number {
  return ending ? sim.tick - ending.at : -1;
}

export interface RestartOptions {
  readonly duel: Duel;
  /** A seed other than the one given. */
  readonly newSeed: (current: number) => number;
  /** Tells the player, in the URL, which seed now runs. */
  readonly showSeed: (seed: number) => void;
  /** Told after each try: why no fight could be built, or `null` once one has been. */
  readonly refused: (reason: string | null) => void;
}

/**
 * Does nothing until the end screen shows, unless it is told that any time will do, as the debug
 * panel tells it, or the fight is one that cannot end. It returns whether it restarted: content
 * that the panel has changed may make no fight.
 */
export function createRestart({
  duel,
  newSeed,
  showSeed,
  refused,
}: RestartOptions): (kind: Restart, anyTime?: boolean) => boolean {
  return (kind, anyTime = false) => {
    if (!anyTime && !uncontested(duel) && overFor(duel) < END_DELAY) return false;
    const seed = kind === 'same' ? duel.seed : newSeed(duel.seed);
    const reason = duel.restart(seed);
    refused(reason);
    if (reason !== null) return false;
    if (kind === 'new') showSeed(seed);
    return true;
  };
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
