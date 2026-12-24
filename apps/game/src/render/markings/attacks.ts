// The attack that each character is seen to make. No engine here, so that tests run it in Node.
import { type Attack, attackOf } from '@mastema/sim';

import type { Duel } from '../../duel';

/** What is kept of one character: room for `attackOf` to write into, and whether it attacks. */
interface Kept {
  attack: Attack | null;
  runs: boolean;
}

/**
 * Reads the attack of every character after each tick, and returns a function that gives it, or
 * `null` for one that does not attack. Of one that is not `live` it keeps what was read last, so
 * that a marking neither follows an unseen attacker nor fills on.
 */
export function createAttackReader(
  duel: Pick<Duel, 'sim' | 'listen'>,
  live: (id: number) => boolean,
): (id: number) => Attack | null {
  const all: Kept[] = duel.sim.characters.map(() => ({ attack: null, runs: false }));
  duel.listen({
    ticked: (sim) => {
      for (let id = 0; id < all.length; id++) {
        const kept = all[id];
        if (!kept || !live(id)) continue;
        const attack = attackOf(sim, id, kept.attack ?? undefined);
        kept.runs = attack !== null;
        kept.attack = attack ?? kept.attack;
      }
    },
    restarted: () => {
      for (const kept of all) kept.runs = false;
    },
  });
  return (id) => {
    const kept = all[id];
    return kept?.runs === true ? kept.attack : null;
  };
}
