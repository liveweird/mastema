// A brain values a blow only where the blow has a line: the middle of its body sees the middle of the
// foe, as the hit asks (`combat/hits.ts`), and a leap is asked from where it ends.
// docs/design/ai.md says the same in words.
import { describe, expect, it } from 'vitest';

import { type Box, type Command, secondsToTicks, type Sim, step } from '../../src';
import { mustGoRound } from '../../src/brain/options';
import { FakeWorld } from '../../src/testing/fake-world';
import { LUNGE, STAB } from '../combat/fixtures';
import {
  decisionOf,
  meeting,
  mindOf,
  only,
  ordersOf,
  personalityOf,
  type Setting,
  viewOf,
} from './scenes';

const IN_THE_WAY = 'something stands in the way of its blow';

/**
 * A thing on the floor across the way from the goblin, at the origin, to the Warrior. The goblin's
 * eyes, 1.05 m up, look over it. The middles of the two bodies are 0.6 m and 0.9 m up.
 */
const bowl = (x: number, top: number, wide = 0.6): Box => ({
  centre: { x, y: top / 2, z: 0 },
  size: { x: 0.1, y: top, z: wide },
});

/** Stands before it has decided anything but which blow to take. */
const eager = personalityOf({
  weights: only('attack', 'heavyAttack', 'feint'),
  lapses: 0,
  randomness: 0,
});

/** The scores of a goblin when it first chooses, with the Warrior at `x`. */
function scoresAt(x: number, boxes: readonly Box[], setting: Setting = {}) {
  const { sim, goblin } = meeting({
    personality: eager,
    world: new FakeWorld(boxes),
    warrior: { x },
    ...setting,
  });
  while (decisionOf(sim, goblin).stage !== 'alerted') step(sim);
  return decisionOf(sim, goblin).scores;
}

describe('a blow with no line', () => {
  it('is worth nothing, for something stands in its way', () => {
    const { attack, feint } = scoresAt(1.8, [bowl(0.9, 0.85)]);

    expect(attack).toEqual({ score: 0, why: IN_THE_WAY });
    expect(feint).toEqual({ score: 0, why: IN_THE_WAY });
  });

  it('is worth what it was where the thing stands under its line', () => {
    const clear = scoresAt(1.8, []);

    expect(clear.attack.score).toBeGreaterThan(0);
    expect(clear.feint.score).toBeGreaterThan(0);
    // Under the line, and behind the Warrior.
    expect(scoresAt(1.8, [bowl(0.9, 0.55)])).toEqual(clear);
    expect(scoresAt(1.8, [bowl(3, 0.85)])).toEqual(clear);
  });

  it('makes coming nearer worth much, though it is as near as it likes to be', () => {
    const personality = personalityOf({ weights: only('approach', 'attack'), randomness: 0 });

    expect(scoresAt(1.8, [], { personality }).approach.why).toBe('it is near enough');
    expect(scoresAt(1.8, [bowl(0.9, 0.85)], { personality }).approach).toEqual({
      score: 0.9,
      why: IN_THE_WAY,
    });
  });

  it('is left to the others by one who holds back', () => {
    const { sim, goblin } = meeting({
      world: new FakeWorld([bowl(0.9, 0.85)]),
      warrior: { x: 1.8 },
    });
    while (decisionOf(sim, goblin).stage !== 'alerted') step(sim);
    const view = viewOf(sim, goblin);

    view.role = 'engage';
    expect(mustGoRound(view)).toBe(true);
    view.role = 'hold';
    expect(mustGoRound(view)).toBe(false);
  });

  it('is judged alike whoever is listed first', () => {
    for (const [x, box] of [
      [1.8, bowl(0.9, 0.85)],
      [2.6, bowl(2, 0.8)],
    ] as const) {
      expect(scoresAt(x, [box], { goblinFirst: true })).toEqual(scoresAt(x, [box]));
    }
  });

  it('is asked for a leap from where the leap ends', () => {
    // The lunge is stopped at the thing. From here the line goes over it, and from there, lower and
    // nearer to it, into it.
    const boxes = [bowl(2, 0.8)];

    const { attack, heavyAttack } = scoresAt(2.6, boxes);

    expect(scoresAt(2.6, []).heavyAttack.score).toBeGreaterThan(0);
    expect(heavyAttack).toEqual({ score: 0, why: IN_THE_WAY });
    // The stab leaps nowhere.
    expect(attack.score).toBeGreaterThan(0);
  });
});

describe('a line that is lost after the choice', () => {
  it('keeps it from the blow', () => {
    // Near the Warrior: from 3 m the line goes over it, and from the reach of the Stab into it. It
    // chooses far off and does not choose again on its way in.
    const personality = personalityOf({
      weights: only('attack'),
      decideEvery: 2,
      lapses: 0,
      randomness: 0,
    });
    const { sim, goblin } = meeting({
      personality,
      world: new FakeWorld([bowl(2.45, 0.83)]),
      warrior: { x: 3 },
    });
    while (decisionOf(sim, goblin).option !== 'attack') step(sim);
    const used: string[] = [];

    for (let tick = 0; tick < 60; tick += 1) {
      step(sim);
      used.push(...blows(ordersOf(sim)));
    }

    expect(used).toEqual([]);
  });
});

/** Every order to begin a blow. */
const blows = (orders: readonly Command[]): string[] =>
  orders.flatMap((order) =>
    order.kind === 'use' && (order.skill === STAB.id || order.skill === LUNGE.id)
      ? [order.skill]
      : [],
  );

/** Whether the middle of the goblin sees that of the Warrior from where the two stand now. */
function inLine({ characters }: Sim, boxes: readonly Box[], goblin: number): boolean {
  const [from, to] = [goblin, 1 - goblin].map((id) => {
    const body = characters[id];
    if (!body) throw new Error('There are not two');
    const { x, y, z } = body.position;
    return { x, y: y + body.stats.height / 2, z };
  });
  return !!from && !!to && new FakeWorld(boxes).lineOfSight(from, to);
}

/** A goblin and a Warrior who stands still with a thing between them, until he is hit. */
function behindABowl(seed: number, setting: Setting, ticks = secondsToTicks(30)) {
  const boxes = [bowl(1.1, 0.85, 1)];
  const { sim, goblin, warrior } = meeting({
    seed,
    world: new FakeWorld(boxes),
    warrior: { x: 2.2 },
    ...setting,
  });
  let hit = false;
  let blind = 0;
  const commands: Command[][] = [];
  while (sim.tick < ticks && !hit) {
    const could = inLine(sim, boxes, goblin);
    step(sim);
    const orders = ordersOf(sim);
    commands.push(orders);
    if (blows(orders).includes(STAB.id) && !could) blind += 1;
    hit = sim.events.some((event) => event.kind === 'hit' && event.character === warrior);
  }
  return { sim, hit, blind, commands, mind: mindOf(sim, goblin) };
}

const SEEDS = [1, 2, 3, 4, 5, 6];

describe('one that a thing keeps from its blow', () => {
  it.each(SEEDS)('goes round it and hits, and never swings at it: seed %i', (seed) => {
    const { hit, blind } = behindABowl(seed, {});

    expect(hit).toBe(true);
    expect(blind).toBe(0);
  });

  it('comes round though it is as near as it likes to be and only approaches and attacks', () => {
    const personality = personalityOf({ weights: only('approach', 'attack') });

    for (const seed of SEEDS) {
      const { hit, blind } = behindABowl(seed, { personality });

      expect(hit).toBe(true);
      expect(blind).toBe(0);
    }
  });
});
