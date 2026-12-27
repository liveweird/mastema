// Arrows: from the quiver through the air to what they meet, and back into a hand.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  actionOf,
  arrowsOf,
  type Box,
  type Command,
  describeEffects,
  hashSim,
  refusalOf,
  seesPlace,
  step,
} from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, RUNS } from '../fixtures';
import {
  aim,
  dodge,
  energy,
  GOBLIN,
  guard,
  health,
  move,
  ofKind,
  type Placed,
  play,
  run,
  STAB,
  use,
  WARRIOR,
} from '../combat/fixtures';
import {
  archer,
  ARCHER,
  ARROW,
  arrowsIn,
  inState,
  range,
  rulesWith,
  SCATTERED,
  SHOT,
  taking,
} from './fixtures';

const interact = (character: number): Command => ({ kind: 'interact', character });
const STURDY = { ...WARRIOR, health: 10_000 };
const box = (x: number, z: number, sizeX: number, sizeZ: number, height = 3): Box => ({
  centre: { x, y: height / 2, z },
  size: { x: sizeX, y: height, z: sizeZ },
});
/** The tick on which an arrow leaves that was asked for on tick 2. */
const LOOSED = 2 + 54;

describe('a shot', () => {
  it('leaves the bow when the windup ends and lands by its speed', () => {
    const sim = range([{ stats: STURDY }, archer(10)]);

    const events = run(sim, 120, aim(1, 0, 0), use(1, SHOT));

    expect(ofKind(events, 'loosed')).toMatchObject([{ character: 1, tick: LOOSED }]);
    // From 10 m to 0.4 m before the middle at 22 m/s, its first tick on the one it leaves.
    const flight = Math.ceil(9.6 / (22 / 60));
    expect(ofKind(events, 'hit')).toMatchObject([
      {
        character: 0,
        by: 1,
        skill: 'goblin-shot',
        damage: 12,
        rear: false,
        tick: LOOSED + flight - 1,
      },
    ]);
    expect(ofKind(events, 'staggered')).toMatchObject([{ character: 0, ticks: 9 }]);
    expect(describeEffects(sim, 0).map(({ effect }) => effect)).toContain('poison');
    expect(arrowsOf(sim, 1)).toBe(11);
  });

  it('from behind is critical and cannot be blocked', () => {
    const sim = range([{ stats: STURDY, facing: 180 }, archer(6)]);

    const events = play(sim, 100, { 2: [aim(1, 0, 0), use(1, SHOT)], 40: [guard(0)] });

    expect(ofKind(events, 'hit')).toMatchObject([{ rear: true, damage: 18 }]);
    expect(describeEffects(sim, 0).map(({ effect }) => effect)).toEqual(['leg-wound', 'poison']);
  });

  it('is stopped by a guard that faces it, for its small cost', () => {
    const sim = range([{ stats: STURDY }, archer(6)]);

    const events = play(sim, 100, { 2: [aim(1, 0, 0), use(1, SHOT)], 20: [guard(0)] });

    expect(ofKind(events, 'hit')).toEqual([]);
    expect(ofKind(events, 'blocked')).toMatchObject([{ character: 0, by: 1, energy: 8 }]);
    expect(health(sim)).toBe(STURDY.health);
    expect(describeEffects(sim, 0)).toEqual([]);
  });

  it('that is parried costs nothing, and does not stagger one who stands far away', () => {
    const sim = range([{ stats: STURDY }, archer(6)]);
    // It is 16 ticks on its way.
    const events = play(sim, 100, { 2: [aim(1, 0, 0), use(1, SHOT)], 65: [guard(0)] });

    expect(ofKind(events, 'parried')).toHaveLength(1);
    expect(ofKind(events, 'staggered')).toEqual([]);
    expect(energy(sim)).toBe(100);
  });

  it('passes one who is dodging, and flies on', () => {
    const still = { ...STURDY, dodge: { ...STURDY.dodge, distance: 0.01 } };
    const sim = range([{ stats: still }, { stats: STURDY, x: -4 }, archer(6)]);

    const events = play(sim, 120, { 2: [aim(2, 0, 0), use(2, SHOT)], 64: [dodge(0)] });

    expect(ofKind(events, 'hit')).toMatchObject([{ character: 1 }]);
  });

  it('is heard where it strikes a body, and not where the archer stands', () => {
    const sim = range([{ stats: STURDY }, archer(6)]);
    let loud = 0;
    for (let tick = 0; tick < 100; tick += 1) {
      step(sim, tick === 0 ? [aim(1, 0, 0), use(1, SHOT)] : []);
      expect(sim.characters[1]?.noise).toBe(0);
      loud = Math.max(loud, sim.characters[0]?.noise ?? 0);
    }
    expect(loud).toBe(20);
  });

  it('is meant for the middle of a body, however low the archer stands or its mark is', () => {
    const low = { ...GOBLIN, side: 'adventurers' as const, height: 0.6, health: 1000 };
    const sim = range([{ stats: low }, archer(5)]);

    expect(ofKind(run(sim, 130, aim(1, 0, 0), use(1, SHOT)), 'hit')).toHaveLength(1);
  });

  it('costs no arrow when the draw is broken off', () => {
    const sim = range([{ stats: STURDY, skills: [STAB] }, archer(1.6)]);

    play(sim, 100, { 2: [use(1, SHOT)], 3: [use(0, STAB)] });

    expect(arrowsOf(sim, 1)).toBe(12);
  });
});

describe('what an arrow meets', () => {
  it('hits the first body on its line, friend or foe, and never its archer', () => {
    const friend: Placed = { stats: { ...GOBLIN, health: 1000 }, x: 3, facing: 180 };
    const cast: Placed[] = [{ stats: STURDY }, friend, archer(6)];
    // However they are listed.
    for (const order of [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ]) {
      const sim = range(order.map((who) => cast[who] ?? {}));
      const [him, it, bow] = [0, 1, 2].map((who) => order.indexOf(who)) as [number, number, number];

      const events = run(sim, 100, aim(bow, 0, 0), use(bow, SHOT));

      expect(ofKind(events, 'hit')).toMatchObject([{ character: it, by: bow }]);
      expect(health(sim, him)).toBe(STURDY.health);
      expect(health(sim, bow)).toBe(45);
    }
  });

  it('does its harm though its archer has died meanwhile', () => {
    const sim = range([
      { stats: STURDY },
      archer(8, 0, { stats: { ...ARCHER, health: 5 } }),
      { stats: STURDY, skills: [STAB], x: 9.2, facing: 180 },
    ]);
    // It lands 20 ticks after it was loosed, and the Stab 24 after it began.
    const events = play(sim, 120, {
      2: [aim(1, 0, 0), use(1, SHOT)],
      [LOOSED - 18]: [use(2, STAB)],
    });

    const [died] = ofKind(events, 'died');
    const [hit] = ofKind(events, 'hit').filter(({ by }) => by === 1);
    expect(died).toMatchObject({ character: 1 });
    expect(hit).toMatchObject({ character: 0, damage: 12 });
    expect(hit?.tick).toBeGreaterThan(died?.tick ?? NaN);
  });

  it('flies on past the dead', () => {
    const frail = { ...GOBLIN, side: 'adventurers' as const, health: 1 };
    const sim = range([{ stats: STURDY, x: -4 }, { stats: frail }, archer(5)]);
    // The first shot kills the one in front, who falls where the archer goes on aiming.
    const first = run(sim, 200, aim(2, 0, 0), use(2, SHOT));
    expect(ofKind(first, 'died')).toMatchObject([{ character: 1 }]);

    const second = run(sim, 200, use(2, SHOT));

    expect(ofKind(second, 'hit')).toMatchObject([{ character: 0 }]);
  });

  it('is told where it struck stone, and nobody is hurt behind it', () => {
    const wall = box(3, 0, 0.5, 4);
    const world = new FakeWorld([wall]);
    const sim = range([{ stats: STURDY }, archer(6)], {
      world,
      rules: rulesWith({ survives: { body: 1, stone: 1 } }),
    });

    const events = run(sim, 100, aim(1, 0, 0), use(1, SHOT));

    expect(ofKind(events, 'hit')).toEqual([]);
    const [struck] = ofKind(events, 'struck');
    expect(struck).toMatchObject({ by: 1, broke: false });
    expect(struck?.at.x).toBeCloseTo(3.25 + 0.02, 2);
    expect(inState(sim, 'stuck')).toHaveLength(1);
  });

  it('flies over what is lower than it', () => {
    const world = new FakeWorld([box(3, 0, 0.5, 4, 0.5)]);
    const sim = range([{ stats: STURDY }, archer(6)], { world });

    expect(ofKind(run(sim, 100, aim(1, 0, 0), use(1, SHOT)), 'hit')).toHaveLength(1);
  });

  it('comes down to the floor after its range', () => {
    const sim = range([{ x: 0, z: 20 }, archer(6)], {
      rules: rulesWith({ survives: { body: 1, stone: 1 } }),
    });

    const events = run(sim, 200, use(1, SHOT));

    expect(ofKind(events, 'struck')).toHaveLength(1);
    const [arrow] = inState(sim, 'lying');
    expect(arrow?.position.x).toBeCloseTo(6 - 18, 6);
    expect(arrow?.position.y).toBeLessThan(0.05);
  });

  it('never passes a box', async () => {
    let stopped = 0;
    await fc.assert(
      fc.property(
        fc.array(
          fc.record({
            x: between(-7, 7),
            z: between(-7, 7),
            a: between(1, 4),
            b: between(1, 4),
            h: between(0.5, 2.5),
          }),
          { minLength: 4, maxLength: 10 },
        ),
        between(0, 360),
        fc.integer({ min: 1, max: 1e6 }),
        (drawn, facing, seed) => {
          // None on top of the archer.
          const boxes = drawn
            .filter(({ x, z, a, b }) => Math.abs(x) - a / 2 > 0.5 || Math.abs(z) - b / 2 > 0.5)
            .map(({ x, z, a, b, h }) => box(x, z, a, b, h));
          const world = new FakeWorld(boxes);
          const bow = archer(0, 0, { facing, skills: [SCATTERED, STAB] });
          const sim = range([bow, { x: 40 }], { world, seed });
          let from = { x: 0, y: 1.05, z: 0 };
          step(sim, [use(0, SHOT)]);
          for (let tick = 0; tick < 130; tick += 1) {
            step(sim);
            const arrow = arrowsIn(sim).find(({ state }) => state !== 'quiver');
            if (!arrow) continue;
            if (arrow.state === 'flight') {
              if (!world.lineOfSight(from, arrow.position)) expect.fail('it went through a box');
              from = { ...arrow.position };
              continue;
            }
            // At rest it is in no box.
            if (
              !world.lineOfSight(arrow.position, { ...arrow.position, y: arrow.position.y + 1e-6 })
            )
              expect.fail('it lies in a box');
            if (arrow.flown < 17.9) stopped += 1;
            break;
          }
        },
      ),
      RUNS,
    );
    expect(stopped).toBeGreaterThan(20);
  });
});

describe('a quiver', () => {
  it('never goes below 0, and the 13th shot is refused', () => {
    const sim = range([{ stats: STURDY, z: 20 }, archer(6)]);
    for (let shot = 1; shot <= 12; shot += 1) {
      const events = run(sim, 180, use(1, SHOT));
      expect(ofKind(events, 'loosed')).toHaveLength(1);
      expect(arrowsOf(sim, 1)).toBe(12 - shot);
    }

    expect(refusalOf(sim, 1, 'goblin-shot')).toBe('supplies');
    expect(ofKind(run(sim, 180, use(1, SHOT)), 'refused')).toMatchObject([
      { skill: 'goblin-shot', reason: 'supplies' },
    ]);
    expect(arrowsOf(sim, 1)).toBe(0);
  });

  it('of 10,000 arrows about half survive a body and a quarter stone', () => {
    const supplies = { ammunition: [{ kind: 'arrow', count: 5000, most: 5000 }], bandages: 0 };
    const quiver = { ...ARCHER, supplies };
    const survivors = (
      characters: Placed[],
      state: 'lying' | 'stuck',
      world = new FakeWorld([]),
    ) => {
      const sim = range(
        characters.map((one) => (one.stats === ARCHER ? { ...one, stats: quiver } : one)),
        { world },
      );
      // All in the air at once.
      for (const arrow of arrowsIn(sim)) {
        Object.assign(arrow, { state: 'flight', skill: 'goblin-shot', way: { x: -1, y: 0, z: 0 } });
        arrow.position.y = 0.9;
      }
      run(sim, 40);
      expect(inState(sim, 'flight')).toEqual([]);
      return inState(sim, state).length / 5000;
    };

    const immortal = { ...WARRIOR, health: 1e9 };
    expect(survivors([{ stats: immortal }, archer(3)], 'lying')).toBeCloseTo(0.5, 1);
    const wall = new FakeWorld([box(0, 0, 0.5, 4)]);
    expect(survivors([{ x: 0, z: 20 }, archer(3)], 'stuck', wall)).toBeCloseTo(0.25, 1);
  });
});

describe('a hand', () => {
  const KEPT = rulesWith({ survives: { body: 1, stone: 1 } });

  /** A Warrior who would take an arrow up. */
  const PICKER = taking(STURDY, [STAB]);

  it('picks up what lies within its reach in 0.6 s', () => {
    const sim = range([PICKER, archer(6)], { rules: KEPT });
    run(sim, 100, aim(1, 0, 0), use(1, SHOT));

    const events = run(sim, 40, interact(0));

    expect(ofKind(events, 'took')).toMatchObject([{ character: 0, item: 'arrow', tick: 102 + 36 }]);
    expect(arrowsOf(sim, 0)).toBe(1);
    expect(arrowsOf(sim, 1)).toBe(11);
  });

  it('stands still meanwhile, and takes nothing when it is staggered or dodges', () => {
    const scene = () => {
      const sim = range([PICKER, archer(6)], { rules: KEPT });
      run(sim, 100, aim(1, 0, 0), use(1, SHOT));
      return sim;
    };
    const walks = scene();
    run(walks, 1, interact(0), move(0, 1, 0));
    const { x } = walks.characters[0]?.position ?? { x: NaN };
    run(walks, 20);
    expect(actionOf(walks, 0).kind).toBe('interact');
    expect(walks.characters[0]?.position.x).toBe(x);

    // The other's Stab lands before the hand closes.
    const struck = range([PICKER, archer(1.5)], { rules: KEPT });
    const [arrow] = arrowsIn(struck);
    if (!arrow) throw new Error('There is no arrow');
    Object.assign(arrow, { state: 'lying', owner: -1 });
    Object.assign(arrow.position, { x: 0.4, y: 0.02, z: 0 });
    const events = run(struck, 90, interact(0), use(1, STAB));
    expect(ofKind(events, 'staggered')).toMatchObject([{ character: 0 }]);
    expect(ofKind(events, 'took')).toEqual([]);
    expect(arrow.state).toBe('lying');

    const dodges = scene();
    run(dodges, 10, interact(0));
    run(dodges, 60, dodge(0));
    expect(arrowsOf(dodges, 0)).toBe(0);
    expect(inState(dodges, 'lying')).toHaveLength(1);
  });

  it('is refused when there is nothing, behind it too, and when a wall is between', () => {
    const empty = range([PICKER, archer(6)], { rules: KEPT });
    expect(ofKind(run(empty, 2, interact(0)), 'refused')).toMatchObject([
      { character: 0, skill: 'interact', reason: 'nothing' },
    ]);

    const put = (x: number, boxes: Box[] = []) => {
      const sim = range([PICKER, archer(6)], {
        rules: KEPT,
        world: new FakeWorld(boxes),
      });
      const [arrow] = arrowsIn(sim);
      if (!arrow) throw new Error('There is no arrow');
      Object.assign(arrow, { state: 'lying', owner: -1 });
      Object.assign(arrow.position, { x, y: 0.02, z: 0 });
      return ofKind(run(sim, 40, interact(0)), 'took').length;
    };
    expect(put(1.4)).toBe(1);
    expect(put(1.6)).toBe(0);
    expect(put(-1)).toBe(0);
    expect(put(-0.4)).toBe(1);
    expect(put(1.4, [box(1, 0, 0.2, 4)])).toBe(0);
  });

  it('of two as near the same one has it, and of two arrows as near takes the same', () => {
    const lay = (sim: ReturnType<typeof range>, ...at: number[]) => {
      for (const [index, z] of at.entries()) {
        const arrow = arrowsIn(sim)[index];
        if (!arrow) throw new Error('There is no arrow');
        Object.assign(arrow, { state: 'lying', owner: -1 });
        Object.assign(arrow.position, { x: 0, y: 0.02, z });
      }
    };
    for (const first of [true, false]) {
      const [west, east] = [archer(-1, 0, { facing: 0 }), archer(1, 0)];
      const sim = range(first ? [west, east] : [east, west], { rules: KEPT });
      lay(sim, 0);
      const events = run(sim, 40, interact(0), interact(1));
      expect(ofKind(events, 'took')).toMatchObject([{ character: first ? 0 : 1 }]);

      const one = range([archer(-1, 0, { facing: 0 }), { x: 40 }], { rules: KEPT });
      lay(one, ...(first ? [-0.5, 0.5] : [0.5, -0.5]));
      run(one, 40, interact(0));
      expect(inState(one, 'lying').map(({ position }) => position.z)).toEqual([0.5]);
    }
  });

  it('of two that close on one arrow the nearer has it, however they are listed', () => {
    for (const first of [true, false]) {
      const near = archer(-0.5, 0, { facing: 0 });
      const far = archer(1, 0);
      const sim = range(first ? [near, far] : [far, near], { rules: KEPT });
      const [arrow] = arrowsIn(sim);
      if (!arrow) throw new Error('There is no arrow');
      Object.assign(arrow, { state: 'lying', owner: -1 });
      Object.assign(arrow.position, { x: 0, y: 0.02, z: 0 });

      const events = run(sim, 40, interact(0), interact(1));

      expect(ofKind(events, 'took')).toMatchObject([{ character: first ? 0 : 1 }]);
    }
  });
});

it('an arrow in the dark is seen by nobody, and one in the light is', () => {
  const sim = range([{ stats: STURDY }, archer(12)]);
  // Without a light he sees 6 m.
  expect(seesPlace(sim, 0, { x: 5.9, y: 0.02, z: 0 })).toBe(true);
  expect(seesPlace(sim, 0, { x: 6.1, y: 0.02, z: 0 })).toBe(false);
  expect(seesPlace(sim, 0, { x: -3, y: 0.02, z: 0 })).toBe(false);
  expect(seesPlace(sim, 0, { x: -1.5, y: 0.02, z: 0 })).toBe(true);
});

describe('over random fights with bows', () => {
  const orders = fc.array(
    fc.record({
      who: fc.nat(3),
      act: fc.constantFrom(
        'shoot',
        'shoot',
        'shoot',
        'hand',
        'hand',
        'go',
        'stand',
        'guard',
        'dodge',
        'stab',
      ),
      way: between(0, 360),
      wait: fc.integer({ min: 1, max: 40 }),
    }),
    { minLength: 40, maxLength: 80 },
  );
  type Orders = typeof orders extends fc.Arbitrary<infer T> ? T : never;
  const cast: Placed[] = [
    // The two Warriors never shoot, but their hands take arrows up.
    taking({ ...STURDY, health: 200 }, [STAB]),
    { ...taking({ ...STURDY, health: 200 }, [STAB]), x: -2, z: 2 },
    archer(4, 1, { stats: { ...ARCHER, health: 200 }, skills: [SCATTERED, STAB] }),
    archer(4, -2, { stats: { ...ARCHER, health: 200 }, skills: [SCATTERED, STAB] }),
  ];
  const commandOf = ({ who, act, way }: Orders[number]): Command[] => {
    const x = Math.cos((way * Math.PI) / 180);
    const z = Math.sin((way * Math.PI) / 180);
    if (act === 'shoot')
      return [
        ...(way < 180 ? [aim(who, 0, 0)] : [aim(who, -2, 2)]),
        use(who, who > 1 ? SHOT : STAB),
      ];
    if (act === 'stab') return [use(who, STAB)];
    if (act === 'hand') return [interact(who)];
    if (act === 'go') return [move(who, x, z)];
    if (act === 'guard') return [guard(who, way > 180)];
    if (act === 'dodge') return [dodge(who)];
    return [move(who, 0, 0)];
  };

  it('the arrows of a run are as many at the end as at the start, and it replays', async () => {
    let loosed = 0;
    let took = 0;
    let hits = 0;
    await fc.assert(
      fc.property(orders, fc.integer({ min: 1, max: 1e6 }), (given, seed) => {
        const world = new FakeWorld([box(1, -1, 0.5, 1)]);
        const [sim, again] = [0, 1].map(() =>
          range(cast, { world, seed, rules: rulesWith({ survives: { body: 1, stone: 0.8 } }) }),
        ) as [ReturnType<typeof range>, ReturnType<typeof range>];
        for (const order of given) {
          for (let tick = 0; tick < order.wait; tick += 1) {
            const commands = tick === 0 ? commandOf(order) : [];
            step(sim, commands);
            step(again, commands);
            loosed += ofKind(sim.events, 'loosed').length;
            took += ofKind(sim.events, 'took').length;
            hits += ofKind(sim.events, 'hit').filter(({ skill }) => skill === SHOT.id).length;
            for (const { state, owner } of arrowsIn(sim)) {
              if ((state === 'quiver' || state === 'flight') !== owner >= 0)
                expect.fail(`one that is ${state} belongs to ${String(owner)}`);
            }
          }
        }
        expect(arrowsIn(sim)).toHaveLength(24);
        expect(hashSim(sim)).toBe(hashSim(again));
      }),
      RUNS,
    );
    expect(Math.min(loosed, took, hits), String([loosed, took, hits])).toBeGreaterThan(20);
  });

  it('two arrows that strike stone on one tick fare alike whoever loosed first', () => {
    const wall = new FakeWorld([box(0, 0, 0.5, 9)]);
    const states = (order: number[], seed: number) => {
      const two = [archer(4, 1), archer(4, -1)];
      const sim = range([...order.map((who) => two[who] ?? {}), { x: -6 }], { world: wall, seed });
      const events = run(sim, 120, use(0, SHOT), use(1, SHOT));
      const struck = ofKind(events, 'struck');
      expect(struck[0]?.tick).toBe(struck[1]?.tick);
      return struck.map(({ at, broke }) => `${String(at.z)} ${String(broke)}`).sort();
    };

    const drawn = Array.from({ length: 20 }, (_, index) => states([0, 1], index + 1));

    expect(Array.from({ length: 20 }, (_, index) => states([1, 0], index + 1))).toEqual(drawn);
    // One of the two broke and the other did not, in some of them.
    expect(drawn.filter(([a, b]) => a?.endsWith('true') !== b?.endsWith('true'))).not.toEqual([]);
  });

  it('two archers who loose on one tick do so alike whoever is listed first', () => {
    const after = (order: number[]) => {
      const sim = range(
        order.map((who) => cast[who] ?? {}),
        { seed: 5 },
      );
      const id = (who: number) => order.indexOf(who);
      const events = run(
        sim,
        150,
        aim(id(2), 0, 0),
        use(id(2), SHOT),
        aim(id(3), 0, 0),
        use(id(3), SHOT),
      );
      return {
        hits: ofKind(events, 'hit')
          .map(({ character, by, tick }) => [order[character], order[by], tick])
          .sort(),
        health: [0, 1, 2, 3].map((who) => health(sim, id(who))),
        rest: arrowsIn(sim)
          .filter(({ state }) => state !== 'quiver')
          .map(({ state, position: { x, z } }) => `${state} ${String(x)} ${String(z)}`)
          .sort(),
      };
    };
    expect(after([3, 2, 1, 0])).toEqual(after([0, 1, 2, 3]));
    expect(after([1, 3, 0, 2])).toEqual(after([0, 1, 2, 3]));
  });
});

it('refuses a run whose arrows or whose skill have no ammunition', () => {
  expect(() => range([{}, archer(6)], { rules: { ...rulesWith(), ammunition: {} } })).toThrow(
    /no ammunition 'arrow'/,
  );
  expect(() => range([{}, archer(6, 0, { skills: [STAB] })])).toThrow(/no skill that looses/);
  expect(ARROW.id).toBe(SHOT.ammunition);
});
