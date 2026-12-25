// What a brain makes of the others it knows of, rule by rule: the records are filled in by hand, as
// `recall` would fill them.
import { describe, expect, it } from 'vitest';

import { weigh } from '../../src/brain/decide';
import { createMind, dangerOf, threatOf } from '../../src/brain/mind';
import { caughtBy, chooseFoe, middleOfFoes, pastBodies } from '../../src/brain/others';
import { steer } from '../../src/brain/steer';
import { createView, type View } from '../../src/brain/view';
import { createCharacter } from '../../src/characters';
import { createRng, type Rng } from '../../src/rng';
import { type Awareness, createAwareness } from '../../src/senses/awareness';
import { FakeWorld } from '../../src/testing/fake-world';
import { CLEAVE, GOBLIN, placed, WARRIOR } from '../combat/fixtures';
import { SHOT, STRAIGHT } from '../projectiles/fixtures';
import { personalityOf } from './scenes';

type Told = Partial<Pick<Awareness, 'seen' | 'heard' | 'stage' | 'tick'>> & {
  readonly x: number;
  readonly z: number;
};

/** A goblin at the origin with the Cleave, and what it knows of each foe, or of each ally. */
function knowing(told: readonly Told[], stats = WARRIOR, skills = [CLEAVE]): View {
  const self = createCharacter(
    { ...placed({ stats: GOBLIN, skills }), personality: personalityOf() },
    0,
  );
  const others = told.map(({ x, z }, index) => createCharacter(placed({ stats, x, z }), index + 1));
  const view = createView(
    self,
    others,
    personalityOf(),
    STRAIGHT,
    new FakeWorld([]),
    createAwareness,
  );
  for (const [index, { x, z, ...rest }] of told.entries()) {
    const known = view.others[index]?.known;
    if (!known) throw new Error('There is no record');
    Object.assign(known, { seen: true, stage: 'alerted', tick: 10, ...rest });
    Object.assign(known.place, { x, z });
  }
  return view;
}

const LOST = { seen: false, heard: false } as const;

describe('whom it fights', () => {
  it('keeps to the one it has chosen for half a second, but not once it has lost him', () => {
    const chosen = (first: Partial<Told>): number | undefined => {
      const view = knowing([
        { x: 3, z: 0, tick: 5, ...first },
        { x: 4, z: 0 },
      ]);
      return chooseFoe(view, Object.assign(createMind(3), { foe: 1, foeSince: 8 }), 12)?.id;
    };

    expect(chosen({})).toBe(1);
    expect(chosen(LOST)).toBe(2);
  });

  it('turns to one who staggers within a step of its blade, and not of its bow', () => {
    const chosen = (x: number) => {
      const view = knowing(
        [
          { x: 3, z: 0 },
          { x, z: 1 },
        ],
        WARRIOR,
        [CLEAVE, SHOT],
      );
      const far = view.others[1]?.known;
      if (far) far.action = 'stagger';
      return chooseFoe(view, createMind(3), 12)?.id;
    };

    expect(chosen(-1.5)).toBe(2);
    expect(chosen(-5)).toBe(1);
  });

  it.each([
    ['the sides', { x: 1, z: 0.5 }, { x: 1, z: -0.5 }],
    ['before and behind', { x: 1, z: 0 }, { x: -1, z: 0 }],
  ])('takes of two alike, mirrored at %s, the one by its place', (_what, one, other) => {
    const chosen = (told: readonly Told[]) =>
      chooseFoe(knowing(told), createMind(3), 12)?.known.place;

    expect(chosen([one, other])).toEqual(chosen([other, one]));
  });
});

describe('a foe that it has lost', () => {
  it('is in nobody’s way', () => {
    const past = (told: Partial<Told>) =>
      pastBodies(
        knowing([{ x: 1, z: 0, ...told }]),
        1,
        0,
        2,
        1,
        { fraction: 0, normalX: 0, normalZ: 0 },
        null,
      );

    expect(past({})).toBeLessThan(1);
    expect(past(LOST)).toBe(1);
  });

  it('is not backed away from', () => {
    const crowded = (told: Partial<Told>) =>
      middleOfFoes(
        knowing([
          { x: 1, z: 1 },
          { x: 1, z: -1, ...told },
        ]),
        5,
        { x: 0, z: 0 },
      );

    expect(crowded({})).toBe(true);
    expect(crowded(LOST)).toBe(false);
  });
});

it('counts in the area of a blow only those it sees', () => {
  const caught = (told: Partial<Told>) => {
    const view = knowing([
      { x: 1.5, z: 0 },
      { x: 1.5, z: 0.5, ...told },
    ]);
    view.foe = view.others[0] ?? null;
    view.distance = 1.5;
    view.towards.x = 1;
    const [move] = view.own.moves;
    return move && caughtBy(view, move);
  };

  expect(caught({})).toBe(2);
  expect(caught({ seen: false, heard: true })).toBe(1);
});

describe('a body on the place it walks to', () => {
  /** The way it sets out on, `far` metres along +x, with an ally standing `at` metres along it. */
  const setsOut = (far: number, at: number, arrives?: boolean) => {
    const way = { x: 0, z: 0 };
    steer(knowing([{ x: at, z: 0 }], GOBLIN), createMind(2), 1, 0, far, way, arrives);
    return way;
  };

  it.each([0.5, 1, 1.5, 3])('is not walked round, %s m away', (far) => {
    expect(setsOut(far, far)).toEqual({ x: 1, z: 0 });
  });

  it('is walked round when it stands short of that place, or when there is none', () => {
    expect(setsOut(4, 1).z).not.toBe(0);
    expect(setsOut(1, 1, false).z).not.toBe(0);
  });
});

it('holds again what it drew for a blow when it turns back to it from another’s', () => {
  const view = knowing([
    { x: 1, z: 0 },
    { x: 2, z: 0 },
  ]);
  view.personality.lapses = 0.5;
  view.personality.parryShare = 0.5;
  const mind = createMind(3);
  let next = 0;
  const rng: Rng = { ...createRng(1), next: () => next };
  const weighs = (who: number, since: number) => {
    Object.assign(view.blow, { foe: view.others[who], since });
    return weigh(view, mind, rng, true);
  };

  expect(weighs(0, 10)).toBe(true);
  expect(mind).toMatchObject({ lapsed: true, parries: true });
  next = 0.9;
  expect(weighs(1, 20)).toBe(true);
  expect(mind).toMatchObject({ lapsed: false, parries: false });
  expect(weighs(0, 10)).toBe(false);
  expect(mind).toMatchObject({ lapsed: true, parries: true });
});

describe('how near a blow could come', () => {
  it('goes by how long ago it knew the place of the one who strikes, whomever it attends to', () => {
    // Whether it fears the second one, whom it knew where he is as of so many ticks ago.
    const fears = (ago: number): boolean => {
      const view = knowing([
        { x: -9, z: 0 },
        { x: 0, z: 0 },
      ]);
      const [attended, striker] = view.others;
      const move = striker?.moves[0];
      if (!attended || !striker || !move) throw new Error('There are not two that can strike');
      Object.assign(move, { creep: 0.05 });
      view.tick = 100;
      view.foe = attended;
      view.seenAt = 99;
      attended.seenAt = 99;
      striker.seenAt = 100 - ago;
      const strikes = 100 + 6;
      // Just out of reach, had he not walked for more than the last 15 ticks before the blow.
      striker.known.place.z = dangerOf(view, strikes - 15, move, strikes) + 0.01;
      Object.assign(striker.known.facing, { x: 0, z: -1 });
      const mind = createMind(3);
      mind.foe = attended.id;
      const mark = mind.marks[striker.id];
      if (!mark) throw new Error('It keeps no mark of him');
      Object.assign(mark, {
        doing: move.id,
        phase: 'windup',
        since: strikes - move.windup,
      });
      return threatOf(view, mind) !== null;
    };

    expect(fears(5)).toBe(false);
    expect(fears(12)).toBe(true);
  });
});
