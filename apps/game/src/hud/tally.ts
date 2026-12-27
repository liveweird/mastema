// How often the player has won and died since the page opened. No DOM, so that tests run it in Node.
import type { Duel } from '../duel';

export interface Tally {
  readonly wins: number;
  readonly deaths: number;
}

/**
 * Counts each fight as it ends, over every restart. It gives the same object, kept up to date. A
 * fight that leaves the player's side is a win, and so is a run that he leaves by its exit; any
 * other, also one in which both fell, is a death. Another dungeon is a new page, which starts at 0.
 */
export function createTally(duel: Pick<Duel, 'sim' | 'listen'>, player: number): Tally {
  const tally = { wins: 0, deaths: 0 };
  duel.listen({
    ticked: (sim) => {
      for (let i = 0; i < sim.events.length; i++) {
        const event = sim.events[i];
        if (event?.kind !== 'ended') continue;
        if (event.winner === sim.characters[player]?.stats.side) tally.wins += 1;
        else tally.deaths += 1;
      }
    },
  });
  return tally;
}

/** The line of the end screen. `write` gets it only when a count has changed, for it is asked often. */
export function createTallyLine(write: (line: string) => void): (tally: Tally) => void {
  let wins = -1;
  let deaths = -1;
  return (tally) => {
    if (tally.wins === wins && tally.deaths === deaths) return;
    ({ wins, deaths } = tally);
    write(`Wins ${String(wins)} · Deaths ${String(deaths)}`);
  };
}
