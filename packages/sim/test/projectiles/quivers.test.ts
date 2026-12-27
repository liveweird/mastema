// Two quivers: what each shot looses, and whose hand takes what from the floor.
import { describe, expect, it } from 'vitest';

import { type Command, handOf, refusalOf, arrowsOf, type Sim, step, vitalsOf } from '../../src';
import { ofKind, type Placed, run, STAB, use, WARRIOR } from '../combat/fixtures';
import { archer, ARCHER, arrowsIn, CROSSBOW, inState, quiver, range, SHOT } from './fixtures';

const interact = (character: number): Command => ({ kind: 'interact', character });
/** Long enough to pick something up, which takes 36 ticks. */
const PICK = 60;

/** One with both shots, at the origin, facing +x. */
const hunter = (stats = quiver(['arrow', 3, 5], ['bolt', 2, 4]), rest: Placed = {}): Placed => ({
  stats,
  skills: [SHOT, CROSSBOW, STAB],
  facing: 0,
  ...rest,
});

/** Far off, with arrows and bolts to lay about. */
const SUPPLIER: Placed = {
  stats: quiver(['arrow', 4, 4], ['bolt', 4, 4]),
  skills: [SHOT, CROSSBOW],
  x: 40,
};

/** Takes one arrow of a kind out of the quiver of a character and lays it on the floor. */
function lay(sim: Sim, from: number, kind: string, x: number, z = 0): void {
  const arrow = arrowsIn(sim).find(
    (one) => one.state === 'quiver' && one.owner === from && one.ammunition === kind,
  );
  if (!arrow) throw new Error(`Character ${String(from)} has no ${kind} to lay down`);
  Object.assign(arrow, { state: 'lying', owner: -1 });
  Object.assign(arrow.position, { x, y: 0.02, z });
}

const counts = (sim: Sim, id: number): [number, number] => [
  arrowsOf(sim, id, 'arrow'),
  arrowsOf(sim, id, 'bolt'),
];

describe('two kinds in one quiver', () => {
  it('are made from the list, each with its own count', () => {
    const sim = range([hunter()]);

    expect(counts(sim, 0)).toEqual([3, 2]);
    expect(arrowsOf(sim, 0)).toBe(5);
    expect(arrowsIn(sim).map(({ ammunition }) => ammunition)).toEqual([
      'arrow',
      'arrow',
      'arrow',
      'bolt',
      'bolt',
    ]);
  });

  it('are loosed each by its own skill alone', () => {
    const sim = range([hunter()]);

    run(sim, 60, use(0, CROSSBOW));

    expect(counts(sim, 0)).toEqual([3, 1]);
    expect(arrowsIn(sim).filter(({ state }) => state !== 'quiver')).toMatchObject([
      { ammunition: 'bolt' },
    ]);
  });

  it('are apart: with one empty its shot is refused and the other looses', () => {
    const sim = range([hunter(quiver(['arrow', 0, 5], ['bolt', 2, 4]))]);

    expect(refusalOf(sim, 0, SHOT.id)).toBe('supplies');
    expect(refusalOf(sim, 0, CROSSBOW.id)).toBeNull();
    expect(ofKind(run(sim, 60, use(0, SHOT)), 'loosed')).toEqual([]);
    expect(ofKind(run(sim, 60, use(0, CROSSBOW)), 'loosed')).toHaveLength(1);
    expect(counts(sim, 0)).toEqual([0, 1]);
  });
});

describe('an arrow on the floor', () => {
  it('is taken by one who has a skill for it and room', () => {
    const sim = range([hunter(), SUPPLIER]);
    lay(sim, 1, 'bolt', 1);
    expect(handOf(sim, 0).work).toBe('arrow');

    const events = run(sim, PICK, interact(0));

    expect(ofKind(events, 'took')).toMatchObject([{ character: 0, item: 'arrow' }]);
    expect(counts(sim, 0)).toEqual([3, 3]);
    expect(inState(sim, 'lying')).toEqual([]);
  });

  it('is left, and not offered, by one with as many of its kind as he can carry', () => {
    const sim = range([hunter(quiver(['arrow', 3, 3], ['bolt', 2, 4])), SUPPLIER]);
    lay(sim, 1, 'arrow', 1);
    expect(handOf(sim, 0).work).toBe('none');

    const events = run(sim, PICK, interact(0));

    expect(ofKind(events, 'refused')).toMatchObject([{ skill: 'interact', reason: 'nothing' }]);
    expect(counts(sim, 0)).toEqual([3, 2]);
    expect(inState(sim, 'lying')).toHaveLength(1);
  });

  it('is taken again once one has been loosed', () => {
    const sim = range([hunter(quiver(['arrow', 3, 3])), SUPPLIER]);
    lay(sim, 1, 'arrow', 1);
    run(sim, 100, use(0, SHOT));

    expect(handOf(sim, 0).work).toBe('arrow');
    run(sim, PICK, interact(0));
    expect(arrowsOf(sim, 0, 'arrow')).toBe(3);
  });

  it('does not stand in the way of one of another kind further off, for which there is room', () => {
    const sim = range([hunter(quiver(['arrow', 3, 3], ['bolt', 2, 4])), SUPPLIER]);
    lay(sim, 1, 'arrow', 0.6);
    lay(sim, 1, 'bolt', 1.2);

    run(sim, PICK, { kind: 'aim', character: 0, x: 0.6, z: 0 }, interact(0));

    expect(counts(sim, 0)).toEqual([3, 3]);
    expect(inState(sim, 'lying')).toMatchObject([{ ammunition: 'arrow' }]);
  });

  it.each([
    ['no skill for it, though his quiver has room', [SHOT, STAB], quiver(['bolt', 0, 4])],
    ['a skill for it and no place for it in his quiver', [SHOT, CROSSBOW], quiver()],
  ])('is not offered to one with %s', (_name, skills, stats) => {
    const sim = range([{ stats, skills, facing: 0 }, SUPPLIER]);
    lay(sim, 1, 'bolt', 1);

    expect(handOf(sim, 0).work).toBe('none');
    run(sim, PICK, interact(0));
    expect(arrowsOf(sim, 0)).toBe(0);
    expect(inState(sim, 'lying')).toHaveLength(1);
  });

  it('is nothing to one without any ammunition', () => {
    const sim = range([{ stats: WARRIOR, facing: 0 }, SUPPLIER]);
    lay(sim, 1, 'arrow', 1);

    expect(handOf(sim, 0).work).toBe('none');
    const events = run(sim, PICK, interact(0));

    expect(ofKind(events, 'refused')).toMatchObject([{ reason: 'nothing' }]);
    expect(arrowsOf(sim, 0)).toBe(0);
    expect(inState(sim, 'lying')).toHaveLength(1);
  });

  it.each([
    ['listed first', false],
    ['listed last', true],
  ])('goes to the archer of its kind, though one of another is nearer and %s', (_name, last) => {
    const nearer: Placed = { stats: ARCHER, skills: [SHOT, STAB], x: 0, facing: 0 };
    const further: Placed = {
      stats: quiver(['bolt', 0, 4]),
      skills: [CROSSBOW, STAB],
      x: 2,
      facing: 180,
    };
    const [first, second] = last ? [1, 0] : [0, 1];
    const sim = range([...(last ? [further, nearer] : [nearer, further]), SUPPLIER]);
    lay(sim, 2, 'bolt', 0.8);

    expect(handOf(sim, first).work).toBe('none');
    expect(handOf(sim, second).work).toBe('arrow');
    run(sim, PICK, interact(first), interact(second));

    expect(counts(sim, first)).toEqual([12, 0]);
    expect(counts(sim, second)).toEqual([0, 1]);
  });
});

it('keeps the arrows of a dead one in its quiver, out of reach of every hand', () => {
  const frail = { ...quiver(['arrow', 3, 5]), side: 'adventurers' as const, health: 1 };
  const sim = range([
    hunter(frail, { x: 1.2, facing: 180 }),
    archer(0, 0, { facing: 0, stats: quiver(['arrow', 0, 5]) }),
  ]);

  run(sim, 60, use(1, STAB));

  expect(vitalsOf(sim, 0).health).toBe(0);
  step(sim);
  expect(handOf(sim, 1).work).toBe('none');
  expect(arrowsOf(sim, 0, 'arrow')).toBe(3);
  expect(inState(sim, 'quiver')).toHaveLength(3);
});

it('refuses a run with arrows of a kind that no skill of their carrier looses', () => {
  const skills = [SHOT, STAB];

  expect(() => range([{ stats: quiver(['arrow', 1, 1], ['bolt', 1, 1]), skills }])).toThrow(
    /ammunition 'bolt' and no skill that looses it/,
  );
  // Room for a kind that it cannot use holds nothing, and so is no fault.
  expect(() => range([{ stats: quiver(['bolt', 0, 4]), skills }])).not.toThrow();
});
