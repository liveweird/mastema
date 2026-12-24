// The leap of a skill: forward through its active phase, by the same slide as a step.
import { describe, expect, it } from 'vitest';

import { type Command, type Sim, step } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { block } from '../walks';
import {
  BASH,
  dodge,
  duel,
  fight,
  GOBLIN,
  LUNGE,
  move,
  ofKind,
  placed,
  play,
  run,
  use,
} from './fixtures';

const x = (sim: Sim, id = 0) => sim.characters[id]?.position.x ?? NaN;
const z = (sim: Sim, id = 0) => sim.characters[id]?.position.z ?? NaN;

const lunger = (world?: FakeWorld) => fight([placed({ stats: GOBLIN })], world);

describe('a lunge', () => {
  it('leaps 2 m forward, a sixth of it on each of its active ticks', () => {
    const sim = lunger();
    const at: number[] = [];

    for (let elapsed = 0; elapsed < 78; elapsed += 1) {
      step(sim, elapsed === 0 ? [use(0, LUNGE)] : []);
      at.push(x(sim));
    }

    at.forEach((each, elapsed) => {
      expect(each, `tick ${String(elapsed)}`).toBeCloseTo(
        (2 * Math.min(6, Math.max(0, elapsed - 35))) / 6,
        12,
      );
    });
    expect(z(sim)).toBe(0);
  });

  it('stops at a body and at a wall', () => {
    const met = duel(1.5, { stats: GOBLIN, skills: [LUNGE] });
    run(met, 60, use(0, LUNGE));
    expect(x(met)).toBeCloseTo(1.5 - 0.61, 9);
    expect(x(met, 1)).toBe(1.5);
    // Nor does it slide round one a little to the side, and come out behind.
    const aside = duel(1, { stats: GOBLIN, skills: [LUNGE] }, { z: 0.2 });
    run(aside, 60, use(0, LUNGE));
    expect(x(aside)).toBeLessThan(1);

    const walled = lunger(new FakeWorld([block(1, 1.05, -5, 5)]));
    run(walled, 60, use(0, LUNGE));
    expect(x(walled)).toBeCloseTo(1 - 0.31, 9);
  });

  it('strikes what it reaches on the way', () => {
    // A reach of 1.9 and a radius of 0.4: from 3.5 m the fourth leap brings it near enough.
    const sim = duel(3.5, {}, { skills: [LUNGE] });

    const events = play(sim, 60, { 2: [use(1, LUNGE)] });

    expect(ofKind(events, 'hit').map(({ tick }) => tick)).toEqual([41]);
  });

  it('is stopped with its skill', () => {
    const sim = duel(2, {}, { skills: [LUNGE] });

    // The bash hits on tick 39, the second active tick of the lunge, after two thirds of a metre.
    const events = play(sim, 60, { 2: [use(1, LUNGE)], 24: [use(0, BASH)] });

    expect(ofKind(events, 'staggered')).toEqual([
      expect.objectContaining({ character: 1, tick: 39 }),
    ]);
    expect(x(sim, 1)).toBeCloseTo(2 - 2 / 3, 12);
  });
});

describe('where a dodge and a step want the same room', () => {
  it.each([false, true])('the dodge has it first (the walker listed first: %s)', (walkerFirst) => {
    const warrior = placed({});
    const goblin = placed({ stats: GOBLIN, x: 1, facing: 180 });
    const sim = fight(walkerFirst ? [goblin, warrior] : [warrior, goblin]);
    const [mine, theirs] = walkerFirst ? [1, 0] : [0, 1];

    // 0.29 m lie between them, and each tick of a dodge takes a sixth of a metre.
    run(sim, 1, move(mine, 1, 0), dodge(mine), move(theirs, -1, 0));

    expect(x(sim, mine)).toBeCloseTo(3 / 18, 12);
    run(sim, 1);
    expect(x(sim, theirs) - x(sim, mine)).toBeCloseTo(0.71, 9);
    expect(x(sim, mine)).toBeGreaterThan(0.2);
  });
});

describe('where a leap and another move want the same room', () => {
  // The goblin stands 1 m away, and may come 0.29 m nearer. Its lunge leaps from tick 37.
  const onTheLeap = (commands: (id: number) => Command[], goblinFirst: boolean) => {
    const warrior = placed({});
    const goblin = placed({ stats: GOBLIN, skills: [LUNGE], x: 1, facing: 180 });
    const sim = fight(goblinFirst ? [goblin, warrior] : [warrior, goblin]);
    const [mine, theirs] = goblinFirst ? [1, 0] : [0, 1];
    play(sim, 37, { 1: [use(theirs, LUNGE)], 37: commands(mine) });
    return [x(sim, mine), x(sim, theirs)];
  };

  it.each<[string, (id: number) => Command[], number]>([
    ['a dodge', (id) => [move(id, 1, 0), dodge(id)], 3 / 18],
    ['a walker', (id) => [move(id, 1, 0)], 3 / 60],
  ])('%s has it first, whoever is listed first', (_what, commands, far) => {
    for (const goblinFirst of [false, true]) {
      const [warrior, goblin] = onTheLeap(commands, goblinFirst);

      expect(warrior).toBeCloseTo(far, 12);
      expect(goblin).toBeCloseTo(far + 0.71, 9);
    }
  });
});
