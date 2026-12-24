// The rules of combat over random fights. judge.ts judges each tick by those rules written a second
// time.
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';

import { type Command, hashSim, type Sim, step } from '../../src';
import { commander, type Fight, FIGHT_RUNS, fights, start } from './fights';
import { ofKind } from './fixtures';
import { createJudge, judgeTick, met, snapshot } from './judge';

/** Runs a fight, and lets `after` see each tick. */
function play(given: Fight, after: (sim: Sim, commands: readonly Command[]) => void): Sim {
  const sim = start(given);
  const next = commander(sim, given);
  for (let commands = next(); commands; commands = next()) {
    step(sim, commands);
    after(sim, commands);
  }
  return sim;
}

// Hundreds of fights of many ticks each.
describe('over random fights', { timeout: 120_000 }, () => {
  afterAll(() => {
    console.log(`random fights, how often each case came up: ${JSON.stringify(met)}`);
  });

  it('every tick keeps to the rules', async () => {
    await fc.assert(
      fc.property(fights, (given) => {
        let ended = 0;
        const sim = start(given);
        const judge = createJudge(sim);
        const next = commander(sim, given);
        for (let commands = next(); commands; commands = next()) {
          const before = snapshot(sim);
          step(sim, commands);
          judgeTick(judge, sim, before, commands);
          ended += ofKind(sim.events, 'ended').length;
        }
        const sides = new Set(sim.characters.filter(({ dead }) => !dead).map((c) => c.stats.side));
        expect(ended).toBe(sides.size > 1 ? 0 : 1);
      }),
      FIGHT_RUNS,
    );

    // Proof that the fights met what they should.
    for (const [what, often] of Object.entries(met)) expect(often, what).toBeGreaterThan(3);
  });

  it('the same seed and commands give the same hash at every tick', async () => {
    await fc.assert(
      fc.property(fights, (given) => {
        const recorded: (readonly Command[])[] = [];
        const hashes: number[] = [];
        play(given, (sim, commands) => {
          recorded.push(commands);
          hashes.push(hashSim(sim));
        });

        const again = start(given);
        const replayed = recorded.map((commands) => {
          step(again, commands);
          return hashSim(again);
        });

        expect(replayed).toEqual(hashes);
      }),
      // A hash on every tick is slow, so fewer fights.
      { ...FIGHT_RUNS, numRuns: 20 },
    );
  });
});
