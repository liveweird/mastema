// What a brain does for itself: it dresses its wounds in peace, holds its ground, and whirls among
// several. And what another makes of one who is busy with himself.
import { describe, expect, it } from 'vitest';

import { createSim, describeCombat, type Option, type Sim, type SimEvent, step } from '../../src';
import { ofCharacter } from '../../src/characters';
import { give } from '../../src/effects';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import {
  aim,
  BANDAGE,
  BASH,
  CLEAVE,
  GOBLIN,
  move,
  placed,
  SMASH,
  STAB,
  use,
  WARRIOR,
  WHIRL,
} from '../combat/fixtures';
import { HOLD, WITH_EFFECTS } from '../effects/fixtures';
import { decisionOf, LIT, meeting, only, personalityOf, runFor, type Setting } from './scenes';

type Told = SimEvent & { readonly tick: number };

const HEALER = { ...WARRIOR, side: 'greenskins' as const };
const CARING = [CLEAVE, BASH, SMASH, WHIRL, HOLD, BANDAGE];

/** One who can do all that the Warrior can, at the origin, and a Warrior whom the test drives. */
function alone(x: number, weights: readonly Option[], setting: Setting = {}) {
  const { sim, goblin, warrior } = meeting({
    rules: WITH_EFFECTS,
    personality: personalityOf({ weights: only(...weights), keepDistance: 2.6, lapses: 0 }),
    goblin: { stats: HEALER, skills: CARING },
    warrior: { x },
    ...setting,
  });
  return { sim, it: goblin, foe: warrior };
}

function lay(sim: Sim, id: number, effect: string): void {
  const running = sim as RunningSim;
  give(running, WITH_EFFECTS, ofCharacter(running.characters, id), effect, id);
}

/** Runs so many ticks and gives all that happened. */
function watch(
  sim: Sim,
  ticks: number,
  orders?: Parameters<typeof runFor>[2],
  each?: (sim: Sim) => void,
): Told[] {
  const events: Told[] = [];
  runFor(sim, ticks, orders, () => {
    each?.(sim);
    for (const event of sim.events) events.push({ ...event, tick: sim.tick });
  });
  return events;
}

/** What the first of them has in mind, to change it. */
function mindIn(sim: Sim) {
  const { mind } = ofCharacter((sim as RunningSim).brains, 0);
  if (!mind) throw new Error('It has no mind');
  return mind;
}

const bandagesOf = (sim: Sim, id: number) => describeCombat(sim, id).supplies.bandages;
const setEnergy = (sim: Sim, id: number, energy: number): void => {
  ofCharacter((sim as RunningSim).combat, id).energy = energy;
};

describe('its wounds', () => {
  it('it dresses while the enemy is far away, and only when it has some', () => {
    const { sim, it } = alone(9, ['treat', 'circle']);
    watch(sim, 120);
    expect(decisionOf(sim, it).scores.treat).toEqual({ score: 0, why: 'it has no wound' });

    lay(sim, it, 'leg-wound');
    const events = watch(sim, 200);

    expect(events.filter(({ kind }) => kind === 'interrupted')).toEqual([]);
    expect(events.some(({ kind }) => kind === 'relieved')).toBe(true);
    expect(bandagesOf(sim, it)).toBe(2);
  });

  it('it leaves alone while the enemy is near, with a weight of 0, and with no bandage', () => {
    const near = alone(4, ['treat', 'circle']);
    lay(near.sim, near.it, 'leg-wound');
    watch(near.sim, 60);
    expect(decisionOf(near.sim, near.it).stage).toBe('alerted');
    expect(decisionOf(near.sim, near.it).scores.treat.why).toBe('the enemy is too near');

    const unwilling = alone(9, ['circle']);
    watch(unwilling.sim, 60);
    lay(unwilling.sim, unwilling.it, 'leg-wound');
    watch(unwilling.sim, 250);
    expect(bandagesOf(unwilling.sim, unwilling.it)).toBe(3);

    const empty = alone(9, ['treat', 'circle'], {
      goblin: { stats: { ...HEALER, supplies: { ammunition: [], bandages: 0 } }, skills: CARING },
    });
    lay(empty.sim, empty.it, 'leg-wound');
    watch(empty.sim, 60);
    expect(decisionOf(empty.sim, empty.it).scores.treat.why).toBe('it has no bandage');
  });

  it('it stops dressing when the enemy comes, and spends nothing', () => {
    const { sim, it, foe } = alone(9, ['treat', 'circle', 'retreat']);
    lay(sim, it, 'leg-wound');
    watch(sim, 60);
    expect(describeCombat(sim, it).action).toBe('channel');

    const events = watch(sim, 100, (tick) =>
      tick === 61 ? [aim(foe, 0, 0), { ...move(foe, -1, 0), pace: 'run' } as const] : [],
    );

    expect(events.find(({ kind }) => kind === 'interrupted')).toMatchObject({ by: null });
    expect(bandagesOf(sim, it)).toBe(3);
  });

  it('it dresses at its post, when it knows of nobody', () => {
    const { sim, it } = alone(60, ['circle', 'treat']);
    lay(sim, it, 'leg-wound');

    watch(sim, 200);

    expect(decisionOf(sim, it).stage).toBe('unaware');
    expect(bandagesOf(sim, it)).toBe(2);
  });
});

describe('Hold Ground', () => {
  /** He strikes a Smash at it once it is alerted, and it has so much energy then. */
  const smashed = (energy: number) => {
    const scene = alone(2.6, ['buff', 'block', 'dodge']);
    const { sim, it, foe } = scene;
    while (decisionOf(sim, it).stage !== 'alerted') runFor(sim, 1);
    setEnergy(sim, it, energy);
    const start = sim.tick + 1;
    const events = watch(sim, 80, (tick) =>
      tick === start ? [aim(foe, 0, 0), use(foe, SMASH)] : [],
    );
    return { ...scene, events };
  };

  it('is for a blow that it can neither block nor dodge', () => {
    const { events, it, sim } = smashed(22);

    expect(events.find((event) => event.kind === 'afflicted')).toMatchObject({
      character: it,
      effect: 'hold-ground',
    });
    expect(events.find((event) => event.kind === 'hit')).toMatchObject({ character: it });
    expect(events.some((event) => event.kind === 'staggered')).toBe(false);
    expect(decisionOf(sim, it).scores.buff.why).toBe('it still lasts');
  });

  it('is not for one that it can dodge', () => {
    const { events } = smashed(40);

    expect(events.some((event) => event.kind === 'afflicted')).toBe(false);
    expect(events.some((event) => event.kind === 'dodged')).toBe(true);
  });

  it('keeps it from asking for a dodge', () => {
    const { sim, it, foe } = alone(2.6, ['dodge', 'block']);
    while (decisionOf(sim, it).stage !== 'alerted') runFor(sim, 1);
    lay(sim, it, 'hold-ground');
    const start = sim.tick + 1;

    const events = watch(sim, 40, (tick) =>
      tick === start ? [aim(foe, 0, 0), use(foe, SMASH)] : [],
    );

    expect(decisionOf(sim, it).scores.dodge.why).toBe('it holds its ground');
    expect(events.some(({ kind }) => kind === 'refused' || kind === 'dodged')).toBe(false);
  });
});

describe('among several', () => {
  /** It at the origin, and goblins who only stand there, at so many degrees round and 1.8 m away. */
  const amid = (
    degrees: readonly number[],
    weights: readonly Option[],
    each?: (sim: Sim) => void,
    overrides: Parameters<typeof personalityOf>[0] = {},
  ) => {
    const personality = personalityOf({
      ...overrides,
      weights: only(...weights),
      keepDistance: 1.8,
      reaction: 0.1,
      lapses: 0,
    });
    const sim = createSim({
      seed: 3,
      world: new FakeWorld([]),
      lights: LIT,
      rules: WITH_EFFECTS,
      characters: [
        { ...placed({ stats: WARRIOR, skills: CARING, control: 'brain' }), personality },
        ...degrees.map((degree) => {
          const way = (degree * Math.PI) / 180;
          return placed({
            stats: { ...GOBLIN, health: 1000 },
            x: 1.8 * Math.cos(way),
            z: 1.8 * Math.sin(way),
            facing: degree + 180,
          });
        }),
      ],
    });
    // It sees only what is ahead of it, and those behind once it is told of them.
    return { sim, events: watch(sim, 400, undefined, each) };
  };
  const usesOf = (events: readonly Told[]) =>
    events.flatMap((event) => (event.kind === 'skillStarted' ? [event.skill] : []));

  it('it whirls among two, stands still for it and strikes both each time', () => {
    const { events } = amid([-40, 40], ['heavyAttack']);

    const first = usesOf(events)[0];
    expect(first).toBe('whirlwind');
    expect(events.filter(({ kind }) => kind === 'interrupted')).toEqual([]);
    const hits = events.filter((event) => event.kind === 'hit' && event.skill === 'whirlwind');
    expect(hits).toHaveLength(8);
  });

  it('it does not whirl for one', () => {
    const { events } = amid([0], ['heavyAttack']);

    expect(usesOf(events)).toContain('overhead-smash');
    expect(usesOf(events)).not.toContain('whirlwind');
  });

  it('it does not walk out of its own whirl, whatever it chooses in the windup', () => {
    const { events } = amid([-40, 40], ['heavyAttack'], (sim) => {
      // As if a blow had made it choose again, before it is committed.
      if (describeCombat(sim, 0).action === 'attack') mindIn(sim).option = 'circle';
    });

    expect(usesOf(events)[0]).toBe('whirlwind');
    expect(events.filter(({ kind }) => kind === 'interrupted')).toEqual([]);
  });

  it('a whirl that meets nobody is a failure, once it is over', () => {
    const foiled: number[] = [];
    let over = 0;
    const { sim } = amid(
      [-40, 40],
      ['heavyAttack'],
      (now) => {
        const { action } = describeCombat(now, 0);
        if (action === 'channel') {
          over = now.tick;
          // They step out of it at once, and it does not think again before it is over.
          for (const { id, position } of (now as RunningSim).characters) {
            if (id > 0 && Math.abs(position.x) < 2) position.x *= 3;
          }
        }
        if (mindIn(now).foiled > 0) foiled.push(now.tick);
      },
      { decideEvery: 5 },
    );

    expect(sim.tick).toBeGreaterThan(over);
    expect(over).toBeGreaterThan(0);
    expect(foiled[0]).toBe(over + 2);
  });

  it('it holds its ground first, when it can pay for both', () => {
    const { events } = amid([-40, 40], ['heavyAttack', 'buff']);

    expect(usesOf(events).slice(0, 2)).toEqual(['hold-ground', 'whirlwind']);
  });
});

it('one who dresses his wounds is an opening', () => {
  const { sim, goblin, warrior } = meeting({
    rules: WITH_EFFECTS,
    personality: personalityOf({ weights: only('attack') }),
    goblin: { skills: [STAB] },
    warrior: { skills: [BANDAGE], x: 2 },
  });
  // It learns of the bandage before it can strike, or its blow is already on the way.
  const { readyAt } = ofCharacter((sim as RunningSim).combat, goblin);
  readyAt.fill(Infinity);
  while (decisionOf(sim, goblin).stage !== 'alerted') runFor(sim, 1);
  readyAt.fill(sim.tick + 20);
  lay(sim, warrior, 'leg-wound');
  step(sim, [use(warrior, BANDAGE)]);
  const why: string[] = [];
  runFor(sim, 60, undefined, () => {
    why.push(decisionOf(sim, goblin).why);
  });

  expect(why).toContain('the enemy is busy with himself');
  expect(describeCombat(sim, warrior).supplies.bandages).toBe(3);
});
