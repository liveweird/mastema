// The two ways to fight again once a fight has ended: the same seed, or a new one. No engine and no
// DOM here, so that tests run it in Node.
import type { Duel } from './duel';

export type Restart = 'same' | 'new';

/** How long after the end the end screen waits, in ticks, so that the fall is seen. */
export const END_DELAY = 45;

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
}

/** Does nothing until the end screen shows. It returns whether it restarted. */
export function createRestart({
  duel,
  newSeed,
  showSeed,
}: RestartOptions): (kind: Restart) => boolean {
  return (kind) => {
    if (overFor(duel) < END_DELAY) return false;
    if (kind === 'same') {
      duel.restart();
      return true;
    }
    const seed = newSeed(duel.seed);
    showSeed(seed);
    duel.restart(seed);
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
