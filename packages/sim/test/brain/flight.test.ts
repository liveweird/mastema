// The finer rules of fear and flight, one at a time, on a view that the test writes. morale.test.ts
// holds what comes of them in a fight.
import { describe, expect, it } from 'vitest';

import { type Box, step } from '../../src';
import { createOrders, decide } from '../../src/brain/decide';
import { createMind, type Mind } from '../../src/brain/mind';
import { awayFrom, fearOf, isCornered, isWary, runsOn, takeFlight } from '../../src/brain/morale';
import { scoreOptions } from '../../src/brain/options';
import { steer } from '../../src/brain/steer';
import { createView, measure, type View } from '../../src/brain/view';
import { createCharacter } from '../../src/characters';
import { createRng } from '../../src/rng';
import { createAwareness } from '../../src/senses';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, placed, type Placed, RULES, WARRIOR } from '../combat/fixtures';
import { gather, thinker } from './casts';
import { GOBLINS, mindOf, personalityOf } from './scenes';

const TIMID = personalityOf({ courage: 0.4, randomness: 0 });

/** The view of a goblin at x, z that knows of a foe at `foe` and of friends at `friends`. */
function frightened(
  foe: { x: number; z?: number },
  boxes: readonly Box[] = [],
  friends: readonly { x: number; z?: number }[] = [{ x: 60 }],
): { view: View; mind: Mind; at: { x: number; z: number } } {
  const me = createCharacter(placed({ stats: GOBLIN }), 0);
  const others: Placed[] = [
    { stats: WARRIOR, ...foe },
    ...friends.map((one) => ({ ...one, stats: GOBLIN })),
  ];
  const them = others.map((other, index) => createCharacter(placed(other), index + 1));
  const view = createView(me, them, TIMID, RULES, new FakeWorld(boxes), createAwareness);
  view.others.forEach((other, index) => {
    const { x = 0, z = 0 } = others[index] ?? {};
    other.known.seen = true;
    other.known.sense = 'sight';
    other.known.stage = 'alerted';
    Object.assign(other.known.place, { x, y: 0, z });
  });
  view.foe = view.others[0] ?? null;
  if (view.foe) Object.assign(view.known.place, view.foe.known.place);
  view.known.seen = true;
  view.known.stage = 'alerted';
  measure(view);
  return { view, mind: createMind(view.others.length + 1), at: me.position };
}

const wall = (x: number, z: number, width: number, depth: number): Box => ({
  centre: { x, y: 1.5, z },
  size: { x: width, y: 3, z: depth },
});

describe('a flight goes on', () => {
  /** A flight that began at the origin on tick 0, seen on a later tick. */
  function fleeing(tick: number, x: number, action: View['own']['action'] = 'free') {
    const { view, mind, at } = frightened({ x: 20 });
    takeFlight(view, mind);
    at.x = x;
    view.tick = tick;
    view.own.action = action;
    return { runs: runsOn(view, mind), mind };
  }

  it('from where it began', () => {
    const { view, mind, at } = frightened({ x: 9 });
    at.x = 3;
    at.z = 4;
    view.tick = 100;
    takeFlight(view, mind);

    expect(mind.fledPast).toEqual({ x: 3, z: 4, tick: 100 });
    expect(mind.fleesUntil).toBe(100 + view.lore.fleesFor);
  });

  it('while it comes half a metre further in half a second', () => {
    expect(fleeing(30, -0.51).runs).toBe(true);
    expect(fleeing(30, -0.49).runs).toBe(false);
    // Before that it has had no time to.
    expect(fleeing(29, 0).runs).toBe(true);
    expect(fleeing(30, 0).runs).toBe(false);
  });

  it('though it is held by a blow, which is no want of ground', () => {
    const early = fleeing(10, 0, 'stagger');

    expect(early.runs).toBe(true);
    // It measures from where the blow left it.
    expect(early.mind.fledPast.tick).toBe(10);
    expect(fleeing(30, 0, 'stagger').runs).toBe(true);
  });

  it('but not once it is cornered, whatever ground it has just made', () => {
    const niche = [wall(-0.6, 0, 0.2, 4), wall(0, 0.6, 1.6, 0.2), wall(0, -0.6, 1.6, 0.2)];
    const { view, mind } = frightened({ x: 1.5 }, niche);
    takeFlight(view, mind);
    view.tick = 1;

    expect(runsOn(view, mind)).toBe(false);
    expect(mind.flees).toBe(false);
  });
});

describe('the ways that count as away', () => {
  // The foe is at +x. A block straight behind, and one on each of the ways 60 degrees off.
  const straight = wall(-1, 0, 0.4, 0.4);
  const left = wall(-0.6, 1, 0.4, 0.4);
  const right = wall(-0.6, -1, 0.4, 0.4);
  const cornered = (...boxes: Box[]): boolean => isCornered(frightened({ x: 2 }, boxes).view);

  it('are straight back and 60 degrees to either side', () => {
    expect(cornered(straight)).toBe(false);
    expect(cornered(straight, left)).toBe(false);
    expect(cornered(straight, right)).toBe(false);
    expect(cornered(straight, left, right)).toBe(true);
  });
});

describe('one that has run holds back', () => {
  function wary(changes: { tick?: number; fledWith?: number; fear?: number; struck?: number }) {
    const { view, mind } = frightened({ x: 5 });
    const { tick = 100, fledWith = 0.5, fear = 0.8, struck } = changes;
    view.tick = tick;
    view.fear = fear;
    mind.fledWith = fledWith;
    mind.fleesUntil = 100;
    const ally = mind.marks[2];
    if (struck !== undefined && ally) ally.struckAt = struck;
    return isWary(view, mind);
  }

  it('if it has run, and fears still', () => {
    expect(wary({})).toBe(true);
    expect(wary({ fledWith: 0 })).toBe(false);
    expect(wary({ fear: 0.4 })).toBe(false);
  });

  it('for six seconds, or for as long as it sees another strike', () => {
    expect(wary({ tick: 459 })).toBe(true);
    expect(wary({ tick: 460 })).toBe(false);
    expect(wary({ tick: 1000, struck: 641 })).toBe(true);
    expect(wary({ tick: 1000, struck: 640 })).toBe(false);
  });
});

it('an ally that it only hears is company', () => {
  const { view } = frightened({ x: 5 }, [], [{ x: 1 }]);
  view.own.health = 1;
  const friend = view.others[1];
  if (!friend) throw new Error('It has no friend');
  friend.known.seen = false;
  friend.known.heard = true;

  expect(fearOf(view)).toBe(0);
  friend.known.heard = false;
  expect(fearOf(view)).toBe(RULES.groups.fear.alone);
});

describe('the way out', () => {
  const away = (view: View) => {
    const out = { x: 0, z: 0 };
    // `+ 0` makes a -0 the 0 that the eye reads.
    return { any: awayFrom(view, out), x: out.x + 0, z: out.z + 0 };
  };

  it('is from nobody whom it has never noticed', () => {
    const { view } = frightened({ x: 5 });
    const [foe] = view.others;
    if (!foe) throw new Error('There is no foe');
    foe.known.sense = 'none';

    expect(away(view).any).toBe(false);
  });

  /** Between two foes on the x axis, listed one way and the other. */
  function between(one: number, other: number) {
    const ways = [
      [one, other],
      [other, one],
    ].map(([a = 0, b = 0]) => {
      const foe = (x: number) => ({
        hostile: true,
        known: { fell: 0, sense: 'sight', place: { x, y: 0, z: 0 } },
      });
      return away({
        others: [foe(a), foe(b)],
        own: { position: { x: 0, y: 0, z: 0 } },
      } as unknown as View);
    });
    expect(ways[1]).toEqual(ways[0]);
    return ways[0];
  }

  it('leads across from the nearer of two that cancel out, whoever is listed first', () => {
    expect(between(5, -5.2)).toEqual({ any: true, x: 0, z: -1 });
    expect(between(-5, 5.2)).toEqual({ any: true, x: 0, z: 1 });
  });

  it('goes by the places of two that are as near', () => {
    expect(between(5, -5)).toEqual({ any: true, x: 0, z: 1 });
  });
});

describe('a brain that runs', () => {
  /** What a goblin that is in flight orders, with its foe 2 m along +x. */
  function orders(boxes: readonly Box[], action: View['own']['action'] = 'free', foe = 2) {
    const { view, mind } = frightened({ x: foe }, boxes);
    mind.flees = true;
    mind.fleesUntil = 1000;
    view.tick = 1;
    view.own.action = action;
    const out = createOrders();
    decide(view, mind, createRng(1), out);
    return out;
  }

  it('looks four radii ahead', () => {
    // 1.45 m behind it: within 1.2 m and its swept body, and not within 0.9 m and that.
    const out = orders([wall(-1.55, 0, 0.2, 6)]);

    expect(out.move.z).not.toBe(0);
  });

  it('orders no way while something holds it', () => {
    const out = orders([], 'stagger');

    expect([out.move.x, out.move.z, out.aims]).toEqual([0, 0, false]);
  });

  it('does not turn back at its foe in a pocket', () => {
    const pocket = [wall(-0.6, 0, 0.2, 2), wall(0, 0.6, 2.4, 0.2), wall(0, -0.6, 2.4, 0.2)];
    // Its foe is too far off for it to be cornered.
    const out = orders(pocket, 'free', 9);

    expect(out.move.x).toBeLessThanOrEqual(0);
  });

  it('for that matter steers back only where it is let', () => {
    const pocket = [wall(1, 0, 0.2, 2), wall(0, 0.6, 2.4, 0.2), wall(0, -0.6, 2.4, 0.2)];
    const { view, mind } = frightened({ x: 9 }, pocket);
    const way = { x: 0, z: 0 };

    expect(steer(view, mind, 1, 0, 1.2, way, false)).toBe(false);
    expect(way.x).toBeLessThan(0);
    expect(steer(view, mind, 1, 0, 1.2, way, false, false)).toBe(false);
    expect(way).toEqual({ x: 1, z: 0 });
  });
});

it('the worth of a flight is what its fear is over its courage, from 1 up', () => {
  const { view, mind } = frightened({ x: 9 });
  view.fear = 0.5;
  scoreOptions(view, mind);

  expect(mind.scores.flee.score).toBe(TIMID.weights.flee);
});

it('one that dies in flight flees no more', () => {
  const { sim } = gather([
    thinker(personalityOf({ ...GOBLINS, weights: { flee: 1 }, courage: 0 }), { x: 2, facing: 180 }),
    { stats: GOBLIN, x: 60 },
    { stats: WARRIOR, x: -2 },
  ]);
  for (let tick = 0; tick < 60; tick += 1) step(sim);
  mindOf(sim, 0).flees = true;
  const running = sim as unknown as {
    characters: { dead: boolean }[];
    combat: { health: number }[];
  };
  const body = running.characters[0];
  const fighter = running.combat[0];
  if (!body || !fighter) throw new Error('There is no goblin');
  body.dead = true;
  fighter.health = 0;
  step(sim);

  expect(mindOf(sim, 0).flees).toBe(false);
});
