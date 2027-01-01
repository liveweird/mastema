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
  /** Whether the paths are built; they are unless this says not. */
  readonly routed?: boolean;
  /** Whether the things are in the way; they are unless this says not. */
  readonly solid?: boolean;
}

/** A goblin that thinks, and a Warrior who does nothing. */
function scene({ things = [], walls = [], routed = true, goblin, ...setting }: Scene = {}) {
  const solid = setting.solid ?? true;
  const boxes = [FLOOR, ...walls, ...(solid ? things.map(boxOf) : [])];
  const made = meeting({
    rules: SCORCHING,
    world: new FakeWorld(boxes),
    ...(routed && { boxes }),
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

/** The most times in any second that it turned about as it walked, over so many ticks. */
function reversalsOf(sim: RunningSim, id: number, ticks: number, before: () => void): number {
  let recent: number[] = [];
  let most = 0;
  let at = { ...positionOf(sim, id) };
  let way = { x: 0, z: 0 };
  for (let tick = 0; tick < ticks; tick += 1) {
    before();
    step(sim);
    const now = { ...positionOf(sim, id) };
    const x = now.x - at.x;
    const z = now.z - at.z;
    if (Math.hypot(x, z) > 0.004) {
      if (x * way.x + z * way.z < 0) recent.push(tick);
      way = { x, z };
    }
    at = now;
    recent = recent.filter((each) => each > tick - 60);
    most = Math.max(most, recent.length);
  }
  return most;
}

describe('a brain whose route leads into a fire that it has seen', () => {
  /** Along x from the left to x = 0: the way round its end is by a barrel. */
  const CORNER: Box = { centre: { x: -4, y: 2, z: 0 }, size: { x: 8, y: 4, z: 0.5 } };
  const GOAL: Point = { x: -2, y: 0, z: 2 };

  it.each(['walks to a place', 'goes for its foe'])('does not tremble as it %s', (kind) => {
    const forFoe = kind === 'goes for its foe';
    const { sim, goblin, warrior } = scene({
      things: [lasting(1.2, 0.5, 10)],
      walls: [CORNER],
      goblin: { x: -2, z: -2, facing: 90 },
      warrior: forFoe
        ? { x: GOAL.x, z: GOAL.z, stats: { ...WARRIOR, health: 10_000 } }
        : { x: 15, z: 15 },
      personality: personalityOf({ weights: only('approach'), keepDistance: 1, lapses: 0 }),
    });
    kindle(sim, 0, goblin);
    const stage = forFoe ? 'alerted' : 'searching';

    const most = reversalsOf(sim, goblin, 900, () => {
      tell(sim, stage, GOAL, goblin, warrior);
    });

    expect(most).toBeLessThanOrEqual(3);
    // It is there once the barrel has burnt out.
    expect(apart(positionOf(sim, goblin), GOAL)).toBeLessThan(1.5);
  });
});

describe.each([true, false])('a brain that walks past what burns, with paths: %s', (routed) => {
  /** Whether a goblin that searches beyond comes there while everything still burns. */
  function comes(
    things: readonly BurnablePlacement[],
    from: Point,
    to: Point,
    setting: Scene = {},
  ): boolean {
    const { sim, goblin, warrior } = scene({
      things,
      goblin: { x: from.x, z: from.z, facing: 180 },
      warrior: { x: 15, z: 15 },
      routed,
      ...setting,
    });
    for (const thing of things.keys()) kindle(sim, thing, goblin);
    for (let tick = 0; tick < 600; tick += 1) {
      tell(sim, 'searching', to, goblin, warrior);
      step(sim);
      if (apart(positionOf(sim, goblin), to) <= 0.3) return true;
    }
    return false;
  }

  const at = (x: number, z: number): Point => ({ x, y: 0, z });

  it('goes round a pile of two in the open', () => {
    expect(comes([lasting(0, 0, 30), lasting(0, 1.2, 30)], at(3, 0.3), at(-3, 0.3))).toBe(true);
  });

  it('goes round by the open side of a barrel near a wall, whose side it comes on', () => {
    // Its face is half a metre off that of the wall.
    const wall: Box = { centre: { x: 0, y: 2, z: 2.25 }, size: { x: 16, y: 4, z: 0.5 } };

    expect(comes([lasting(0, 0.8, 30)], at(3, 1.4), at(-3, 1.4), { walls: [wall] })).toBe(true);
  });

  it('goes round the end of a row', () => {
    const row = [-1.8, -0.6, 0.6, 1.8].map((z) => lasting(0, z, 30));

    expect(comes(row, at(3, 0.2), at(-3, 0.2))).toBe(true);
  });
});

describe('a brain with a fire behind a wall', () => {
  /** A wall along z at x = 0 with a door from z = 2 to 4. */
  const DOOR: readonly Box[] = [
    { centre: { x: 0, y: 2, z: -4 }, size: { x: 0.3, y: 4, z: 12 } },
    { centre: { x: 0, y: 2, z: 7 }, size: { x: 0.3, y: 4, z: 6 } },
  ];

  it('goes round by the door to its foe, who stands beside a barrel', () => {
    const { sim, goblin } = scene({
      things: [lasting(-0.75, 0, 30)],
      walls: DOOR,
      goblin: { x: 1.2, facing: 180 },
      warrior: { x: -1.55, z: 0.3, stats: { ...WARRIOR, health: 10_000 } },
      personality: personalityOf({ weights: only('approach'), keepDistance: 1, lapses: 0 }),
    });
    kindle(sim, 0, goblin);
    let through = false;
    for (let tick = 0; tick < 600; tick += 1) {
      tell(sim, 'alerted', at(-1.55, 0.3), goblin);
      step(sim);
      through ||= positionOf(sim, goblin).x < -0.3;
    }

    expect(through).toBe(true);
  });

  const at = (x: number, z: number): Point => ({ x, y: 0, z });

  it('does not stand for it on a leg that heads at the wall', () => {
    const wall: Box = { centre: { x: 0, y: 2, z: 0 }, size: { x: 0.3, y: 4, z: 6 } };
    // No paths: it walks at where it wants to go, and steers.
    const { sim, goblin } = scene({
      things: [lasting(-0.45, 0, 30)],
      walls: [wall],
      routed: false,
      goblin: { x: 1.2, facing: 180 },
      warrior: { x: 15, z: 15 },
    });
    kindle(sim, 0, goblin);
    const stood = { ...positionOf(sim, goblin) };
    // It knows the fire, which it saw from beyond the end of the wall.
    Object.assign(positionOf(sim, goblin), { x: -2, z: 2 });
    for (let tick = 0; tick < 30; tick += 1) step(sim);
    Object.assign(positionOf(sim, goblin), stood);
    let farthest = 0;
    for (let tick = 0; tick < 300; tick += 1) {
      tell(sim, 'searching', at(-3, 0), goblin);
      step(sim);
      farthest = Math.max(farthest, apart(positionOf(sim, goblin), stood));
    }

    expect(farthest).toBeGreaterThan(1.5);
  });
});

describe('a brain under a gallery on which something burns', () => {
  it('does not walk into the wall under it', () => {
    const gallery: Box = { centre: { x: 4, y: 1.5, z: 0 }, size: { x: 4, y: 3, z: 8 } };
    const up = barrel(2.8, 0, 3, { lasts: 30 });
    const { sim, goblin } = scene({
      things: [up],
      walls: [gallery],
      goblin: { x: -3, facing: 0 },
      warrior: { x: -15, z: 15 },
    });
    kindle(sim);
    let farthest = -Infinity;
    // For as long as it takes the ways' word that none leads up there; then it tries again.
    for (let tick = 0; tick < 360; tick += 1) {
      step(sim);
      farthest = Math.max(farthest, positionOf(sim, goblin).x);
    }

    expect(decisionOf(sim, goblin).stage).not.toBe('unaware');
    expect(farthest).toBeLessThan(0);
  });
});

describe('a brain that stands in the flames between two things', () => {
  it('takes the way out that ends by neither', () => {
    // It knows of the one that does not burn, for it stands by the one that does.
    const things = [lasting(-0.7, 0, 30), lasting(1.1, 0, 30)];
    const { sim, goblin } = scene({
      things,
      goblin: { x: 2.4, z: 2.4, facing: 225 },
      warrior: { x: 15, z: 15 },
      personality: personalityOf({ weights: only('approach'), lapses: 0 }),
    });
    kindle(sim, 0, goblin);
    // Long enough to see the fire and to reckon with it.
    for (let tick = 0; tick < 30; tick += 1) step(sim);
    Object.assign(positionOf(sim, goblin), { x: 0, z: 0 });

    for (let tick = 0; tick < 90; tick += 1) step(sim);

    for (const { position } of things) {
      expect(apart(positionOf(sim, goblin), position)).toBeGreaterThan(REACH);
    }
  });
});
