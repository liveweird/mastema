// Where combat and the senses meet: a hit is felt, what one does is seen, and a target skill goes
// only for one that is noticed.
import { describe, expect, it } from 'vitest';

import { describeSenses, refusalOf, type Sim, step } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { block } from '../walks';
import {
  BASH,
  CLEAVE,
  dodge,
  duel,
  fight,
  GOBLIN,
  guard,
  ofKind,
  placed,
  run,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

/** A goblin that neither sees nor hears. */
const NUMB = {
  ...GOBLIN,
  hearing: 0,
  sight: { cone: 0, lit: 0, dark: 0, around: 0, flame: 0, readsLate: 0 },
};

const knows = (sim: Sim, observer: number, other: number) =>
  describeSenses(sim, observer).others[other];

describe('a hit', () => {
  it('alerts the one who is hit at once, and tells it from where', () => {
    const sim = duel(1.5, {}, { stats: NUMB });
    run(sim, 27, use(0, CLEAVE));
    expect(knows(sim, 1, 0)?.stage).toBe('unaware');

    step(sim);

    expect(ofKind(sim.events, 'noticed').filter(({ character }) => character === 1)).toEqual([
      { kind: 'noticed', character: 1, other: 0, stage: 'alerted' },
    ]);
    expect(knows(sim, 1, 0)).toMatchObject({
      stage: 'alerted',
      sense: 'hit',
      place: { x: 0, y: 0, z: 0 },
    });
  });

  it('tells nothing to one it kills', () => {
    const sim = duel(1.5, {}, { stats: { ...NUMB, health: 1 } });
    run(sim, 27, use(0, CLEAVE));

    step(sim);

    expect(ofKind(sim.events, 'noticed').filter(({ character }) => character === 1)).toEqual([]);
    expect(knows(sim, 1, 0)?.stage).toBe('unaware');
  });
});

describe('one who is seen', () => {
  const doing = (sim: Sim) => {
    const known = knows(sim, 1, 0);
    return [known?.action, known?.phase];
  };

  it('is known by its skill and the part of it, and then by nothing', () => {
    const sim = duel(9, {}, {});
    // Within the 2 m seen all round, so that no light is needed.
    const near = duel(1.5, {}, { stats: { ...GOBLIN, health: 999 } });
    expect(doing(sim)).toEqual(['none', 'none']);

    const seen: unknown[] = [];
    for (let tick = 0; tick < 58; tick += 1) {
      step(near, tick === 0 ? [use(0, CLEAVE)] : []);
      seen.push(doing(near).join(' '));
    }

    expect(seen).toEqual([
      ...Array<string>(27).fill('cleave windup'),
      ...Array<string>(6).fill('cleave active'),
      ...Array<string>(24).fill('cleave recovery'),
      'none none',
    ]);
  });

  it('is known to feint and to be staggered', () => {
    const sim = duel(1.5);
    run(sim, 3, use(0, CLEAVE));
    run(sim, 1, guard(0));
    expect(doing(sim)).toEqual(['feint', 'none']);

    run(sim, 9, guard(0, false));
    run(sim, 25, use(1, STAB));
    expect(doing(sim)).toEqual(['stagger', 'none']);
  });
});

describe('a guard and a dodge', () => {
  it('are seen, and a block is heard', () => {
    // Within the 2 m seen all round, so that no light is needed.
    const sim = duel(1.5);
    const doing = () => {
      const known = knows(sim, 1, 0);
      return `${known?.action ?? ''} ${known?.phase ?? ''}`;
    };
    const seen: string[] = [];
    for (let tick = 0; tick < 13; tick += 1) {
      step(sim, tick < 2 ? [guard(0, tick === 0)] : []);
      seen.push(doing());
    }
    expect(seen).toEqual([...Array<string>(12).fill('guard none'), 'none none']);

    seen.length = 0;
    for (let tick = 0; tick < 28; tick += 1) {
      step(sim, tick === 0 ? [dodge(0)] : []);
      seen.push(doing());
    }
    expect(seen).toEqual([
      ...Array<string>(18).fill('dodge active'),
      ...Array<string>(9).fill('dodge recovery'),
      'none none',
    ]);
  });

  it('tell one who blocks, though it neither sees nor hears, who struck', () => {
    const numb = { ...WARRIOR, hearing: 0, sight: NUMB.sight };
    const sim = duel(1.5, { stats: numb });
    run(sim, 1, guard(0));

    const events = run(sim, 25, use(1, STAB));

    expect(ofKind(events, 'blocked')).toHaveLength(1);
    expect(knows(sim, 0, 1)).toMatchObject({ stage: 'alerted', sense: 'hit' });
    expect(sim.characters.map(({ noise }) => noise)).toEqual([20, 20]);
  });
});

describe('a target skill', () => {
  it('goes only for one that is noticed', () => {
    // A wall between them, and both silent.
    const world = new FakeWorld([block(0.7, 0.9, -5, 5)]);
    const sim = fight([placed({}), placed({ stats: GOBLIN, x: 1.6, facing: 180 })], world);
    step(sim);
    expect(refusalOf(sim, 0, BASH.id)).toBe('target');

    // The goblin makes a noise, and is heard.
    run(sim, 1, use(1, STAB));

    expect(refusalOf(sim, 0, BASH.id)).toBeNull();
  });
});
