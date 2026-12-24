// The proof that a brain does not cheat: decision 19 of docs/milestones/m1.md. The third of its
// three tests, the boundary, is in tests/architecture.test.ts.
import { describe, expect, it } from 'vitest';

import { type Command, describeSenses, type Sim } from '../../src';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { RUNS } from '../fixtures';
import {
  type Anyone,
  fc,
  givenTo,
  meeting,
  ordersOf,
  personalityOf,
  runFor,
  script,
  seeds,
  type Setting,
} from './scenes';

/** All that is the goblin's own: where it is, what it wants, its fight, its senses and its brain. */
function selfOf(sim: Sim, id: number): string {
  const { characters, combat, senses, brains } = sim as RunningSim;
  const { rng, mind } = brains[id] ?? {};
  return JSON.stringify([characters[id], combat[id], senses[id], rng?.state(), mind]);
}

/** What it feels at once: its place and its fight. */
function bodyOf(sim: Sim, id: number): string {
  const { characters, combat } = sim as RunningSim;
  return JSON.stringify([characters[id]?.position, combat[id]]);
}

/** Every tenth of a second the script says something new. */
const at =
  (id: number, orders: readonly (readonly Anyone[])[]) =>
  (tick: number): Command[] =>
    tick % 6 === 1 ? givenTo(id, orders[(tick - 1) / 6] ?? []) : [];

/** A room 60 m long with a wall across it, 25 m from the goblin. */
const wall = new FakeWorld([{ centre: { x: 25, y: 1.5, z: 0 }, size: { x: 1, y: 3, z: 200 } }]);

describe.each([false, true])('with the goblin listed first: %s', (goblinFirst) => {
  it('is blind: what it neither sees nor hears changes nothing about it', async () => {
    await fc.assert(
      fc.property(seeds, script(40), (seed, orders) => {
        // Behind a wall, and further away than the loudest noise carries to a goblin.
        const setting: Setting = { seed, world: wall, warrior: { x: 40 }, goblinFirst };
        const acted = meeting(setting);
        const stood = meeting(setting);
        const { goblin, warrior } = acted;
        const given = at(warrior, orders);
        for (let tick = 0; tick < 240; tick += 1) {
          runFor(acted.sim, 1, given);
          runFor(stood.sim, 1);
          expect(describeSenses(acted.sim, goblin).noticed).toEqual([]);
          expect(ordersOf(acted.sim)).toEqual(ordersOf(stood.sim));
          expect(selfOf(acted.sim, goblin)).toBe(selfOf(stood.sim, goblin));
        }
      }),
      { ...RUNS, numRuns: 25 },
    );
  });

  it('is blind again once it has lost him: what it remembers does not follow him', async () => {
    await fc.assert(
      fc.property(seeds, script(20), (seed, orders) => {
        // He makes one noise and is then too quiet and too far away, in the dark.
        const setting: Setting = { seed, lights: [], warrior: { x: 15 }, goblinFirst };
        const acted = meeting(setting);
        const stood = meeting(setting);
        const { goblin, warrior } = acted;
        const noise = givenTo(warrior, [{ kind: 'use', skill: 'cleave' }]);
        for (const { sim } of [acted, stood]) runFor(sim, 80, (tick) => (tick === 1 ? noise : []));
        const quiet = orders.map((some) =>
          some.filter(({ kind }) => kind === 'aim' || kind === 'guard'),
        );
        const given = at(warrior, quiet);
        for (let tick = 0; tick < 40; tick += 1) {
          runFor(acted.sim, 1, (now) => given(now - 80));
          runFor(stood.sim, 1);
          expect(selfOf(acted.sim, goblin)).toBe(selfOf(stood.sim, goblin));
        }
        expect(describeSenses(acted.sim, goblin).others[warrior]?.sense).toBe('hearing');
      }),
      { ...RUNS, numRuns: 25 },
    );
  });

  it.each([0.05, 0.2, 0.35])(
    'hears late news: with a reaction of %d s nothing changes what it orders any sooner',
    async (reaction) => {
      const late = Math.round(reaction * 60);
      let differed = 0;
      await fc.assert(
        fc.property(seeds, fc.integer({ min: 10, max: 150 }), script(8), (seed, from, orders) => {
          const personality = personalityOf({ reaction });
          const setting: Setting = { seed, personality, warrior: { x: 7 }, goblinFirst };
          const one = meeting(setting);
          const other = meeting(setting);
          const { goblin, warrior } = one;
          const given = at(warrior, orders);
          for (let tick = 1; tick <= from + 48; tick += 1) {
            // What touches its own body it knows at once: a blow, or one who stands in its way.
            if (bodyOf(one.sim, goblin) !== bodyOf(other.sim, goblin)) return;
            runFor(one.sim, 1);
            runFor(other.sim, 1, (now) => (now >= from ? given(now - from + 1) : []));
            const same = JSON.stringify(ordersOf(one.sim)) === JSON.stringify(ordersOf(other.sim));
            if (tick < from + late) expect(same, `tick ${String(tick)}`).toBe(true);
            if (!same) {
              differed += 1;
              return;
            }
          }
        }),
        { ...RUNS, numRuns: 60 },
      );
      // The runs do part in the end, or this would show nothing.
      expect(differed).toBeGreaterThan(10);
    },
  );
});
