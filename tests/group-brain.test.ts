// Goblins that fight together, with the real rooms and numbers: they call, take turns and come from
// behind.
import { describe, expect, it } from 'vitest';

import { describeBrain, type Sim, step } from '@mastema/sim';

import { BURNABLES, entry, FIGHTS, PIECES } from '../apps/game/src/content';
import { createFight, roomOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { withBot } from '../apps/game/test/difficulty/batch';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

/** Plays a fight of the content for so many seconds, with the bot as the Warrior. */
function play(name: string, seed: number, seconds: number, each: (sim: Sim) => void): void {
  const room = withBot(roomOf(entry(FIGHTS, name)));
  const sim = createFight(room, seed, new FakeWorld(boxesOf(room, PIECES, BURNABLES)));
  for (let tick = 0; tick < seconds * 60; tick += 1) {
    step(sim);
    each(sim);
  }
}

describe('two real skirmishers', () => {
  it('call, and between them they engage and go round', () => {
    const roles = new Set<string>();
    let calls = 0;
    for (let seed = 1; seed <= 5; seed += 1) {
      play('two-skirmishers', seed, 15, (sim) => {
        for (const { kind } of sim.events) if (kind === 'called') calls += 1;
        for (const id of [1, 2]) {
          const { decision } = describeBrain(sim, id);
          if (decision && decision.option !== 'none') roles.add(decision.role);
        }
      });
    }

    expect(calls).toBeGreaterThan(0);
    expect(roles).toContain('engage');
    expect(roles).toContain('flank');
  });
});

describe('a real archer', () => {
  it('holds back while its comrade engages, but for when that one is afraid', () => {
    const roles = new Map<number, number>();
    let ticks = 0;
    let engaged = 0;
    for (let seed = 1; seed <= 5; seed += 1) {
      play('skirmisher-and-archer', seed, 12, (sim) => {
        const parts = [1, 2].map((id) => describeBrain(sim, id).decision);
        const [one, other] = parts;
        if (!one || !other || one.option === 'none' || other.option === 'none') return;
        ticks += 1;
        if (one.role === 'engage') engaged += 1;
        for (const [place, part] of [one, other].entries()) {
          if (part.role === 'hold' && part.roleWhy !== 'it is afraid') {
            roles.set(place, (roles.get(place) ?? 0) + 1);
          }
        }
      });
    }

    // The archer is the second of the two.
    expect(ticks).toBeGreaterThan(0);
    expect((roles.get(1) ?? 0) / ticks).toBeGreaterThan(0.7);
    expect((roles.get(0) ?? 0) / ticks).toBeLessThan(0.3);
    expect(engaged / ticks).toBeGreaterThan(0.5);
  });
});
