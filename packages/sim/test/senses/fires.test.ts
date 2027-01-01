// What the senses keep of the fires that a character has seen, and what they hand its brain.
// docs/design/senses.md says the same in words.
import { describe, expect, it } from 'vitest';

import { type BurnablePlacement, createSim, hashSim, type Sim, step } from '../../src';
import { give } from '../../src/effects';
import { knowsFires } from '../../src/senses';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box, Point } from '../../src/world-query';
import {
  barrel,
  boxOf,
  FLAME,
  FLOOR,
  HEIGHT,
  kindle,
  type Options,
  pyre,
  scene,
  SCORCHING,
  setup,
} from '../combat/fire';
import { GOBLIN, placed, type Placed, WARRIOR } from '../combat/fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import { utility } from './scenes';

/** A barrel that burns for so many seconds. */
const lasting = (x: number, seconds: number, z = 0): BurnablePlacement =>
  barrel(x, z, 0, { lasts: seconds });

/** Across the floor at z = 3: nobody beyond it sees the barrel at the origin. */
const WALL: Box = { centre: { x: 0, y: 2, z: 3 }, size: { x: 6, y: 4, z: 0.5 } };
const NEAR: Point = { x: 5, y: 0, z: 0 };
const HIDDEN: Point = { x: 0, y: 0, z: 6 };

const standing = ({ x, z }: Point, stats = GOBLIN): Placed => ({ stats, x, z, facing: 180 });

const run = (sim: Sim): RunningSim => sim as RunningSim;
const flameOf = (sim: Sim, thing = 0): Point => run(sim).burnables?.flames[thing] ?? expect.fail();

/** What a character keeps of the fires, without the places of which it keeps none. */
const keptBy = (sim: Sim, id = 0) =>
  (run(sim).flames?.known[id] ?? [])
    .filter(({ seenAt }) => seenAt > 0)
    .map((each) => ({ ...each }));

function moveTo(sim: Sim, id: number, { x, z }: Point): void {
  Object.assign(sim.characters[id]?.position ?? expect.fail(), { x, z });
}

const ticks = (sim: Sim, count: number): void => {
  for (let tick = 0; tick < count; tick += 1) step(sim);
};

/** Characters who stand and look, and the things of a run about them. */
const watching = (characters: readonly Placed[], options: Options = {}): Sim =>
  scene(characters, { torches: [], boxes: [FLOOR, WALL], ...options });

describe('a fire that is seen', () => {
  it('is known by its place from that tick, and not behind a wall', () => {
    const sim = watching([standing(NEAR), standing(HIDDEN)], { burnables: [lasting(0, 4)] });
    ticks(sim, 3);
    expect(keptBy(sim, 0)).toEqual([]);
    kindle(sim);

    step(sim);

    expect(keptBy(sim, 0)).toEqual([{ x: 0, y: FLAME, z: 0, since: sim.tick, seenAt: sim.tick }]);
    expect(keptBy(sim, 1)).toEqual([]);
    const seen = sim.tick;
    ticks(sim, 20);
    expect(keptBy(sim, 0)).toEqual([{ x: 0, y: FLAME, z: 0, since: seen, seenAt: sim.tick }]);
  });

  it('is handed to the brain one reaction after it was first seen', () => {
    const made = setup([standing(NEAR)], { torches: [], burnables: [lasting(0, 4)] });
    const [first] = made.characters;
    const sim = createSim({
      ...made,
      world: new FakeWorld(made.boxes),
      rules: SCORCHING,
      characters: [{ ...(first ?? expect.fail()), personality: utility(0.2) }],
    });
    const out = { count: 0, places: [0, 1, 2].map(() => ({ x: 0, y: 0, z: 0 })) };
    kindle(sim);
    step(sim);
    const since = sim.tick;
    const handed = (): number => {
      knowsFires(run(sim), 0, out);
      return out.count;
    };

    // A brain asks on the tick after the one that the senses have done.
    while (sim.tick - since < 12) {
      expect(handed(), `${String(sim.tick - since)} ticks on`).toBe(0);
      step(sim);
    }
    expect(handed()).toBe(1);
    expect(out.places[0]).toEqual({ x: 0, y: FLAME, z: 0 });
  });

  it('is known unseen to the side whose doing it is, and to no other', () => {
    const sim = watching(
      [standing(HIDDEN), standing({ ...HIDDEN, x: 1 }, WARRIOR), standing(NEAR, WARRIOR)],
      { burnables: [lasting(0, 4)] },
    );
    kindle(sim, 0, 2);

    step(sim);

    expect(keptBy(sim, 0)).toEqual([]);
    expect(keptBy(sim, 1)).toHaveLength(1);
    expect(keptBy(sim, 2)).toHaveLength(1);
  });

  it('is not learnt by the dead', () => {
    const sim = watching([standing(NEAR), standing({ x: -5, y: 0, z: 0 })]);
    Object.assign(run(sim).characters[1] ?? {}, { dead: true });
    kindle(sim);

    ticks(sim, 5);

    expect(keptBy(sim, 0)).toHaveLength(1);
    expect(keptBy(sim, 1)).toEqual([]);
  });

  it('is none where it burns on a creature', () => {
    const sim = watching([standing(NEAR), standing({ x: -5, y: 0, z: 0 })]);
    const burning = run(sim).characters[1] ?? expect.fail();
    const flames = run(sim).flames ?? expect.fail();
    flames.used = true;
    give(run(sim), run(sim).rules ?? expect.fail(), burning, 'burning', null);

    ticks(sim, 5);

    expect(sim.lights.some(({ burnsOn, lit }) => burnsOn === 1 && lit)).toBe(true);
    expect(keptBy(sim, 0)).toEqual([]);
  });
});

describe('a fire that is no longer there', () => {
  /** One that burns 2 s, and one far off that burns 20 s and is never lit: the longest of the run. */
  const things = [lasting(0, 2), lasting(12, 20, -12)];
  const LONGEST = 20 * 60;

  function lit(characters: readonly Placed[]): Sim {
    const sim = watching(characters, { burnables: things });
    kindle(sim);
    step(sim);
    return sim;
  }

  it('is forgotten on the tick on which one who watches it sees it go out', () => {
    const sim = lit([standing(NEAR)]);
    while (run(sim).burnables?.stage[0] === 'burning') {
      expect(keptBy(sim)).toHaveLength(1);
      step(sim);
    }

    expect(keptBy(sim)).toEqual([]);
  });

  it('is kept by one who turned a corner, until he sees the place', () => {
    const sim = lit([standing(NEAR)]);
    const seen = sim.tick;
    moveTo(sim, 0, HIDDEN);
    ticks(sim, 300);
    expect(run(sim).burnables?.stage[0]).toBe('burnt');
    expect(keptBy(sim)).toEqual([{ x: 0, y: FLAME, z: 0, since: seen, seenAt: seen }]);

    moveTo(sim, 0, NEAR);
    step(sim);

    expect(keptBy(sim)).toEqual([]);
  });

  it('is kept for as long as the longest thing of the run burns, and no longer', () => {
    const sim = lit([standing(NEAR)]);
    const seen = sim.tick;
    moveTo(sim, 0, HIDDEN);
    ticks(sim, LONGEST);
    expect(sim.tick - seen).toBe(LONGEST);
    expect(keptBy(sim)).toHaveLength(1);

    step(sim);

    expect(keptBy(sim)).toEqual([]);
  });

  it('is still stirred, as every lent light that has gone out', () => {
    const sim = watching([standing(NEAR)], { burnables: things, lights: [pyre(-15)] });
    kindle(sim);
    ticks(sim, 200);
    expect(run(sim).burnables?.stage[0]).toBe('burnt');
    // After the light of the pyre comes the first of those that are lent.
    expect(sim.lights[1]?.lit).toBe(false);

    const { places, count } = run(sim).stirred;

    expect([...places.subarray(0, count)]).toContain(1);
  });
});

describe('a light that goes on', () => {
  it('keeps since when the fire was first seen, on a thing near by', () => {
    const things = [lasting(0, 2), lasting(1.25, 8)];
    const sim = watching([standing(NEAR)], { burnables: things });
    kindle(sim, 0);
    kindle(sim, 1);
    step(sim);
    const since = sim.tick;
    expect(keptBy(sim)).toHaveLength(1);

    ticks(sim, 200);

    expect(keptBy(sim)).toEqual([{ x: 1.25, y: FLAME, z: 0, since, seenAt: sim.tick }]);
  });

  it('begins anew where it is lent to a fire further off', () => {
    const things = [lasting(0, 2), lasting(-6, 8)];
    const sim = watching([standing(NEAR)], { burnables: things });
    kindle(sim, 0);
    step(sim);
    // The second catches on the very tick on which the first goes out, and takes its light.
    while ((run(sim).burnables?.fuel[0] ?? 0) > 1) step(sim);
    kindle(sim, 1);

    step(sim);

    expect(run(sim).burnables?.stage[0]).toBe('burnt');
    expect(keptBy(sim)).toEqual([{ ...flameOf(sim, 1), since: sim.tick, seenAt: sim.tick }]);
  });
});

describe('what is kept of fires', () => {
  /** What each keeps, by who he is and not by his place in the list. */
  function kept(characters: readonly Placed[], burnables: readonly BurnablePlacement[]) {
    const sim = watching(characters, { burnables });
    for (const thing of burnables.keys()) kindle(sim, thing);
    ticks(sim, 30);
    return characters.map((each, id) => ({
      at: [each.x, each.z],
      kept: keptBy(sim, id).sort((a, b) => a.x - b.x),
    }));
  }

  it('is the same whichever way round the lists are', () => {
    const characters = [standing(NEAR), standing({ x: -5, y: 0, z: 1 }), standing(HIDDEN)];
    const things = [lasting(0, 4), lasting(-9, 4), lasting(9, 4)];

    const one = kept(characters, things);
    const other = kept([...characters].reverse(), [...things].reverse());

    expect([...other].reverse()).toEqual(one);
    expect(one[0]?.kept.length).toBeGreaterThan(1);
  });

  it('is seen where the light was first noted as that of a friend', () => {
    // Near enough that the light does not count as moved as it goes on.
    const sim = watching([standing(NEAR), standing(HIDDEN, WARRIOR)], {
      burnables: [lasting(0, 2), lasting(0, 8, -0.9)],
    });
    kindle(sim, 0, 0);
    ticks(sim, 60);
    kindle(sim, 1, 1);

    ticks(sim, 90);

    expect(run(sim).burnables?.stage[0]).toBe('burnt');
    expect(keptBy(sim, 0)).toMatchObject([{ z: -0.9, seenAt: sim.tick }]);
  });

  it('is hashed only once a flame is used, and a run without a fire as before', () => {
    // As a run without any fire takes a character: it states no fear of one.
    const plain = Object.fromEntries(
      Object.entries(GOBLIN).filter(([key]) => key !== 'fearsFire'),
    ) as typeof GOBLIN;
    const none = scene([standing(NEAR, plain)], { torches: [], burnables: [], solid: false });
    step(none);
    expect(run(none).flames).toBeNull();
    expect(hashSim(none)).toBe(hashByBytes(none));
    // The two could change together, so the number is pinned: a fire's part must not come into it.
    expect(hashSim(none)).toBe(887_829_131);

    const sim = watching([standing(NEAR)]);
    step(sim);
    const known = run(sim).flames?.known[0]?.[0] ?? expect.fail();
    const unused = hashSim(sim);
    known.seenAt = 1;
    expect(hashSim(sim)).toBe(unused);
    known.seenAt = 0;

    kindle(sim);
    step(sim);
    const used = hashSim(sim);
    expect(used).toBe(hashByBytes(sim));
    run(sim).flames?.known[0]?.forEach((each) => (each.since += 1));
    expect(hashSim(sim)).not.toBe(used);
    expect(hashSim(sim)).toBe(hashByBytes(sim));
  });

  it('is made for every character and every light that is lent', () => {
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([FLOOR, boxOf(lasting(0, 4))]),
      lights: [],
      rules: SCORCHING,
      burnables: [lasting(0, 4)],
      characters: [placed({ stats: GOBLIN, x: 5 }), placed({ x: -5 })],
    });

    expect(run(sim).flames?.known.map((each) => each.length)).toEqual([3, 3]);
    expect(run(sim).flames?.burnsFor).toBe(240);
    expect(flameOf(sim).y).toBe(HEIGHT + 0.6);
  });
});
