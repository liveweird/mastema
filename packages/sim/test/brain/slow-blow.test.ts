// A blow so slow that one can walk out of its reach: the Warrior's Overhead Smash. A brain that did
// not know how would lose to a player who does nothing else.
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { secondsToTicks, type SimEvent } from '../../src';
import { LUNGE, SMASH } from '../combat/fixtures';
import { decisionOf, distanceOf, givenTo, meeting, only, personalityOf, runFor } from './scenes';

const sharp = { lapses: 0, timingError: 0 };
/** Slower than the real one, so that there is time to go wrong once it is out of reach. */
const SLOW = { ...SMASH, windup: 1.4 };

/** A Smash at a goblin 2.6 m away. `then` is what the goblin is made to begin, so many ticks later. */
function smashAt(
  seed: number,
  smash: Skill,
  overrides: Parameters<typeof personalityOf>[0],
  then?: { readonly after: number; readonly skill: string },
) {
  const { sim, goblin, warrior } = meeting({
    seed,
    personality: personalityOf({ ...sharp, keepDistance: 2.6, ...overrides }),
    warrior: { x: 2.6, skills: [smash] },
  });
  while (decisionOf(sim, goblin).stage !== 'alerted') runFor(sim, 1);
  const start = sim.tick + 1;
  const events: SimEvent[] = [];
  const whys = new Set<string>();
  let furthest = 0;
  runFor(
    sim,
    secondsToTicks(smash.windup + smash.active),
    (tick) => {
      const { x, z } = sim.characters[goblin]?.position ?? { x: 0, z: 0 };
      if (tick === start) {
        return givenTo(warrior, [
          { kind: 'aim', x, z },
          { kind: 'use', skill: SMASH.id },
        ]);
      }
      return then && tick === start + then.after
        ? givenTo(goblin, [{ kind: 'use', skill: then.skill }])
        : [];
    },
    () => {
      events.push(...sim.events);
      whys.add(decisionOf(sim, goblin).why);
      furthest = Math.max(furthest, distanceOf(sim));
    },
  );
  return { events, whys, furthest, distance: distanceOf(sim), goblin };
}

const hits = (events: readonly SimEvent[]) =>
  events.filter((event) => event.kind === 'hit' && event.skill === SMASH.id);

const SEEDS = Array.from({ length: 20 }, (_, index) => index + 1);

describe('a blow that it can walk out of', () => {
  const calm = { attack: 0, heavyAttack: 0, feint: 0, dodge: 0 };

  it('misses it, and it does not walk back in before the blow has passed', () => {
    for (const seed of SEEDS) {
      const { events, whys, furthest, distance } = smashAt(seed, SLOW, { weights: calm });

      expect(whys).toContain('it can walk out of their reach');
      expect(hits(events), String(seed)).toEqual([]);
      // Out of the 2.2 m and 1.4 m that a Smash reaches, and still there when it has landed.
      expect(furthest).toBeGreaterThan(3.6 + 0.3);
      expect(distance, String(seed)).toBeGreaterThan(3.6 + 0.3);
    }
  });

  it('is not circled into either, while it is still coming', () => {
    // It can only circle, at a distance that the blow would reach, and stands just outside.
    for (const seed of SEEDS) {
      const { sim, goblin, warrior } = meeting({
        seed,
        personality: personalityOf({ ...sharp, keepDistance: 2.6, weights: only('circle') }),
        warrior: { x: 4.4, skills: [SLOW] },
      });
      while (decisionOf(sim, goblin).stage !== 'alerted') runFor(sim, 1);
      // Its enemy has gone on circling with it.
      Object.assign(sim.characters[warrior]?.position ?? {}, { x: 4.4, z: 0 });
      Object.assign(sim.characters[goblin]?.position ?? {}, { x: 0, z: 0 });
      const start = sim.tick + 1;
      const ends = start + secondsToTicks(SLOW.windup + SLOW.active);
      let nearest = Infinity;
      runFor(
        sim,
        ends - start + 1,
        (tick) => (tick === start ? givenTo(warrior, [{ kind: 'use', skill: SMASH.id }]) : []),
        () => {
          // Up to where it has seen the blow, it comes nearer.
          if (sim.tick > start + 13) nearest = Math.min(nearest, distanceOf(sim));
        },
      );
      expect(nearest, String(seed)).toBeGreaterThan(3.6 + 0.3);
    }
  });

  it('is no such blow while it winds up an attack of its own, which holds it where it is', () => {
    for (const seed of SEEDS) {
      // Two ticks before the Smash shows.
      const { events, whys, goblin } = smashAt(seed, SMASH, {}, { after: 10, skill: LUNGE.id });

      expect(events).toContainEqual(
        expect.objectContaining({ kind: 'skillStarted', character: goblin, skill: LUNGE.id }),
      );
      expect(whys).not.toContain('it can walk out of their reach');
      expect(hits(events), String(seed)).toEqual([]);
    }
  });
});
