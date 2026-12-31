// What a brain does in flames and after them: it runs out of them, and keeps out of the fire that it
// last felt, both once it has had its reaction to them. docs/design/ai.md says the same in words.
import { describe, expect, it } from 'vitest';

import { arrowsOf, type BurnablePlacement, burnableOf, createSim, type Sim, step } from '../../src';
import { ignite } from '../../src/burnables';
import { burnsAt } from '../../src/brain/felt';
import type { Stage } from '../../src/senses/awareness';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box, Point } from '../../src/world-query';
import { barrel, BODY_FIRE, boxOf, FLOOR, pyre, SCORCHING } from '../combat/fire';
import { GOBLIN, health, placed, STAB, WARRIOR } from '../combat/fixtures';
import { ARCHER, ARCHERY, SHOT } from '../projectiles/fixtures';
import { LIT, meeting, only, ordersOf, personalityOf, type Setting, viewOf } from './scenes';

/** The ticks of the reaction of a goblin here. */
const REACTION = 12;
/** How far from its flame the fire of a barrel reaches, in metres. */
const REACH = 0.9;
/** The ticks that a goblin needs at the most to run out of them from 0.7 m. */
const WALK = 8;
/** For how long a barrel of these tests burns, in seconds and in ticks. */
const LASTS = 4;
const BURNING = LASTS * 60;

/** A goblin 0.7 m from the barrel at the origin, on the +x side of it, facing away from it. */
const POST: Point = { x: 0.7, y: 0, z: 0 };
/** A place beyond the barrel: the straight way there from the post leads through the flames. */
const BEYOND: Point = { x: -3, y: 0, z: 0 };

const NEAR = barrel(0, 0, 0, { lasts: LASTS });

interface Scene extends Setting {
  readonly things?: readonly BurnablePlacement[];
  readonly walls?: readonly Box[];
  readonly at?: Point;
  readonly control?: 'player' | 'brain';
}

/** A goblin at its post and a Warrior far behind it who does nothing. */
function scene({
  things = [NEAR],
  walls = [],
  at = POST,
  control = 'brain',
  warrior,
  ...setting
}: Scene = {}) {
  const boxes = [FLOOR, ...walls, ...things.map(boxOf)];
  const made = meeting({
    rules: SCORCHING,
    world: new FakeWorld(boxes),
    boxes,
    lights: LIT,
    warrior: warrior ?? { x: -15, z: 12 },
    goblin: { x: at.x, z: at.z, facing: 0, control, stats: { ...GOBLIN, health: 500 } },
    burnables: things,
    ...setting,
  });
  return { sim: made.sim as RunningSim, goblin: made.goblin, warrior: made.warrior };
}

/** Writes over all that the goblin knows of the Warrior, so that its stage is this. */
function tell(sim: RunningSim, stage: Stage, place: Point, id = 1, warrior = 0): void {
  const senses = sim.senses[id] ?? expect.fail();
  for (const known of [senses.now, ...senses.ring]) {
    Object.assign(known[warrior] ?? {}, {
      stage,
      sense: 'sight',
      seen: stage === 'alerted',
      tick: sim.tick,
      place: { ...place },
    });
  }
}

const positionOf = (sim: Sim, id: number) => sim.characters[id]?.position ?? expect.fail();
/** How far it is from the middle of the barrel at the origin. */
const away = (sim: Sim, id: number): number => {
  const { x, z } = positionOf(sim, id);
  return Math.sqrt(x * x + z * z);
};
const burns = (sim: Sim, id: number): boolean =>
  (sim as RunningSim).effects[id]?.some(({ effect }) => effect === 'burning') ?? false;

/** What the goblin did from the tick on which the barrel was set alight until it was burnt. */
function watch(sim: RunningSim, id: number, told?: { stage: Stage; place: Point }) {
  ignite(sim, 0, -1);
  const lit = sim.tick;
  let entered: number | null = null;
  let left: number | null = null;
  let moved: number | null = null;
  let back = 0;
  let nearest = Infinity;
  const start = { ...positionOf(sim, id) };
  while (burnableOf(sim, 0)?.stage === 'burning') {
    if (told) tell(sim, told.stage, told.place);
    step(sim);
    const { x, z } = positionOf(sim, id);
    const inside = away(sim, id) <= REACH;
    if (inside) entered ??= sim.tick;
    if (moved === null && (x !== start.x || z !== start.z)) moved = sim.tick;
    if (entered !== null && !inside) left ??= sim.tick;
    if (left !== null) {
      nearest = Math.min(nearest, away(sim, id));
      if (inside) back += 1;
    }
  }
  return { lit, entered, moved, left, back, nearest, burnt: sim.tick };
}

describe('a brain that stands in flames', () => {
  it('runs out of them one reaction after it is first in them, and does not catch fire', () => {
    const { sim, goblin } = scene();

    const { entered, moved, left, back } = watch(sim, goblin);

    expect(entered).not.toBeNull();
    expect(moved).toBe((entered ?? 0) + REACTION);
    expect(left).toBeLessThanOrEqual((entered ?? 0) + REACTION + WALK);
    expect(back).toBe(0);
    expect(burns(sim, goblin)).toBe(false);
    expect(sim.characters[goblin]?.dead).toBe(false);
  });

  it.each([
    ['suspicious', BEYOND],
    ['searching', BEYOND],
    ['alerted', BEYOND],
    ['gaveUp', POST],
  ] as const)('leaves them and keeps out of them as it is %s', (stage, place) => {
    const { sim, goblin } = scene(
      stage === 'alerted' ? { warrior: { x: BEYOND.x, facing: 0 } } : {},
    );

    const { entered, left, back } = watch(sim, goblin, { stage, place });

    expect(left).toBeLessThanOrEqual((entered ?? 0) + REACTION + WALK);
    expect(back).toBe(0);
    expect(burns(sim, goblin)).toBe(false);
    expect(sim.characters[goblin]?.dead).toBe(false);
    // And it does not only stand before the fire when there is a way round.
    if (place === BEYOND) expect(positionOf(sim, goblin).x).toBeLessThan(-REACH);
  });

  it('keeps to what it does until it has had its reaction', () => {
    // One that walks through the place of the barrel, which burns in one run and not in the other.
    const paths = [false, true].map((alight) => {
      const { sim, goblin } = scene({ at: { x: 3, y: 0, z: 0 } });
      if (alight) ignite(sim, 0, -1);
      let entered: number | null = null;
      const way: (readonly [number, number, number])[] = [];
      for (let tick = 0; tick < 200; tick += 1) {
        tell(sim, 'searching', BEYOND);
        step(sim);
        const { x, z } = positionOf(sim, goblin);
        way.push([sim.tick, x, z]);
        if (alight && away(sim, goblin) <= REACH) entered ??= sim.tick;
      }
      return { way, entered };
    });
    const [dark, lit] = paths;
    if (!dark || !lit || lit.entered === null) expect.fail();
    const differs = lit.way.find(
      ([, x, z], at) => x !== dark.way[at]?.[1] || z !== dark.way[at][2],
    );

    expect(differs?.[0]).toBe(lit.entered + REACTION);
  });

  it('goes back once nothing that it could have felt still burns', () => {
    // A second barrel far off, which burns longer: nobody knows which of them it was.
    const long = barrel(12, -12, 0, { lasts: 2 * LASTS });
    const { sim, goblin } = scene({ things: [NEAR, long] });
    ignite(sim, 0, -1);
    let felt = 0;
    let back: number | null = null;
    for (let tick = 0; tick < 4 * BURNING; tick += 1) {
      tell(sim, 'gaveUp', POST);
      step(sim);
      const inside = away(sim, goblin) <= REACH;
      if (back === null && inside && burnableOf(sim, 0)?.stage === 'burning') felt = sim.tick;
      else if (felt > 0 && inside) back ??= sim.tick;
    }

    expect(back).toBeGreaterThan(felt + 2 * BURNING);
    expect(positionOf(sim, goblin).x).toBeCloseTo(POST.x, 0);
  });

  it('does as before where it is hemmed in', () => {
    const wall = (x: number, z: number, wide: number, deep: number): Box => ({
      centre: { x, y: 1, z },
      size: { x: wide, y: 2, z: deep },
    });
    const { sim, goblin } = scene({
      walls: [wall(1.55, 0, 1, 2), wall(0.55, 0.86, 3, 1), wall(0.55, -0.86, 3, 1)],
    });
    ignite(sim, 0, -1);
    const faced = new Set<number>();
    let ordered = 0;
    for (let tick = 0; tick < BURNING; tick += 1) {
      step(sim);
      ordered += ordersOf(sim).length;
      faced.add(sim.characters[goblin]?.facing.x ?? 0);
    }

    expect(positionOf(sim, goblin)).toEqual(POST);
    expect(ordered).toBe(0);
    expect(faced.size).toBe(1);
    expect(viewOf(sim, goblin).own.alight).toBe(true);
  });

  it('is not steered where a player commands it', () => {
    const { sim, goblin } = scene({ control: 'player' });
    const body = sim.characters[goblin] ?? expect.fail();
    ignite(sim, 0, -1);

    for (let tick = 0; tick < 120; tick += 1) step(sim);

    expect(body.position).toEqual(POST);
  });
});

const wallAt = (x: number, z: number, wide: number, deep: number): Box => ({
  centre: { x, y: 1, z },
  size: { x: wide, y: 2, z: deep },
});

describe('a brain in flames with something close behind it', () => {
  it.each([0.01, 0.02, 0.1, 0.18])('gets out along it, with %f m to spare before a wall', (gap) => {
    // The barrel on one side of it, the wall on the other, and the way open along the wall.
    const { sim, goblin } = scene({ walls: [wallAt(POST.x + GOBLIN.radius + gap + 0.5, 0, 1, 6)] });

    const { entered, left, back } = watch(sim, goblin);

    expect(left).toBeLessThanOrEqual((entered ?? 0) + REACTION + 2 * WALK);
    expect(back).toBe(0);
    expect(burns(sim, goblin)).toBe(false);
  });
});

describe('the fire that a brain remembers', () => {
  const NONE: Point = { x: 30, y: 0, z: 30 };

  /** Steps so many ticks, and puts the goblin at a place before each. */
  function hold(sim: RunningSim, id: number, place: Point, ticks: number): void {
    for (let tick = 0; tick < ticks; tick += 1) {
      Object.assign(sim.characters[id]?.position ?? {}, place);
      step(sim);
    }
  }

  /** Whether the goblin, as it is, takes a place for one in a fire. */
  const dreads = (sim: RunningSim, id: number, x: number, z = 0): boolean =>
    burnsAt(viewOf(sim, id), { x, y: 0, z });

  /** A goblin that a player steers, so that it stays where it is put, and the barrels alight. */
  function knowing(things: readonly BurnablePlacement[] = [NEAR], radius = GOBLIN.radius) {
    const made = scene({ things, at: NONE });
    const body = made.sim.characters[made.goblin] ?? expect.fail();
    Object.assign(body.stats, { radius });
    for (const index of things.keys()) ignite(made.sim, index, -1);
    return made;
  }

  it('is as large as the fire, however deep in it the brain was last', () => {
    const { sim, goblin } = knowing();
    hold(sim, goblin, POST, REACTION + 2);
    hold(sim, goblin, NONE, 2);

    expect(dreads(sim, goblin, REACH + 0.02)).toBe(true);
    expect(dreads(sim, goblin, REACH + 0.1)).toBe(false);
  });

  it('is as large as the fire is for so broad a body', () => {
    // It reaches a body of 0.55 m from 1 m off.
    const { sim, goblin } = knowing([NEAR], 0.55);
    hold(sim, goblin, { x: 0.95, y: 0, z: 0 }, REACTION + 2);
    hold(sim, goblin, NONE, 2);

    expect(dreads(sim, goblin, 1.02)).toBe(true);
    expect(dreads(sim, goblin, 1.1)).toBe(false);
  });

  it('is there at once as it comes into the same fire again, past a dodge too', () => {
    const { sim, goblin } = knowing();
    hold(sim, goblin, POST, REACTION + 2);
    hold(sim, goblin, NONE, 5);
    hold(sim, goblin, POST, 1);

    for (let tick = 0; tick < 2 * REACTION; tick += 1) {
      hold(sim, goblin, POST, 1);
      expect(dreads(sim, goblin, -REACH + 0.05), `${String(tick)} ticks in`).toBe(true);
    }
    // A dodge begins the time to catch fire anew, and nothing else.
    Object.assign(sim.flames?.last ?? [], { [goblin]: -1 });
    hold(sim, goblin, POST, 2);
    expect(dreads(sim, goblin, -REACH + 0.05)).toBe(true);
  });

  it('is learnt anew, one reaction after, of another fire', () => {
    const other = barrel(8, 0, 0, { lasts: LASTS });
    const { sim, goblin } = knowing([NEAR, other]);
    hold(sim, goblin, POST, REACTION + 2);
    hold(sim, goblin, NONE, 2);

    // The view shows what was felt on the tick before.
    hold(sim, goblin, { x: 8.7, y: 0, z: 0 }, REACTION);
    expect(dreads(sim, goblin, 7.2)).toBe(false);
    hold(sim, goblin, { x: 8.7, y: 0, z: 0 }, 2);
    expect(dreads(sim, goblin, 7.2)).toBe(true);
  });

  it('is there at once again where two fires reach it, whichever is listed first', () => {
    // At 0.65 m both reach it, and the one at the origin is the nearer.
    const other = barrel(1.4, 0, 0, { lasts: LASTS });
    for (const things of [
      [NEAR, other],
      [other, NEAR],
    ]) {
      const { sim, goblin } = knowing(things);
      hold(sim, goblin, { x: -0.7, y: 0, z: 0 }, REACTION + 2);
      hold(sim, goblin, NONE, 5);
      hold(sim, goblin, { x: 0.65, y: 0, z: 0 }, 3);

      expect(dreads(sim, goblin, -0.85)).toBe(true);
    }
  });
});

describe('one that strikes as the flames reach it', () => {
  /** The floor ends 1.3 m to the -z side. */
  const LEDGE: Box = { centre: { x: 0, y: -1, z: 3.35 }, size: { x: 16, y: 2, z: 9.3 } };

  /** Sets the first barrel alight as the goblin begins to attack, and gives what the attack did. */
  function strikes(sim: RunningSim, id: number) {
    const fighter = sim.combat[id] ?? expect.fail();
    const body = sim.characters[id] ?? expect.fail();
    for (let tick = 0; tick < 600 && fighter.action !== 'attack'; tick += 1) step(sim);
    expect(fighter.action).toBe('attack');
    ignite(sim, 0, -1);
    const seen = { felt: 0, facing: 1, fell: false };
    while (fighter.action === 'attack') {
      step(sim);
      seen.felt += sim.flames?.felt[id] === sim.tick ? 1 : 0;
      seen.facing = Math.min(seen.facing, body.facing.x);
      seen.fell ||= sim.events.some(({ kind }) => kind === 'fell');
    }
    for (let tick = 0; tick < 60; tick += 1) {
      step(sim);
      seen.fell ||= sim.events.some(({ kind }) => kind === 'fell');
    }
    return seen;
  }

  it('follows its lunge through, and is not turned over a drop', () => {
    const beside = barrel(-1.4, 0.7, 0, { lasts: LASTS });
    const made = meeting({
      rules: SCORCHING,
      world: new FakeWorld([LEDGE, boxOf(beside)]),
      boxes: [LEDGE, boxOf(beside)],
      burnables: [beside],
      lights: LIT,
      personality: personalityOf({ weights: only('heavyAttack'), lapses: 0, randomness: 0 }),
      warrior: { x: 0, facing: 180 },
      goblin: { x: -1.4, facing: 0 },
    });

    const { felt, facing, fell } = strikes(made.sim as RunningSim, made.goblin);

    expect(felt).toBeGreaterThan(REACTION);
    expect(facing).toBeGreaterThan(0.9);
    expect(fell).toBe(false);
  });

  it('looses at its foe, and not at the friend that it would turn to', () => {
    const beside = barrel(0, 0.7, 0, { lasts: LASTS });
    const rules = {
      ...ARCHERY,
      combat: SCORCHING.combat,
      effects: { ...ARCHERY.effects, ...SCORCHING.effects },
      bodyFire: BODY_FIRE,
    };
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([FLOOR, boxOf(beside)]),
      boxes: [FLOOR, boxOf(beside)],
      burnables: [beside],
      lights: LIT,
      rules,
      characters: [
        placed({ stats: { ...WARRIOR, health: 10_000 }, x: 8, facing: 180 }),
        {
          ...placed({ stats: ARCHER, skills: [SHOT, STAB], control: 'brain', x: 0, facing: 0 }),
          personality: personalityOf({
            weights: only('attack'),
            lapses: 0,
            randomness: 0,
            keepDistance: 9,
          }),
        },
        placed({ stats: GOBLIN, x: 0, z: -3, facing: 90 }),
      ],
    }) as RunningSim;
    const whole = health(sim, 2);

    const { felt, facing } = strikes(sim, 1);

    expect(felt).toBeGreaterThan(REACTION);
    expect(facing).toBeGreaterThan(0.9);
    expect(arrowsOf(sim, 1)).toBeLessThan(ARCHER.supplies.ammunition[0]?.count ?? 0);
    expect(health(sim, 2)).toBe(whole);
  });
});

describe('a brain that finds no free way by the fire it remembers', () => {
  it('stands before it, and does not lean on into it', () => {
    // The wall leaves no turn free, and where it wants to go lies beyond the barrel.
    const { sim, goblin } = scene({ walls: [wallAt(1.85, 0, 1, 6)] });
    const body = sim.characters[goblin] ?? expect.fail();
    ignite(sim, 0, -1);
    for (let tick = 0; tick < REACTION + 2; tick += 1) {
      Object.assign(body.position, POST);
      step(sim);
    }
    Object.assign(body.position, { x: 0.96, y: 0, z: 0 });

    for (let tick = 0; tick < 120; tick += 1) {
      tell(sim, 'searching', BEYOND);
      step(sim);
      expect(away(sim, goblin)).toBeGreaterThan(REACH);
    }
  });
});

describe('a brain in a pyre with one way out', () => {
  it('takes it along the walls, though it leads a little towards the middle of the pyre', () => {
    // Walls behind and on one side: the only open way goes towards +z, where the pyre burns a
    // little, so that the paths take it for a way into the fire.
    const { sim, goblin } = scene({
      things: [],
      walls: [wallAt(1.55, 0, 1, 6), wallAt(0, -0.85, 4, 1)],
      lights: [...LIT, pyre(0, 0.05)],
    });
    let out: number | null = null;

    for (let tick = 0; tick < 200; tick += 1) {
      step(sim);
      if (sim.flames?.felt[goblin] !== sim.tick) out ??= sim.tick;
    }

    expect(out).toBeLessThanOrEqual(1 + REACTION + 2 * WALK);
    expect(burns(sim, goblin)).toBe(false);
  });
});

describe('a brain in flames with two ways out that are as good', () => {
  /** The barrel on one side, a wall close on the other: out it goes along +z or along -z. */
  const WALL = wallAt(1.55, 0, 1, 6);

  /** The share of z of the first way that the goblin takes, and which way it looked before. */
  function first(sim: RunningSim, id: number) {
    const body = sim.characters[id] ?? expect.fail();
    const looked = body.facing.z;
    ignite(sim, 0, -1);
    for (let tick = 0; tick < 3 * REACTION; tick += 1) {
      step(sim);
      if (body.position.z !== 0) return { looked, way: body.position.z };
    }
    return expect.fail();
  }

  // Beside a long wall the two ways run along z; past a thin post they are two turns.
  const LONG = WALL;
  const THIN = wallAt(1.2, 0, 0.1, 0.1);
  it.each([
    ['a long wall', 60, LONG],
    ['a long wall', -60, LONG],
    ['a thin post', 60, THIN],
    ['a thin post', -60, THIN],
  ] as const)(
    'takes the one on the side to which it looks, behind it %s, facing %i degrees',
    (_name, facing, behind) => {
      const { sim, goblin } = scene({
        walls: [behind],
        goblin: { x: POST.x, z: 0, facing, control: 'brain' },
      });

      const { looked, way } = first(sim, goblin);

      expect(Math.abs(looked)).toBeGreaterThan(0.5);
      expect(Math.sign(way)).toBe(Math.sign(looked));
    },
  );

  it('takes the other, where a friend stands in the one', () => {
    const boxes = [FLOOR, WALL, boxOf(NEAR)];
    const sim = createSim({
      seed: 1,
      world: new FakeWorld(boxes),
      boxes,
      burnables: [NEAR],
      lights: LIT,
      rules: SCORCHING,
      characters: [
        placed({ stats: WARRIOR, x: -15, z: 12, facing: 180 }),
        {
          ...placed({ stats: GOBLIN, control: 'brain', x: POST.x, facing: 60 }),
          personality: personalityOf(),
        },
        placed({ stats: GOBLIN, x: POST.x, z: 0.65, facing: 90 }),
      ],
    }) as RunningSim;

    const { looked, way } = first(sim, 1);

    expect(looked).toBeGreaterThan(0.5);
    expect(way).toBeLessThan(0);
  });
});
