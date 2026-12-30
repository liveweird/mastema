// What a brain does with a bow, and what it does about the bow of another.
import { describe, expect, it } from 'vitest';

import {
  arrowsOf,
  createSim,
  type IWorldQuery,
  type LightPlacement,
  type Sim,
  type SimEvent,
} from '../../src';
import { threatOf } from '../../src/brain/mind';
import { canStepAside } from '../../src/brain/shots';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import {
  aim,
  GOBLIN,
  move,
  ofKind,
  placed,
  type Placed,
  STAB,
  use,
  WARRIOR,
} from '../combat/fixtures';
import { AIMED, ARCHER, ARCHERY, arrowsIn, QUICK, SCATTERED, SHOT } from '../projectiles/fixtures';
import { decisionOf, LIT, mindOf, personalityOf, runFor, viewOf } from './scenes';

type Told = SimEvent & { readonly tick: number };

/** The weights of content/personalities/goblin-archer.json. */
const BOWMAN = personalityOf({
  weights: {
    approach: 0.6,
    circle: 0.8,
    retreat: 1.4,
    attack: 1.2,
    heavyAttack: 0,
    interrupt: 0,
    feint: 0.3,
    block: 0.4,
    dodge: 1,
    fetch: 1,
  },
  decideEvery: 0.15,
  parryShare: 0,
  lapses: 0,
  courage: 0.3,
  keepDistance: 9,
});
const STURDY = { ...WARRIOR, health: 10_000 };

interface Cast {
  /** Everyone, the archer first. Whoever has no personality is driven by the test. */
  readonly others: readonly Placed[];
  readonly archer?: Placed;
  readonly world?: IWorldQuery;
  readonly lights?: readonly LightPlacement[];
  readonly rules?: typeof ARCHERY;
  readonly seed?: number;
}

/** An archer at the origin that thinks, and others whom the test drives. */
function scene({
  others,
  archer = {},
  world = new FakeWorld([]),
  lights = LIT,
  rules = ARCHERY,
  seed = 1,
}: Cast): Sim {
  const it = placed({ stats: ARCHER, skills: [SHOT, STAB], control: 'brain', ...archer });
  return createSim({
    seed,
    world,
    lights,
    rules,
    characters: [{ ...it, personality: BOWMAN }, ...others.map(placed)],
  });
}

function watch(
  sim: Sim,
  ticks: number,
  orders?: Parameters<typeof runFor>[2],
  each?: () => void,
): Told[] {
  const events: Told[] = [];
  runFor(sim, ticks, orders, () => {
    each?.();
    for (const event of sim.events) events.push({ ...event, tick: sim.tick });
  });
  return events;
}

const away = ({ characters: [a, b] }: Sim): number =>
  a && b ? Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) : NaN;

/** Lays an arrow of the archer's on the floor and takes the rest away. */
function spend(sim: Sim, ...left: { x: number; z: number }[]): void {
  for (const [index, arrow] of arrowsIn(sim).entries()) {
    const place = left[index];
    Object.assign(arrow, { state: place ? 'lying' : 'broken', owner: -1 });
    if (place) Object.assign(arrow.position, { ...place, y: 0.02 });
  }
}

describe('an archer', () => {
  it('shoots from where it stands far away, time after time', () => {
    const sim = scene({ others: [{ stats: STURDY, x: 9, facing: 180 }] });

    const events = watch(sim, 1200);

    expect(ofKind(events, 'loosed').length).toBeGreaterThan(4);
    expect(ofKind(events, 'hit').length).toBeGreaterThan(4);
    expect(away(sim)).toBeGreaterThan(7);
  });

  it('backs off when its enemy comes within 5 m, and does not draw then', () => {
    const sim = scene({ others: [{ stats: STURDY, x: 4, facing: 180 }] });

    const near: number[] = [];
    const events = watch(sim, 90, undefined, () => {
      if (away(sim) < 5) near.push(sim.tick);
    });

    expect(away(sim)).toBeGreaterThan(5);
    // It takes 54 ticks to draw.
    for (const { tick } of ofKind(events, 'loosed')) expect(near).not.toContain(tick - 54);
  });

  it('shoots at one in the dark as soon as it sees him, and does not back out of sight', () => {
    // It sees 6 m without light.
    const sim = scene({ others: [{ stats: STURDY, x: 5.7, facing: 180 }], lights: [] });
    const options = new Map<string, number>();

    const events = watch(sim, 900, undefined, () => {
      const { option } = decisionOf(sim, 0);
      options.set(option, (options.get(option) ?? 0) + 1);
    });

    expect(ofKind(events, 'loosed').length).toBeGreaterThan(3);
    expect(options.get('approach') ?? 0).toBeLessThan(100);
  });

  it('never draws while its enemy follows it nearer than 5 m', () => {
    for (let seed = 1; seed <= 5; seed += 1) {
      const sim = scene({ others: [{ stats: STURDY, x: 4, facing: 180 }], seed });
      const drew: number[] = [];
      let before = '';
      // He keeps at 4 m, whatever it does. It knows only where he was one reaction ago.
      watch(
        sim,
        600,
        () => {
          const [it, him] = (sim as RunningSim).characters;
          if (it && him) Object.assign(him.position, { x: it.position.x + 4, z: it.position.z });
          return it ? [aim(1, it.position.x, it.position.z)] : [];
        },
        () => {
          const { action = '' } = (sim as RunningSim).combat[0] ?? {};
          if (action === 'attack' && before !== 'attack') drew.push(sim.tick);
          before = action;
        },
      );
      expect(drew).toEqual([]);
    }
  });

  it('counts no shot as a failure, whatever became of it', () => {
    const sim = scene({ others: [{ stats: STURDY, x: 9, facing: 180 }] });
    const foiled = new Set<number>();

    const events = watch(sim, 900, undefined, () => foiled.add(mindOf(sim, 0).foiled));

    expect(ofKind(events, 'loosed').length).toBeGreaterThan(3);
    expect([...foiled]).toEqual([0]);
  });

  it('takes its blade to one who has it in a corner', () => {
    const wall = (x: number, z: number, sizeX: number, sizeZ: number) => ({
      centre: { x, y: 1.5, z },
      size: { x: sizeX, y: 3, z: sizeZ },
    });
    const sim = scene({
      others: [{ stats: STURDY, x: 1.3, facing: 180 }],
      world: new FakeWorld([wall(-0.8, 0, 0.5, 4), wall(0, 0.8, 6, 0.5), wall(0, -0.8, 6, 0.5)]),
    });

    const events = watch(sim, 900, () => [move(1, -1, 0), aim(1, -10, 0)]);

    expect(ofKind(events, 'hit').filter(({ skill }) => skill === STAB.id)).not.toEqual([]);
  });

  it('looses its hard shot whenever that is ready, and the other in between', () => {
    const sim = scene({
      others: [{ stats: STURDY, x: 9, facing: 180 }],
      archer: { skills: [QUICK, AIMED, STAB] },
    });

    const loosed = ofKind(watch(sim, 600), 'loosed').map(({ skill }) => skill);

    expect(loosed.slice(0, 2)).toEqual([AIMED.id, QUICK.id]);
    expect(loosed.filter((skill) => skill === AIMED.id).length).toBeGreaterThan(1);
  });

  it('never looses through an ally it sees, and does once that one is out of the way', () => {
    const friend: Placed = { stats: { ...GOBLIN, health: 1000 }, x: 4, z: 0, facing: 0 };
    let shots = 0;
    for (let seed = 1; seed <= 20; seed += 1) {
      const sim = scene({
        others: [{ stats: STURDY, x: 9, facing: 180 }, friend],
        seed,
        archer: { skills: [SCATTERED, STAB] },
      });
      const events = watch(sim, 900);

      expect(ofKind(events, 'hit').filter(({ character }) => character === 2)).toEqual([]);
      // Nor does it begin one that it has to drop.
      expect(ofKind(events, 'feinted').length).toBeLessThan(2);
      shots += ofKind(events, 'loosed').length;
    }
    // It walks round until the line is free.
    expect(shots).toBeGreaterThan(20);
  });

  it('lets the bow down for one who walks into its line while it still can', () => {
    const friend: Placed = { stats: { ...GOBLIN, health: 1000 }, x: 4, z: 3, facing: 0 };
    let drew = 0;
    const sim = scene({ others: [{ stats: STURDY, x: 9, facing: 180 }, friend] });
    const events = watch(sim, 300, () => {
      if (drew === 0) {
        const { action, skill } = (sim as RunningSim).combat[0] ?? {};
        if (action !== 'attack' || skill !== 0) return [];
        drew = sim.tick;
        const [, , one] = (sim as RunningSim).characters;
        if (one) one.position.z = 0;
      }
      return [];
    });

    expect(drew).toBeGreaterThan(0);
    expect(ofKind(events, 'loosed').filter(({ tick }) => tick < drew + 60)).toEqual([]);
  });

  it('with an empty quiver fetches an arrow that it sees, and shoots it', () => {
    const sim = scene({ others: [{ stats: STURDY, x: 11, facing: 180 }] });
    runFor(sim, 2);
    spend(sim, { x: 3, z: 2 });
    const options = new Set<string>();

    const events = watch(sim, 600, undefined, () => options.add(decisionOf(sim, 0).option));

    expect(options).toContain('fetch');
    expect(ofKind(events, 'took')).toMatchObject([{ character: 0, item: 'arrow' }]);
    // It asks once and gets it, and does not ask again when it has it.
    expect(ofKind(events, 'refused')).toEqual([]);
    expect(ofKind(events, 'loosed')).toHaveLength(1);
  });

  it('fetches none that it does not see', () => {
    // It lies behind a wall.
    const wall = { centre: { x: 0, y: 1.5, z: 3 }, size: { x: 30, y: 3, z: 0.4 } };
    const sim = scene({
      others: [{ stats: STURDY, x: 9, facing: 180 }],
      world: new FakeWorld([wall]),
    });
    runFor(sim, 2);
    spend(sim, { x: 3, z: 4 });
    const options = new Set<string>();

    watch(sim, 300, undefined, () => options.add(decisionOf(sim, 0).option));

    expect(options).not.toContain('fetch');
    expect(arrowsOf(sim, 0)).toBe(0);
  });

  it('goes for the nearest that it sees, and remembers it when it looks away', () => {
    const sim = scene({ others: [{ stats: STURDY, x: 9, facing: 180 }] });
    runFor(sim, 2);
    spend(sim, { x: 5, z: -4 }, { x: 3, z: 2 }, { x: 5, z: 4 });
    runFor(sim, 2);
    expect(mindOf(sim, 0).quarry).toMatchObject({ known: true, x: 3, z: 2 });

    // Now it faces the other way.
    const [it] = (sim as RunningSim).characters;
    if (it) Object.assign(it.facing, { x: -1, z: 0 });
    runFor(sim, 1);
    expect(viewOf(sim, 0).arrow.seen).toBe(false);
    expect(mindOf(sim, 0).quarry).toMatchObject({ known: true, x: 3, z: 2 });
  });

  it('leaves an arrow alone that lies at the feet of its enemy, and comes with its knife', () => {
    const sim = scene({ others: [{ stats: STURDY, x: 9, facing: 180 }] });
    runFor(sim, 2);
    spend(sim, { x: 9, z: 0.5 });
    const whys = new Set<string>();

    const events = watch(sim, 560, undefined, () => whys.add(decisionOf(sim, 0).scores.fetch.why));

    expect(whys).toContain('the enemy is too near to the arrow');
    expect(ofKind(events, 'hit').filter(({ skill }) => skill === STAB.id)).not.toEqual([]);
  });

  it('gives up an arrow that it cannot get at', () => {
    // In the middle of a low box, 1.5 m from its edge.
    const tomb = { centre: { x: 4, y: 0.4, z: 5 }, size: { x: 3.6, y: 0.8, z: 3.6 } };
    const sim = scene({
      others: [{ stats: STURDY, x: 11, z: -2, facing: 180 }],
      world: new FakeWorld([tomb]),
    });
    runFor(sim, 2);
    spend(sim, { x: 4, z: 5 });
    for (const arrow of arrowsIn(sim))
      if (arrow.state === 'lying') Object.assign(arrow.position, { y: 0.82 });
    let fetching = 0;

    const events = watch(sim, 1200, undefined, () => {
      if (decisionOf(sim, 0).option === 'fetch') fetching += 1;
    });

    expect(fetching).toBeGreaterThan(100);
    expect(fetching).toBeLessThan(700);
    expect(ofKind(events, 'hit').filter(({ skill }) => skill === STAB.id)).not.toEqual([]);
  });

  it('shoots though a friend stands behind its enemy', () => {
    const friend: Placed = { stats: { ...GOBLIN, health: 1000 }, x: 10.5, facing: 180 };
    const sim = scene({ others: [{ stats: STURDY, x: 9, facing: 180 }, friend] });
    let first = '';
    watch(sim, 300, undefined, () => {
      first ||= decisionOf(sim, 0).scores.attack.why === 'a friend is in the way' ? 'held' : '';
    });

    expect(first).toBe('');
  });

  it('draws its knife when it has no arrow and knows of none', () => {
    const sim = scene({ others: [{ stats: STURDY, x: 9, facing: 180 }] });
    runFor(sim, 2);
    spend(sim);

    const events = watch(sim, 900);

    expect(ofKind(events, 'loosed')).toEqual([]);
    expect(ofKind(events, 'hit').filter(({ skill }) => skill === STAB.id)).not.toEqual([]);
  });
});

describe('one who is shot at', () => {
  /** A Warrior that thinks, at the origin, and an archer whom the test drives, `far` metres off. */
  const target = (
    weights: Parameters<typeof personalityOf>[0],
    far = 8,
    facing = 180,
    looks = 0,
  ) => {
    const him = placed({
      stats: { ...STURDY, side: 'greenskins' },
      skills: [STAB],
      control: 'brain',
      facing: looks,
    });
    const bow = placed({
      stats: { ...ARCHER, side: 'adventurers' },
      skills: [SHOT],
      x: far,
      facing,
    });
    return createSim({
      seed: 1,
      world: new FakeWorld([]),
      lights: LIT,
      rules: ARCHERY,
      characters: [
        { ...him, personality: personalityOf({ lapses: 0, parryShare: 0, ...weights }) },
        bow,
      ],
    });
  };
  const none = {
    approach: 0,
    circle: 0,
    retreat: 0,
    attack: 0,
    heavyAttack: 0,
    interrupt: 0,
    feint: 0,
    block: 0,
    dodge: 0,
  };
  /** It shoots at where the other stands at the moment, every 2 seconds and a half. */
  const shoots = (sim: Sim) => (tick: number) => {
    const { x, z } = sim.characters[0]?.position ?? { x: 0, z: 0 };
    return [aim(1, x, z), ...(tick % 150 === 30 ? [use(1, SHOT)] : [])];
  };

  it.each([
    ['block', 'blocked'],
    ['dodge', 'dodged'],
  ] as const)('can %s an arrow by its time of flight', (option, kind) => {
    const sim = target({ weights: { ...none, [option]: 1 } });

    const events = watch(sim, 900, shoots(sim));

    expect(ofKind(events, 'loosed')).toHaveLength(6);
    expect(ofKind(events, 'hit').length).toBeLessThan(2);
    expect(ofKind(events, kind).length).toBeGreaterThan(3);
  });

  it('can step out of the line, once the archer no longer turns', () => {
    const sim = target({ weights: { ...none, circle: 1 }, keepDistance: 8 });

    const whys = new Set<string>();
    const events = watch(sim, 900, shoots(sim), () => whys.add(decisionOf(sim, 0).why));

    expect(ofKind(events, 'loosed')).toHaveLength(6);
    expect(ofKind(events, 'hit').length).toBeLessThan(2);
    expect(whys).toContain('it can step out of the line');
  });

  it('minds none that is committed to go past it', () => {
    const sim = target({ weights: { ...none, block: 1 } });
    const threats = new Map<number, boolean>();
    // It shoots at a place 3 m beside him.
    watch(
      sim,
      100,
      (tick) => [aim(1, 0, 3), ...(tick === 30 ? [use(1, SHOT)] : [])],
      () => threats.set(sim.tick, threatOf(viewOf(sim, 0), mindOf(sim, 0)) !== null),
    );
    const { commit } = viewOf(sim, 0).others[0]?.moves[0] ?? { commit: NaN };

    // It learns of all that 12 ticks late.
    expect(threats.get(30 + 12 + 5)).toBe(true);
    expect(threats.get(30 + 12 + commit + 1)).toBe(false);
  });

  it('comes on all the same: to stay away is no way out of a shot', () => {
    const sim = target({ weights: { ...none, approach: 1 }, keepDistance: 2 }, 12);

    const whys = new Set<string>();
    // Every shot goes 3 m past him.
    const beside = (tick: number) => [
      aim(1, sim.characters[0]?.position.x ?? 0, 3),
      ...shoots(sim)(tick).slice(1),
    ];
    watch(sim, 900, beside, () => whys.add(decisionOf(sim, 0).scores.approach.why));

    expect(away(sim)).toBeLessThan(3);
    expect(whys).not.toContain('it would step into a blow');
  });

  it('answers none that is loosed out of its sight', () => {
    // His back is to the archer from the start.
    const sim = target({ weights: { ...none, block: 1 } }, 8, 180, 180);
    const events = watch(sim, 180, shoots(sim));

    expect(ofKind(events, 'blocked')).toEqual([]);
    expect(ofKind(events, 'hit')).toMatchObject([{ rear: true }]);
  });

  it('steps aside only from the one whom it fights, for it circles that one', () => {
    const sim = target({ weights: none });
    watch(sim, 50, (tick) => [aim(1, 0, 0), ...(tick === 30 ? [use(1, SHOT)] : [])]);
    const view = viewOf(sim, 0);
    threatOf(view, mindOf(sim, 0));

    expect(canStepAside(view)).toBe(true);
    const [archer] = view.others;
    if (!archer) throw new Error('There is no archer');
    expect(canStepAside({ ...view, foe: { ...archer } })).toBe(false);
  });
});
