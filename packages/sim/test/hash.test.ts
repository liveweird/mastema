import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type Command, createSim, hashSim, type Sim, step } from '../src';
import { flipDoor } from '../src/doors';
import type { RunningSim } from '../src/sim';
import { between, flickering, GOBLIN, open, RULES, spawn, WARRIOR } from './fixtures';
import { hashByBytes } from './reference/hash-by-bytes';

function simOf(seed = 1, ...commands: Command[]): Sim {
  const sim = createSim({
    seed,
    world: open,
    lights: [{ source: flickering, position: { x: 0, y: 2, z: 0 } }],
    rules: RULES,
    characters: [spawn(WARRIOR, 0, 0), spawn(GOBLIN, 3, 0)],
  });
  step(sim, commands);
  return sim;
}

interface Inside {
  characters: { position: { x: number; z: number }; stats: { health: number } }[];
  lights: {
    position: { x: number };
    flicker: { rng: { next: () => number }; progress: number };
  }[];
  combat: Record<string, unknown>[];
  senses: { now: ({ tick: number } | null)[] }[];
  brains: { rng: { next: () => number } }[];
}

/** Reaches into the state, which only `step` may change in the game. */
const inside = (sim: Sim) => sim as unknown as Inside;

describe('the hash', () => {
  it('is a whole number of 32 bits', () => {
    const hash = hashSim(simOf());

    expect(Number.isInteger(hash)).toBe(true);
    expect(hash).toBeGreaterThanOrEqual(0);
    expect(hash).toBeLessThanOrEqual(0xffff_ffff);
  });

  it('is the same for the same state, and reading it changes nothing', () => {
    const sim = simOf();

    expect(hashSim(sim)).toBe(hashSim(sim));
    expect(hashSim(sim)).toBe(hashSim(simOf()));
  });

  it('differs for another seed, another tick and another command', () => {
    const later = simOf();
    step(later);
    const hashes = [
      simOf(),
      simOf(2),
      later,
      simOf(1, { kind: 'move', character: 0, x: 1, z: 0, pace: 'walk' }),
      simOf(1, { kind: 'move', character: 0, x: 1, z: 0, pace: 'sneak' }),
      simOf(1, { kind: 'use', character: 0, skill: 'cleave' }),
      simOf(1, { kind: 'use', character: 0, skill: 'bite' }),
    ].map(hashSim);

    expect(new Set(hashes).size).toBe(hashes.length);
  });

  it.each<[string, (state: Inside) => void]>([
    [
      'a place, by a millionth of a micrometre',
      ({ characters: [first] }) => {
        if (first) first.position.x += 1e-12;
      },
    ],
    [
      'a number of a character',
      ({ characters: [first] }) => {
        if (first) first.stats.health -= 1;
      },
    ],
    [
      'a flame',
      ({ lights: [light] }) => {
        if (light) light.flicker.progress += 0.001;
      },
    ],
    [
      'where a light is, which a carried one changes',
      ({ lights: [light] }) => {
        if (light) light.position.x += 1e-12;
      },
    ],
    ['the generator of a flame', ({ lights }) => void lights[0]?.flicker.rng.next()],
    ['the generator of a brain', ({ brains }) => void brains[1]?.rng.next()],
    [
      'what the senses keep',
      ({ senses }) => {
        const known = senses[0]?.now[1];
        if (known) known.tick += 1;
      },
    ],
    [
      'what the combat keeps',
      ({ combat: [first] }) => {
        if (first) first['windup'] = 3;
      },
    ],
  ])('sees a change of %s', (_what, change) => {
    const sim = simOf();
    const before = hashSim(sim);

    change(inside(sim));

    expect(hashSim(sim)).not.toBe(before);
  });

  it('tells values of different kinds apart', () => {
    const sim = simOf();
    const [first] = inside(sim).combat;
    const values = [0, 1, NaN, '', '0', true, false, null, [], [0], {}, { a: 0 }, { b: 0 }];
    const hashes = values.map((value) => {
      if (first) first['kept'] = value;
      return hashSim(sim);
    });

    expect(new Set(hashes).size).toBe(values.length);

    // A key that holds nothing reads as one that holds null.
    if (first) first['kept'] = undefined;
    expect(hashSim(sim)).toBe(hashes[values.indexOf(null)]);
  });

  it('does not tell -0 from 0, which a file of commands cannot hold', () => {
    const sim = simOf();
    const [first] = inside(sim).characters;
    if (first) first.position.z = 0;
    const before = hashSim(sim);
    if (first) first.position.z = -0;

    expect(hashSim(sim)).toBe(before);
  });

  it.each<[string, unknown]>([
    ['a Map', new Map([[1, 2]])],
    ['a Set', new Set([1])],
    ['a function', () => 1],
  ])('refuses %s in the state, rather than pass over it', (_what, value) => {
    const sim = simOf();
    const [first] = inside(sim).combat;
    if (first) first['kept'] = value;

    expect(() => hashSim(sim)).toThrow('cannot hash');
  });
});

describe('the hash and the doors', () => {
  const bare = (extra: Partial<Parameters<typeof createSim>[0]> = {}) =>
    createSim({ seed: 1, world: open, lights: [], ...extra } as Parameters<typeof createSim>[0]);
  const doorway = (door: 'open' | 'shut') => ({
    centre: { x: 20, y: 1.5, z: 0 },
    size: { x: 0.3, y: 3, z: 2 },
    between: [0, 1] as [number, number],
    door,
  });

  it('takes nothing new of a run without doorways', () => {
    // As it was before there were doors. Only a change of what every run hashes may change this, and
    // such a change raises the rules version.
    const before = 2017014883;

    expect(hashSim(bare())).toBe(before);
    expect(hashSim(bare({ areas: [], doorways: [] }))).toBe(before);
  });

  it('tells a shut door from an open one, and when it changed', () => {
    const shut = bare({ doorways: [doorway('shut')] });
    const hashes = [bare(), shut, bare({ doorways: [doorway('open')] })].map(hashSim);
    const { doors } = shut as RunningSim;
    if (!doors) throw new Error('This run has no doors');
    // Open and shut again: it stands as it did, and has changed since.
    flipDoor(doors, 0, 5);
    hashes.push(hashSim(shut));
    flipDoor(doors, 0, 9);
    hashes.push(hashSim(shut));

    expect(new Set(hashes).size).toBe(hashes.length);
  });
});

describe('the hash and the measure of it', () => {
  /** All that a state may hold: most numbers of one are 0 or whole, and most keys are short. */
  const values = fc.letrec((tie) => ({
    value: fc.oneof(
      { depthSize: 'small', withCrossShrink: true },
      fc.constantFrom<unknown>(0, -0, 1, -1, 2 ** 32, 0.1, NaN, Infinity, -Infinity),
      fc.constantFrom<unknown>(null, undefined, true, false),
      between(-20, 20),
      fc.double(),
      fc.string({ unit: 'binary' }),
      fc.array(tie('value')),
      fc.dictionary(fc.string({ unit: 'binary' }), tie('value'), { noNullPrototype: true }),
    ),
  })).value;

  it('gives the number of a walk over every byte, whatever the state holds', async () => {
    const sim = simOf();
    const [first] = inside(sim).combat;
    if (!first) throw new Error('Nobody fights');
    await fc.assert(
      fc.property(values, (value) => {
        first['kept'] = value;
        expect(hashSim(sim)).toBe(hashByBytes(sim));
      }),
      { numRuns: 1000 },
    );
  });

  it('takes the keys in order, however an object came by them', () => {
    const sim = simOf();
    const [first] = inside(sim).combat;
    const hashes = [
      { a: 1, b: 2, c: 3 },
      { c: 3, a: 1, b: 2 },
      { a: 1, c: 3, b: 2 },
      { a: 1, b: 2 },
      { a: 1, b: 2, d: 3 },
    ].map((value) => {
      if (first) first['kept'] = value;
      expect(hashSim(sim)).toBe(hashByBytes(sim));
      return hashSim(sim);
    });

    expect(new Set(hashes.slice(0, 3)).size).toBe(1);
    expect(new Set(hashes).size).toBe(3);
  });
});
