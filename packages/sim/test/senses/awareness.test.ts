// The stages of awareness and what is remembered, along the arrows of decision 17.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createSim, describeSenses, hasNoticed, type Sim, type Stage, step } from '../../src';
import { senseHit, stepSenses } from '../../src/senses';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, GOBLIN, open, RULES, RUNS, spawn, WARRIOR } from '../fixtures';
import { ARENA, block, orders, walk } from '../walks';
import { inside, known, lightOver, put, sceneOf, sense } from './scenes';

/**
 * What the goblin, at its post at the origin and facing +x, may get from the Warrior. Each places the
 * Warrior and states the noise it makes.
 */
const SITUATIONS = {
  seen: { x: 4, noise: 0 },
  heard: { x: -5, noise: 6 },
  both: { x: 4, noise: 6 },
  nothing: { x: -20, noise: 0 },
} as const;
type Situation = keyof typeof SITUATIONS;

/** A Warrior who notices nothing, so that every event is the goblin's. */
const OBLIVIOUS = {
  ...WARRIOR,
  hearing: 0,
  sight: { cone: 0, lit: 0, dark: 0, around: 0, flame: 0, readsLate: 0 },
};

const watcher = () =>
  sceneOf({
    characters: [spawn(GOBLIN, 0, 0, 0, 'brain'), spawn(OBLIVIOUS, -20, 0, 0)],
  });

/** `ticks` ticks in one situation. Returns the goblin's stage after them. */
function spend(sim: Sim, situation: Situation, ticks: number): Stage {
  const { x, noise } = SITUATIONS[situation];
  put(sim, 1, x, 0);
  for (let tick = 0; tick < ticks; tick += 1) sense(sim, [0, noise]);
  return known(sim, 0, 1).stage;
}

/** Puts the goblin away from its post, or back. */
function away(sim: Sim, far: number): void {
  put(sim, 0, 0, far);
}

/** The arrows that a tick of the senses may take. */
const BY_SENSES = [
  'unaware>suspicious',
  'suspicious>alerted',
  'suspicious>searching',
  'alerted>searching',
  'searching>suspicious',
  'searching>gaveUp',
  'gaveUp>suspicious',
  'gaveUp>unaware',
];
/** A hit goes to alerted from anywhere. */
const BY_HIT = ['unaware>alerted', 'suspicious>alerted', 'searching>alerted', 'gaveUp>alerted'];

// Thousands of ticks each: quick alone, and several times slower beside the rest of `make check`.
describe('awareness', () => {
  it.each(['seen', 'heard', 'both'] as const)('turns suspicious on the first tick: %s', (what) => {
    const sim = watcher();

    expect(spend(sim, what, 1)).toBe('suspicious');
    expect(sim.events).toEqual([{ kind: 'noticed', character: 0, other: 1, stage: 'suspicious' }]);
  });

  it('is alerted on the 30th tick of seeing, broken or not', () => {
    const sim = watcher();

    expect(spend(sim, 'seen', 20)).toBe('suspicious');
    expect(spend(sim, 'heard', 60)).toBe('suspicious');
    expect(spend(sim, 'seen', 9)).toBe('suspicious');
    expect(spend(sim, 'seen', 1)).toBe('alerted');
  });

  it('is never alerted by hearing alone', () => {
    expect(spend(watcher(), 'heard', 600)).toBe('suspicious');
  });

  it('searches after 90 ticks without contact, gives up after 8 s of that', () => {
    const sim = watcher();
    away(sim, 3);
    spend(sim, 'seen', 30);

    expect(spend(sim, 'nothing', 89)).toBe('alerted');
    expect(spend(sim, 'nothing', 1)).toBe('searching');
    expect(spend(sim, 'nothing', 479)).toBe('searching');
    expect(spend(sim, 'nothing', 1)).toBe('gaveUp');
    expect(spend(sim, 'nothing', 600)).toBe('gaveUp');

    away(sim, 0.31);
    expect(spend(sim, 'nothing', 1)).toBe('gaveUp');
    away(sim, 0.3);
    expect(spend(sim, 'nothing', 1)).toBe('unaware');
    // Unaware again, it remembers nothing.
    expect(known(sim, 0, 1)).toMatchObject({ sense: 'none', tick: 0, place: { x: 0, y: 0, z: 0 } });
    expect(sim.events).toEqual([{ kind: 'noticed', character: 0, other: 1, stage: 'unaware' }]);
  });

  it('gets no further than searching from a glimpse that is not followed up', () => {
    const sim = watcher();
    away(sim, 3);
    spend(sim, 'seen', 1);

    expect(spend(sim, 'nothing', 89)).toBe('suspicious');
    expect(spend(sim, 'nothing', 1)).toBe('searching');
  });

  it.each([
    ['searching', 90, 'heard'],
    ['searching', 90, 'seen'],
    ['gaveUp', 570, 'heard'],
    ['gaveUp', 570, 'seen'],
  ] as const)('is suspicious again on contact while %s: %i, %s', (stage, quiet, contact) => {
    const sim = watcher();
    away(sim, 3);
    spend(sim, 'seen', 30);
    expect(spend(sim, 'nothing', quiet)).toBe(stage);

    expect(spend(sim, contact, 1)).toBe('suspicious');
    // Seeing counts from the start again: 30 ticks of it, the first contact among them.
    const seen = contact === 'seen' ? 1 : 0;
    expect(spend(sim, 'seen', 29 - seen)).toBe('suspicious');
    expect(spend(sim, 'seen', 1)).toBe('alerted');
  });

  it('keeps the place, the tick and the sense, and of a seen one the facing too', () => {
    const sim = watcher();
    put(sim, 1, 4, 1, 90);
    sense(sim);

    expect(known(sim, 0, 1)).toMatchObject({
      seen: true,
      sense: 'sight',
      tick: 1,
      place: { x: 4, y: 0, z: 1 },
      facing: { x: expect.closeTo(0, 12) as number, z: 1 },
      action: 'none',
      phase: 'none',
    });

    put(sim, 1, -5, 1, 90);
    sense(sim, [0, 6]);

    expect(known(sim, 0, 1)).toMatchObject({
      seen: false,
      heard: true,
      sense: 'hearing',
      tick: 2,
      place: { x: -5, y: 0, z: 1 },
      // One who is only heard gives its place only.
      facing: { x: 0, z: 0 },
      action: 'none',
      phase: 'none',
    });

    put(sim, 1, -9, 0);
    sense(sim);

    expect(known(sim, 0, 1)).toMatchObject({
      seen: false,
      heard: false,
      sense: 'hearing',
      tick: 2,
      place: { x: -5, y: 0, z: 1 },
    });
  });

  it('has noticed only what it sees or hears now', () => {
    const sim = watcher();
    expect(hasNoticed(sim, 0, 1)).toBe(false);
    spend(sim, 'seen', 40);
    expect(hasNoticed(sim, 0, 1)).toBe(true);
    expect(describeSenses(sim, 0).noticed).toEqual([1]);

    expect(spend(sim, 'nothing', 1)).toBe('alerted');
    expect(hasNoticed(sim, 0, 1)).toBe(false);
    expect(hasNoticed(sim, 0, 0)).toBe(false);
    expect(describeSenses(sim, 0).noticed).toEqual([]);
  });

  it.each([
    ['unaware', 0, 0],
    ['suspicious', 1, 0],
    ['searching', 30, 90],
    ['gaveUp', 30, 570],
  ] as const)(
    'is alerted at once by a hit while %s, and learns where it came from',
    (stage, seen, quiet) => {
      const sim = watcher();
      away(sim, 3);
      spend(sim, 'seen', seen);
      spend(sim, 'nothing', quiet);
      expect(known(sim, 0, 1).stage).toBe(stage);
      put(sim, 1, -1.9, 7);
      inside(sim).events.length = 0;

      senseHit(inside(sim), 0, 1);

      expect(known(sim, 0, 1)).toMatchObject({
        stage: 'alerted',
        sense: 'hit',
        tick: sim.tick,
        place: { x: -1.9, y: 0, z: 7 },
      });
      expect(sim.events).toEqual([{ kind: 'noticed', character: 0, other: 1, stage: 'alerted' }]);
      // It then has 90 ticks without contact before it searches.
      expect(spend(sim, 'nothing', 89)).toBe('alerted');
      expect(spend(sim, 'nothing', 1)).toBe('searching');
    },
  );

  it('remembers a hit as a hit on its tick, though it sees and hears who landed it', () => {
    // Three metres apart, face to face, and both as loud as fighting.
    const sim = sceneOf();
    const running = inside(sim);
    // The order of `step`: the hits of a tick and then its senses.
    running.tick += 1;
    for (const character of running.characters) character.noise = 20;
    senseHit(running, 0, 1);
    stepSenses(running);
    expect(known(sim, 0, 1)).toMatchObject({ stage: 'alerted', sense: 'hit', seen: true });

    sense(sim, [20, 20]);
    expect(known(sim, 0, 1)).toMatchObject({ stage: 'alerted', sense: 'sight' });
  });

  it('gives no second event for a second hit', () => {
    const sim = watcher();
    senseHit(inside(sim), 0, 1);
    inside(sim).events.length = 0;
    senseHit(inside(sim), 0, 1);

    expect(sim.events).toEqual([]);
  });

  it.each([0, 1])('notices nothing once dead, and nobody notices the dead: %i dies', (id) => {
    // Three metres apart, face to face, and both as loud as fighting.
    const sim = sceneOf();
    const dead = inside(sim).characters[id];
    if (!dead) throw new Error('No character');
    dead.dead = true;
    sense(sim, [20, 20]);
    senseHit(inside(sim), id, 1 - id);

    expect(known(sim, 0, 1)).toMatchObject({ seen: false, heard: false, stage: 'unaware' });
    expect(known(sim, 1, 0)).toMatchObject({ seen: false, heard: false, stage: 'unaware' });
    expect(sim.events).toEqual([]);
  });

  it('changes stage only along the arrows of decision 17, and tells of each change', async () => {
    const walked = new Map<string, number>();
    const stint = fc.record({
      what: fc.constantFrom<Situation | 'hit'>('seen', 'heard', 'both', 'nothing', 'hit'),
      ticks: fc.oneof(
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 80, max: 120 }),
        fc.integer({ min: 450, max: 600 }),
      ),
      away: fc.boolean(),
    });

    await fc.assert(
      fc.property(fc.array(stint, { minLength: 1, maxLength: 20 }), (script) => {
        const sim = watcher();
        let stage = known(sim, 0, 1).stage;
        const check = (arrows: readonly string[]) => {
          const next = known(sim, 0, 1).stage;
          const told = sim.events;
          if (next === stage) {
            expect(told).toEqual([]);
          } else {
            const arrow = `${stage}>${next}`;
            expect(arrows).toContain(arrow);
            const key = arrows === BY_HIT ? `hit ${arrow}` : arrow;
            walked.set(key, (walked.get(key) ?? 0) + 1);
            expect(told).toEqual([{ kind: 'noticed', character: 0, other: 1, stage: next }]);
          }
          stage = next;
          inside(sim).events.length = 0;
        };

        for (const each of script) {
          away(sim, each.away ? 1 : 0);
          if (each.what === 'hit') {
            senseHit(inside(sim), 0, 1);
            check(BY_HIT);
            continue;
          }
          for (let tick = 0; tick < each.ticks; tick += 1) {
            spend(sim, each.what, 1);
            check(BY_SENSES);
          }
        }
      }),
      { ...RUNS, numRuns: 200 },
    );

    console.log(`arrows walked: ${JSON.stringify(Object.fromEntries(walked))}`);
    expect([...walked.keys()].sort()).toEqual(
      [...BY_SENSES, ...BY_HIT.map((arrow) => `hit ${arrow}`)].sort(),
    );
  });

  it('stays unaware for ever of one it neither sees nor hears', async () => {
    const quiet = { ticks: 0, moving: 0 };
    await fc.assert(
      fc.property(orders, fc.boolean(), (given, sneaks) => {
        // A wall across the arena, too high to see over. The Warrior stands or sneaks behind it.
        const world = new FakeWorld([...ARENA.boxes, block(-0.2, 0.2, -5, 5)]);
        const sim = createSim({
          seed: 1,
          world,
          lights: [lightOver(2.5, 0, 1.8, 3)],
          rules: RULES,
          characters: [spawn(GOBLIN, -3, 0, 0, 'brain'), spawn(WARRIOR, 3, 0, 180)],
        });
        const behind = given.map((order) => ({
          ...order,
          who: 1,
          goal: 'way' as const,
          pace: 'sneak' as const,
          stand: !sneaks || order.stand,
        }));
        walk(sim, behind, ARENA.spots, () => {
          quiet.ticks += 1;
          if ((inside(sim).characters[1]?.noise ?? 0) > 0) quiet.moving += 1;

          expect(known(sim, 0, 1)).toMatchObject({
            stage: 'unaware',
            sense: 'none',
            tick: 0,
            place: { x: 0, y: 0, z: 0 },
          });
          expect(sim.events).toEqual([]);
        });
      }),
      RUNS,
    );
    expect(quiet.moving).toBeGreaterThan(1000);
    expect(quiet.ticks - quiet.moving).toBeGreaterThan(1000);
  });

  it('knows as little of one it neither sees nor hears, whatever that one does', async () => {
    const behindWall = () =>
      createSim({
        seed: 1,
        world: new FakeWorld([...ARENA.boxes, block(-0.2, 0.2, -5, 5)]),
        lights: [lightOver(2.5, 0, 1.8, 3)],
        rules: RULES,
        characters: [spawn(GOBLIN, -3, 0, 0, 'brain'), spawn(WARRIOR, 3, 0, 180)],
      });
    await fc.assert(
      fc.property(orders, (given) => {
        const sim = behindWall();
        const still = behindWall();
        const sneaking = given.map((order) => ({
          ...order,
          who: 1,
          goal: 'way' as const,
          pace: 'sneak' as const,
        }));
        walk(sim, sneaking, ARENA.spots, () => {
          step(still);
          expect(inside(sim).senses[0]).toEqual(inside(still).senses[0]);
        });
      }),
      RUNS,
    );
  });

  it('remembers the place at the last tick of contact, never a later one', async () => {
    const met = { contact: 0, lost: 0, movedSince: 0, seen: 0, heard: 0, both: 0, neither: 0 };
    await fc.assert(
      fc.property(orders, between(0, 360), between(0, 360), (given, first, second) => {
        const sim = createSim({
          seed: 1,
          world: new FakeWorld(ARENA.boxes),
          lights: [],
          rules: RULES,
          characters: [spawn(WARRIOR, -2, -2, first), spawn(GOBLIN, 2, 2.5, second, 'brain')],
        });
        const last: ({ tick: number; x: number; z: number } | null)[] = [null, null];
        walk(sim, given, ARENA.spots, () => {
          for (const observer of [0, 1]) {
            const other = 1 - observer;
            const { seen, heard, place, tick, stage } = known(sim, observer, other);
            const position = inside(sim).characters[other]?.position;
            if (!position) continue;
            met[seen ? (heard ? 'both' : 'seen') : heard ? 'heard' : 'neither'] += 1;
            if (seen || heard) {
              last[observer] = { tick: sim.tick, x: position.x, z: position.z };
              met.contact += 1;
            }
            const then = last[observer];
            if (!then || stage === 'unaware') continue;
            expect({ tick, x: place.x, z: place.z }).toEqual(then);
            if (!seen && !heard) {
              met.lost += 1;
              if (position.x !== then.x || position.z !== then.z) met.movedSince += 1;
            }
          }
        });
      }),
      RUNS,
    );
    console.log(`contact over random walks, ticks per observer: ${JSON.stringify(met)}`);
    for (const kind of ['seen', 'heard', 'both', 'neither', 'movedSince'] as const) {
      expect(met[kind], kind).toBeGreaterThan(1000);
    }
  });

  it('notices nobody at the first tick of a world with nobody to notice', () => {
    const sim = createSim({
      seed: 1,
      world: open,
      lights: [],
      rules: RULES,
      characters: [spawn(GOBLIN, 0, 0)],
    });
    step(sim);

    expect(describeSenses(sim, 0)).toMatchObject({ noticed: [], others: [null] });
  });
});
