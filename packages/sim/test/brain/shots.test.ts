// Which shot a brain takes, and that it reckons with the numbers that the rules deal.
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { secondsToTicks } from '../../src';
import { shotOf } from '../../src/brain/shots';
import { createView, type View } from '../../src/brain/view';
import { createCharacter } from '../../src/characters';
import { createAwareness } from '../../src/senses/awareness';
import { FakeWorld } from '../../src/testing/fake-world';
import { aim, guard, ofKind, placed, play, run, STAB, use, WARRIOR } from '../combat/fixtures';
import { running } from '../effects/fixtures';
import { AIMED, archer, ARCHERY, QUICK, range, SHOT } from '../projectiles/fixtures';
import { GOBLINS } from './scenes';

/** What an archer with these skills makes of himself, rested and with arrows. */
function viewWith(...skills: Skill[]): View {
  const self = createCharacter(placed(archer(0, 0, { skills })), 0);
  return createView(self, [], GOBLINS, ARCHERY, new FakeWorld([]), createAwareness);
}

const chosen = (view: View): string | null => shotOf(view)?.id ?? null;

describe.each([
  ['the hard one listed last', [QUICK, AIMED]],
  ['the hard one listed first', [AIMED, QUICK]],
] as const)('of two shots, %s', (_order, shots) => {
  const rested = () => viewWith(...shots, STAB);
  const first = shots[0].id;

  it('it takes the harder while both can be had', () => {
    expect(chosen(rested())).toBe(AIMED.id);
  });

  it('it takes the other while the harder is not ready', () => {
    const view = rested();
    view.own.readyAt = shots.map((skill) => (skill === AIMED ? 100 : 0));

    view.tick = 99;
    expect(chosen(view)).toBe(QUICK.id);
    view.tick = 100;
    expect(chosen(view)).toBe(AIMED.id);
  });

  it('it takes the other while the harder is not paid for', () => {
    const view = rested();

    view.own.energy = AIMED.energy - 1;
    expect(chosen(view)).toBe(QUICK.id);
    view.own.energy = AIMED.energy;
    expect(chosen(view)).toBe(AIMED.id);
  });

  it('it takes the first while neither can be had', () => {
    const view = rested();
    view.own.energy = 0;

    expect(chosen(view)).toBe(first);
  });

  it('it has none without an arrow', () => {
    const view = rested();
    view.own.arrows.fill(0);

    expect(chosen(view)).toBeNull();
  });
});

describe('of two shots, with an enemy who comes at it', () => {
  /** The same with a goblin so far off, middle to middle, whom it attends to. */
  function facing(distance: number, ...skills: Skill[]): View {
    const self = createCharacter(placed(archer(0, 0, { skills })), 0);
    const foe = createCharacter(placed({ stats: WARRIOR, skills: [STAB], x: distance }), 1);
    const view = createView(self, [foe], GOBLINS, ARCHERY, new FakeWorld([]), createAwareness);
    [view.foe] = [view.others[0] ?? null];
    view.distance = distance;
    return view;
  }
  /** How far off a foe must be for a draw to end before he is upon it. */
  function needed(view: View, id: string): number {
    const { own, foe } = view;
    const move = own.moves.find((one) => one.id === id);
    const blade = Math.max(...(foe?.moves ?? []).map(({ reach, leap }) => reach + leap));
    return own.radius + blade + (move?.windup ?? 0) * own.run;
  }

  it('it takes the harder only if that is loosed before he is upon it', () => {
    const far = needed(facing(20, QUICK, AIMED), AIMED.id);

    expect(chosen(facing(far + 0.01, QUICK, AIMED))).toBe(AIMED.id);
    expect(chosen(facing(far - 0.01, QUICK, AIMED))).toBe(QUICK.id);
  });

  it('it takes the quickest that is ready when none is loosed in time', () => {
    const slow: Skill = { ...AIMED, id: 'slow', windup: 2 * AIMED.windup, damage: 90 };
    const swift: Skill = { ...QUICK, windup: AIMED.windup / 2 };

    expect(chosen(facing(0.5, slow, AIMED))).toBe(AIMED.id);
    expect(chosen(facing(0.5, AIMED, slow, swift))).toBe(swift.id);
  });

  it('and one that has a single shot takes that, however near he is', () => {
    expect(chosen(facing(0.5, AIMED, STAB))).toBe(AIMED.id);
  });
});

it('one shot is the shot, ready or not', () => {
  const view = viewWith(SHOT, STAB);
  view.own.energy = 0;

  expect(chosen(view)).toBe(SHOT.id);
});

it('one without a shot has none', () => {
  expect(chosen(viewWith(STAB))).toBeNull();
});

describe('the numbers of a shot that a brain reckons with', () => {
  /** A shot with numbers of its own beside those of its arrow. */
  const HEAVY: Skill = { ...AIMED, guardCost: 20, stagger: 0.5 };
  const STURDY = { ...WARRIOR, health: 10_000 };
  const cast = () => range([{ stats: STURDY }, archer(6, 0, { skills: [HEAVY, STAB] })]);

  /** What the archer makes of its own shot, and what the Warrior makes of it. */
  function reckoned() {
    const [him, it_] = running(cast()).characters;
    if (!him || !it_) throw new Error('There are not two');
    const of = (self: typeof him, other: typeof him): View =>
      createView(self, [other], GOBLINS, ARCHERY, new FakeWorld([]), createAwareness);
    return [of(it_, him).own.moves[0], of(him, it_).others[0]?.moves[0]];
  }

  it('are those that the rules deal, its own and the other one', () => {
    const events = run(cast(), 120, aim(1, 0, 0), use(1, HEAVY));
    const [hit] = ofKind(events, 'hit');
    const [staggered] = ofKind(events, 'staggered');
    const [blocked] = ofKind(
      play(cast(), 100, { 2: [aim(1, 0, 0), use(1, HEAVY)], 20: [guard(0)] }),
      'blocked',
    );

    expect([hit?.damage, blocked?.energy, staggered?.ticks]).toEqual([
      38,
      28,
      secondsToTicks(0.65),
    ]);
    for (const move of reckoned()) {
      expect(move).toMatchObject({
        damage: hit?.damage,
        guardCost: blocked?.energy,
        stagger: staggered?.ticks,
      });
    }
  });
});
