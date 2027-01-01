// What a brain does about the fires that its character has seen: it keeps out of them and of all that
// stands by them, comes to look as near as they let it, waits before one that bars its way and leaps
// into none. docs/design/ai.md says the same in words.
import { describe, expect, it } from 'vitest';

import { arrowsOf, type BurnablePlacement, createSim, type Point, type Sim, step } from '../../src';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { barrel, BODY_FIRE, boxOf, FIRE, FLOOR, kindle, pyre, SCORCHING } from '../combat/fire';
import { GOBLIN, placed, STAB, WARRIOR } from '../combat/fixtures';
import { ARCHER, ARCHERY, SHOT } from '../projectiles/fixtures';
import {
  decisionOf,
  LIT,
  meeting,
  mindOf,
  only,
  ordersOf,
  personalityOf,
  type Setting,
  tell,
  viewOf,
} from './scenes';

/** The ticks of the reaction of a goblin here. */
const REACTION = 12;
/** How far from its flame the fire of a barrel reaches, in metres. */
const REACH = 0.9;
const KEEPS = 'a fire keeps it from him';
const LEAP = 'its leap would carry it into a fire';

const lasting = (x: number, z: number, seconds: number): BurnablePlacement =>
  barrel(x, z, 0, { lasts: seconds });

interface Scene extends Setting {
  readonly things?: readonly BurnablePlacement[];
  readonly walls?: readonly Box[];
  /** Whether the things are in the way; they are unless this says not. */
  readonly solid?: boolean;
}

/** A goblin that thinks, and a Warrior who does nothing. */
function scene({ things = [], walls = [], solid = true, goblin, ...setting }: Scene = {}) {
  const boxes = [FLOOR, ...walls, ...(solid ? things.map(boxOf) : [])];
  const made = meeting({
    rules: SCORCHING,
    world: new FakeWorld(boxes),
    boxes,
    lights: LIT,
    goblin: { stats: { ...GOBLIN, health: 500 }, ...goblin },
    burnables: things,
    ...setting,
  });
  return { sim: made.sim as RunningSim, goblin: made.goblin, warrior: made.warrior };
}

const positionOf = (sim: Sim, id: number): Point => sim.characters[id]?.position ?? expect.fail();
const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);
const actionOf = (sim: RunningSim, id: number) => sim.combat[id]?.action;
const known = (sim: RunningSim, id: number): number =>
  sim.flames?.known[id]?.filter(({ seenAt }) => seenAt > 0).length ?? 0;

/** Across the floor at z = 3. */
const WALL: Box = { centre: { x: 0, y: 2, z: 3 }, size: { x: 16, y: 4, z: 0.5 } };

describe('a brain and a fire that it has not seen', () => {
  it('orders the same, every command of it', () => {
    const behind = lasting(0, 6, 8);
    const [dark, lit] = [false, true].map((alight) => {
      const { sim, goblin } = scene({
        things: [behind],
        walls: [WALL],
        goblin: { facing: 0 },
        warrior: { x: 5, facing: 180 },
      });
      if (alight) kindle(sim);
      const orders = Array.from({ length: 400 }, () => {
        step(sim);
        return ordersOf(sim);
      });
      expect(known(sim, goblin)).toBe(0);
      return orders;
    });

    expect(lit).toEqual(dark);
    expect(dark?.flat().length).toBeGreaterThan(20);
  });
});

describe('a brain and a fire that it has seen', () => {
  const BEYOND: Point = { x: -3, y: 0, z: 0 };

  it('changes nothing until one reaction after it first saw it', () => {
    const [dark, lit] = [false, true].map((alight) => {
      // Nothing solid stands there: only what it knows of the fire can turn it off its way.
      const { sim, goblin } = scene({
        things: [lasting(0, 0, 8)],
        solid: false,
        goblin: { x: 2.5, facing: 180 },
        warrior: { x: -15, z: 12 },
      });
      if (alight) kindle(sim, 0, goblin);
      let since = 0;
      const way = Array.from({ length: 40 }, () => {
        tell(sim, 'searching', BEYOND);
        step(sim);
        since ||= sim.flames?.known[goblin]?.[0]?.since ?? 0;
        return { tick: sim.tick, ...positionOf(sim, goblin) };
      });
      return { way, since };
    });
    const differs = lit?.way.find(({ x, z }, at) => x !== dark?.way[at]?.x || z !== dark.way[at].z);

    expect(lit?.since).toBeGreaterThan(0);
    expect(differs?.tick).toBe((lit?.since ?? 0) + REACTION);
  });

  /** Walks a goblin, which searches at a place, and returns how near it came to each thing. */
  function walks(things: readonly BurnablePlacement[], from: Point, to: Point, radius = 0.3) {
    const { sim, goblin } = scene({
      things,
      goblin: { x: from.x, z: from.z, facing: 180, stats: { ...GOBLIN, radius, health: 500 } },
      warrior: { x: -15, z: 12 },
    });
    for (const thing of things.keys()) kindle(sim, thing, goblin);
    const nearest = things.map(() => Infinity);
    let arrived = false;
    for (let tick = 0; tick < 400; tick += 1) {
      tell(sim, 'searching', to);
      step(sim);
      for (const [thing, { position }] of things.entries()) {
        nearest[thing] = Math.min(nearest[thing] ?? 0, apart(positionOf(sim, goblin), position));
      }
      arrived ||= apart(positionOf(sim, goblin), to) <= 0.2;
    }
    return { nearest, arrived };
  }

  it('goes round it to a place beyond', () => {
    const { nearest, arrived } = walks([lasting(0, 0, 20)], { x: 3, y: 0, z: 0 }, BEYOND);

    expect(nearest[0]).toBeGreaterThan(REACH);
    expect(arrived).toBe(true);
  });

  it('keeps out of all that stands by it, though only one of them holds the light', () => {
    // Broad enough that the fire of a barrel reaches it from 1 m off.
    const pile = [lasting(0, 0, 20), lasting(0, 1.2, 20)];

    const { nearest, arrived } = walks(pile, { x: 4, y: 0, z: 1.6 }, { x: -4, y: 0, z: 1.6 }, 0.55);

    expect(nearest[0]).toBeGreaterThan(1);
    expect(nearest[1]).toBeGreaterThan(1);
    expect(arrived).toBe(true);
  });

  it('comes to look, stops at its edge and looks about, and goes on once it is out', () => {
    // The Warrior is further off than anything is seen, so the light is all that it has.
    const { sim, goblin } = scene({
      things: [lasting(0, 0, 7)],
      goblin: { x: 6, facing: 180 },
      warrior: { x: -30 },
    });
    kindle(sim);
    const barrelAt = { x: 0, y: 0, z: 0 };
    const looked = new Set<number>();
    let nearest = Infinity;
    let before: Point = { x: 0, y: 0, z: 0 };
    while (sim.burnables?.stage[0] !== 'burnt') {
      step(sim);
      const now = { ...positionOf(sim, goblin) };
      nearest = Math.min(nearest, apart(now, barrelAt));
      // Where it stands still at the rim it turns from side to side.
      if (apart(now, barrelAt) <= REACH + 0.45 && apart(now, before) === 0) {
        looked.add(Math.round((sim.characters[goblin]?.facing.x ?? 0) * 10));
      }
      before = now;
    }

    expect(nearest).toBeGreaterThan(REACH);
    expect(nearest).toBeLessThanOrEqual(REACH + 0.45);
    expect(looked.size).toBeGreaterThan(2);

    const stood = { ...positionOf(sim, goblin) };
    // It does not stay there: it gives up and goes back to its post.
    for (let tick = 0; tick < 1200; tick += 1) step(sim);
    expect(apart(stood, { x: 6, y: 0, z: 0 })).toBeGreaterThan(3);
    expect(apart(positionOf(sim, goblin), { x: 6, y: 0, z: 0 })).toBeLessThan(0.5);
  });
});

/** A wall along z at x = 0, with a gap from -0.8 to 0.8. */
const GAP: readonly Box[] = [
  { centre: { x: 0, y: 2, z: -10.8 }, size: { x: 0.5, y: 4, z: 20 } },
  { centre: { x: 0, y: 2, z: 10.8 }, size: { x: 0.5, y: 4, z: 20 } },
];
/** At one jamb of the gap, with flames that reach past the other. */
const BARRING: BurnablePlacement = {
  ...lasting(0, -0.5, 12),
  source: { ...FIRE, burns: { radius: 1.1, edge: 0.45, effect: 'scorched' } },
};

describe('a brain before a fire that bars its way', () => {
  /** A goblin that has stood for 2 s before that fire, with its enemy beyond the gap. */
  function before(z = 0, keepDistance = 1) {
    const { sim, goblin, warrior } = scene({
      things: [BARRING],
      walls: GAP,
      goblin: { x: 2.5, z, facing: 180, stats: { ...GOBLIN, health: 500 } },
      warrior: { x: -2, z, facing: 0, stats: { ...WARRIOR, health: 10_000 } },
      personality: personalityOf({ keepDistance, lapses: 0 }),
    });
    kindle(sim, 0, goblin);
    for (let tick = 0; tick < 120; tick += 1) step(sim);
    expect(decisionOf(sim, goblin).stage).toBe('alerted');
    return { sim, goblin, warrior };
  }

  it.each([
    { name: 'one that closes in', z: 0, keepDistance: 1 },
    // It would back away, and circle, and come back.
    { name: 'one that keeps its distance', z: 0.3, keepDistance: 2.9 },
  ])('$name stands, turns at most once a second, and wants no step nearer', (kind) => {
    const { sim, goblin } = before(kind.z, kind.keepDistance);
    // Where it is settled: the first second more takes it to the jamb.
    for (let tick = 0; tick < 60; tick += 1) step(sim);
    const mind = mindOf(sim, goblin);
    const turns = { veer: [] as number[], side: [] as number[] };
    let { veer, side } = mind;
    let at = { ...positionOf(sim, goblin) };
    let travelled = 0;
    for (let tick = 0; tick < 420; tick += 1) {
      step(sim);
      travelled += apart(positionOf(sim, goblin), at);
      at = { ...positionOf(sim, goblin) };
      if (mind.veer !== veer) turns.veer.push(sim.tick);
      if (mind.side !== side) turns.side.push(sim.tick);
      ({ veer, side } = mind);
      expect(viewOf(sim, goblin).held).toBe(true);
      expect(decisionOf(sim, goblin).scores.approach).toEqual({ score: 0, why: KEEPS });
    }

    expect(travelled).toBeLessThan(0.5);
    for (const each of [turns.veer, turns.side]) {
      for (const [index, turn] of each.slice(1).entries()) {
        expect(turn - (each[index] ?? 0)).toBeGreaterThanOrEqual(60);
      }
    }
  });

  it('is through 2 s after the fire is out', () => {
    const { sim, goblin } = before();
    while (sim.burnables?.stage[0] === 'burning') {
      expect(positionOf(sim, goblin).x).toBeGreaterThan(0.5);
      step(sim);
    }

    for (let tick = 0; tick < 120; tick += 1) step(sim);

    expect(positionOf(sim, goblin).x).toBeLessThan(0);
  });

  it('with a bow it stands, and looses over the fire', () => {
    const boxes = [FLOOR, ...GAP, boxOf(BARRING)];
    const sim = createSim({
      seed: 1,
      world: new FakeWorld(boxes),
      boxes,
      burnables: [BARRING],
      lights: LIT,
      rules: {
        ...ARCHERY,
        combat: SCORCHING.combat,
        effects: { ...ARCHERY.effects, ...SCORCHING.effects },
        bodyFire: BODY_FIRE,
      },
      characters: [
        placed({ stats: { ...WARRIOR, health: 10_000 }, x: -6, facing: 0 }),
        {
          ...placed({ stats: ARCHER, skills: [SHOT, STAB], control: 'brain', x: 2, facing: 180 }),
          personality: personalityOf({
            weights: only('approach', 'attack'),
            keepDistance: 1,
            lapses: 0,
          }),
        },
      ],
    }) as RunningSim;
    kindle(sim, 0, 1);
    for (let tick = 0; tick < 60; tick += 1) step(sim);
    const stood = { ...positionOf(sim, 1) };
    const arrows = arrowsOf(sim, 1);
    while (sim.burnables?.stage[0] === 'burning') {
      step(sim);
      expect(apart(positionOf(sim, 1), stood)).toBeLessThan(0.5);
    }

    expect(arrowsOf(sim, 1)).toBeLessThan(arrows);
  });
});

describe('a brain whose leap would end in a fire', () => {
  /** Beside where the lunge at a Warrior 3.5 m ahead ends, and off the way to him. */
  const BESIDE = lasting(2.2, 0.8, 8);

  function lunger(setting: Scene = {}) {
    return scene({
      things: [BESIDE],
      goblin: { x: 0, facing: 0 },
      warrior: { x: 3.5, facing: 180 },
      personality: personalityOf({ weights: only('heavyAttack'), lapses: 0, randomness: 0 }),
      ...setting,
    });
  }

  /** Whether it begins its lunge from where it was put, where it is held, within so many ticks. */
  function begins(sim: RunningSim, id: number, ticks = 120): boolean {
    for (let tick = 0; tick < ticks; tick += 1) {
      Object.assign(positionOf(sim, id), { x: 0, z: 0 });
      step(sim);
      if (actionOf(sim, id) === 'attack') return true;
    }
    return false;
  }

  it('leaps where nothing burns', () => {
    const { sim, goblin } = lunger();

    expect(begins(sim, goblin)).toBe(true);
  });

  it('does not begin it while the thing there burns', () => {
    const { sim, goblin } = lunger();
    kindle(sim, 0, goblin);

    expect(begins(sim, goblin)).toBe(false);
    expect(decisionOf(sim, goblin).scores.heavyAttack).toEqual({ score: 0, why: LEAP });
  });

  it('does not begin it where a pyre is', () => {
    const { sim, goblin } = lunger({
      things: [],
      lights: [...LIT, { ...pyre(2.2), position: { x: 2.2, y: 1.7, z: 0.8 } }],
    });

    expect(begins(sim, goblin)).toBe(false);
    expect(decisionOf(sim, goblin).scores.heavyAttack).toEqual({ score: 0, why: LEAP });
  });

  it('drops it before it is committed as the thing catches', () => {
    const { sim, goblin } = lunger();
    expect(begins(sim, goblin)).toBe(true);
    const fighter = sim.combat[goblin] ?? expect.fail();
    const commits = fighter.commitsAt;
    kindle(sim, 0, goblin);

    while (actionOf(sim, goblin) === 'attack') step(sim);

    expect(sim.tick).toBeLessThan(commits);
    expect(positionOf(sim, goblin).x).toBeLessThan(0.5);
  });
});
