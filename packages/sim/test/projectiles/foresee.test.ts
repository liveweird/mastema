// What a shot would meet, asked before it is loosed, held against the shot that then is.
import type { Character, Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type Box,
  createSim,
  foreseeShot,
  type ForeseenShot,
  hashSim,
  type Sim,
  step,
} from '../../src';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { between } from '../fixtures';
import {
  aim,
  dodge,
  ofKind,
  placed,
  type Placed,
  play,
  run,
  STAB,
  use,
  WARRIOR,
} from '../combat/fixtures';
import { barrel, RADIUS } from '../combat/fire';
import { block, slab } from '../walks';
import { AWAY, bowman, light, range as fireRange } from './lit';
import { archer, ARCHERY, arrowsIn, CROSSBOW, quiver, SHOT } from './fixtures';

/** The tick on which the arrow leaves that is asked for on tick 2. */
const LOOSED = 2 + 54;

const STURDY: Character = { ...WARRIOR, health: 10_000 };
/** As big as an orc. */
const BIG: Character = { ...STURDY, radius: 0.6, height: 2.2 };
/** He sees all round and far in the dark, so that everyone that a line reaches can be his mark. */
const KEEN: Character = {
  ...quiver(['arrow', 12, 100], ['bolt', 5, 100]),
  sight: { cone: 360, lit: 40, dark: 40, around: 2, flame: 40, readsLate: 0 },
};

const FLOOR = slab(-40, 40, -40, 40, 0);
const scattered = (skill: Skill, scatter: number): Skill => ({
  ...skill,
  aim: { kind: 'line', length: 16, scatter },
});

interface Cast extends Placed {
  readonly y?: number;
}

/** Beside the skill that he is asked about, one for each ammunition that he carries. */
const SPARES: readonly Skill[] = [
  { ...SHOT, id: 'spare-shot' },
  { ...CROSSBOW, id: 'spare-bolt' },
];
const bow = (skill: Skill, y = 0): Cast => ({
  ...archer(0, 0, { stats: KEEN, skills: [skill, ...SPARES] }),
  facing: 0,
  y,
});
const foe = (x: number, z = 0, rest: Cast = {}): Cast => ({
  stats: STURDY,
  skills: [STAB],
  x,
  z,
  facing: 180,
  ...rest,
});

interface Scene {
  readonly boxes?: readonly Box[];
  readonly seed?: number;
}

/** The fight after its first tick. The archer is listed first. */
function stage(cast: readonly Cast[], { boxes = [FLOOR], seed = 1 }: Scene = {}): Sim {
  const sim = createSim({
    seed,
    world: new FakeWorld(boxes),
    boxes,
    lights: [],
    rules: ARCHERY,
    characters: cast.map(({ y = 0, ...at }) => {
      const spawn = placed(at);
      return { ...spawn, position: { ...spawn.position, y } };
    }),
  });
  step(sim);
  return sim;
}

const everyone = (): boolean => true;

/** The question about a shot that the archer would loose as he stands, faces and aims. */
function ask(
  sim: Sim,
  skill: Skill,
  told: (character: number) => boolean = everyone,
): ForeseenShot {
  const he = sim.characters[0];
  if (!he) return expect.fail('There is no archer');
  return foreseeShot(
    sim,
    {
      archer: 0,
      skill,
      from: he.position,
      way: he.facing,
      aim: he.intent.aiming ? he.intent.aim : null,
      told,
    },
    { reach: -1, target: -2, sure: false },
  );
}

/** Whom the arrow hits that is loosed now that the question has been asked. */
function hitsOf(sim: Sim): number[] {
  return ofKind(play(sim, 120), 'hit').map(({ character }) => character);
}

describe('what a shot would meet', () => {
  const skill = scattered(SHOT, 0);

  it('is nobody, out to the range of the ammunition and not of the line of the skill', () => {
    const sim = stage([bow(skill), foe(-5)]);

    expect(ask(sim, skill)).toEqual({ reach: 18, target: -1, sure: true });
    expect(ask(sim, CROSSBOW)).toEqual({ reach: 24, target: -1, sure: true });
  });

  it('ends at stone', () => {
    const sim = stage([bow(skill)], { boxes: [FLOOR, block(5, 6, -2, 2)] });

    expect(ask(sim, skill).reach).toBeCloseTo(5, 9);
  });

  it('is the first body on the way, and ends where the shot enters it', () => {
    const sim = stage([bow(skill), foe(9), foe(5)]);

    const seen = ask(sim, skill);

    expect(seen.target).toBe(2);
    // His surface.
    expect(seen.reach).toBeCloseTo(5 - STURDY.radius, 9);
  });

  it('is a friend where one stands first', () => {
    const friend = foe(3, 0, { stats: { ...STURDY, side: 'greenskins' } });
    const sim = stage([bow(skill), friend, foe(8)]);

    expect(ask(sim, skill).target).toBe(1);
  });

  it('leaves out one that may not be told of, as if he were not there', () => {
    const cast = [bow(skill), foe(9), foe(5)];
    const without = stage([bow(skill), foe(9)]);
    const sim = stage(cast);
    run(sim, 30, aim(0, 9, 0));
    run(without, 30, aim(0, 9, 0));

    const seen = ask(sim, skill, (character) => character !== 2);

    expect(seen).toEqual(ask(without, skill));
    expect(seen.target).toBe(1);
  });

  it('is not sloped to one that may not be told of, though the shot itself will be', () => {
    const sim = stage([bow(skill), foe(5)]);
    run(sim, 1, aim(0, 6, 0));
    const hidden = (character: number): boolean => character !== 1;

    // Told of him it stops at him; else it flies level and far, as with nobody there.
    expect(ask(sim, skill).reach).toBeCloseTo(5 - STURDY.radius, 9);
    expect(ask(sim, skill, hidden)).toEqual({ reach: 18, target: -1, sure: true });
  });

  it('is one who is dodging too, for a dodge is not foreseen', () => {
    const sim = stage([bow(skill), foe(5)]);
    play(sim, 3, { 2: [dodge(1)] });

    expect(ask(sim, skill).target).toBe(1);
  });

  it('passes the dead', () => {
    const sim = stage([bow(skill), foe(5), foe(9)]);
    const fallen = sim.characters[1];
    if (!fallen) return expect.fail('Nobody is there');
    (fallen as { dead: boolean }).dead = true;

    expect(ask(sim, skill).target).toBe(2);
  });

  it('is a body that stands right at a face of stone, as for an arrow', () => {
    // Numbers that the arithmetic holds exactly: his surface and the face are the same place.
    const sim = stage([bow(skill), foe(3, 0, { stats: { ...STURDY, radius: 0.5 } })], {
      boxes: [FLOOR, block(5, 6, -2, 2)],
    });
    const he = sim.characters[1];
    if (!he) return expect.fail('Nobody is there');
    // No setup puts a body into a wall, so it is moved there.
    (he.position as { x: number }).x = 5.5;
    play(sim, LOOSED - 2, { 2: [use(0, skill)] });

    expect(ask(sim, skill).target).toBe(1);
    expect(hitsOf(sim)).toEqual([1]);
  });

  it('ends with the range: one at its end is met, and one past it is not', () => {
    // Nobody is aimed near, so the shot flies level.
    const at = (x: number): ForeseenShot => ask(stage([bow(skill), foe(x)]), skill);

    expect(at(18 + STURDY.radius - 0.01).target).toBe(1);
    expect(at(18 + STURDY.radius + 0.01)).toEqual({ reach: 18, target: -1, sure: true });
  });

  it('is not sure where the scatter could carry the shot past, and sure near by', () => {
    const wide = scattered(SHOT, 2.5);
    const at = (x: number): ForeseenShot => {
      const sim = stage([bow(wide), foe(x)]);
      run(sim, 30, aim(0, x, 0));
      return ask(sim, wide);
    };

    expect(at(5)).toMatchObject({ target: 1, sure: true });
    // 2.5 degrees are 0.52 m at 12 m, and he is 0.4 m wide on each side.
    expect(at(12)).toMatchObject({ target: 1, sure: false });
  });

  it('is nobody of whom only the scatter could reach him, and is not sure of that', () => {
    const wide = scattered(SHOT, 2.5);
    // Beside the middle of the shot by a little more than his radius, far from the aim.
    const sim = stage([bow(wide), foe(12, STURDY.radius + 0.1)]);

    expect(ask(sim, wide)).toMatchObject({ target: -1, sure: false });
  });

  it('changes nothing in the fight and draws no chance', () => {
    const wide = scattered(SHOT, 2.5);
    const sim = stage([bow(wide), foe(12)]);
    run(sim, 30, aim(0, 12, 0), use(0, wide));
    const hash = hashSim(sim);
    const chance = (sim as RunningSim).chance.state();

    ask(sim, wide);

    expect(hashSim(sim)).toBe(hash);
    expect((sim as RunningSim).chance.state()).toBe(chance);
    expect(arrowsIn(sim).every(({ state }) => state === 'quiver')).toBe(true);
  });
});

/** Fights drawn by chance, the same at every run. */
const fights = fc.record({
  seed: fc.nat(100_000),
  /** On the floor, or on a platform 2 m up that ends just before him. */
  height: fc.constantFrom(0, 0, 2),
  scatter: fc.constantFrom(0, 0.5, 2.5),
  bolt: fc.boolean(),
  others: fc.array(
    fc.record({ x: between(1.5, 14), z: between(-1, 1), big: fc.boolean(), friend: fc.boolean() }),
    { minLength: 1, maxLength: 3 },
  ),
  /** One far off, about where the shots end. */
  far: fc.option(fc.record({ x: between(16, 26), z: between(-0.5, 0.5) })),
  tomb: fc.option(fc.record({ x: between(3, 12), z: between(-1.5, 1.5), top: between(0.3, 2) })),
  /** Where he aims: beside one of the others, or nowhere near anybody. */
  near: fc.option(fc.record({ who: fc.nat(2), dx: between(-1, 1), dz: between(-0.8, 0.8) })),
});

it('is what the loosed arrow does to targets that stand still', async () => {
  const seen = { sureHits: 0, sureMisses: 0, unsure: 0, sloped: 0, exactHits: 0 };
  for (const drawn of await fc.sample(fights, { seed: 319, numRuns: 600 })) {
    const { far, tomb, near, height, scatter } = drawn;
    // Two bodies never stand in one another: one that would is left out.
    const others = drawn.others.filter((one, i) =>
      drawn.others.slice(0, i).every((other) => Math.hypot(one.x - other.x, one.z - other.z) > 1.2),
    );
    const skill = scattered(drawn.bolt ? CROSSBOW : SHOT, scatter);
    const boxes = [FLOOR];
    if (height > 0) boxes.push(block(-3, 0.6, -6, 6, height));
    // A tomb in which nobody would stand.
    const clear = (x: number, z: number): boolean =>
      !tomb || x < tomb.x - 0.7 || x > tomb.x + 1.5 || Math.abs(z - tomb.z) > 1.2;
    if (tomb && [...others, ...(far ? [far] : [])].every(({ x, z }) => clear(x, z))) {
      boxes.push(block(tomb.x, tomb.x + 0.8, tomb.z - 0.5, tomb.z + 0.5, tomb.top));
    }
    const cast = [
      bow(skill, height),
      ...others.map(({ x, z, big, friend }) => {
        const stats = big ? BIG : STURDY;
        return foe(x, z, { stats: friend ? { ...stats, side: 'greenskins' } : stats });
      }),
      ...(far ? [foe(far.x, far.z)] : []),
    ];
    const sim = stage(cast, { boxes, seed: drawn.seed });
    const beside = near ? others[near.who % others.length] : undefined;
    const point =
      near && beside ? { x: beside.x + near.dx, z: beside.z + near.dz } : { x: 30, z: 0 };
    play(sim, LOOSED - 2, { 2: [aim(0, point.x, point.z), use(0, skill)] });

    const shot = ask(sim, skill);
    const hits = hitsOf(sim);

    const what = JSON.stringify({ drawn, shot, hits });
    const truth = shot.target < 0 ? [] : [shot.target];
    if (scatter === 0) {
      expect(shot.sure, what).toBe(true);
      expect(hits, what).toEqual(truth);
      if (hits.length > 0) seen.exactHits += 1;
    } else if (shot.sure) {
      expect(hits, what).toEqual(truth);
      if (shot.target >= 0) seen.sureHits += 1;
      else seen.sureMisses += 1;
    } else seen.unsure += 1;
    const arrow = arrowsIn(sim).find(({ state }) => state !== 'quiver');
    if (arrow && arrow.way.y !== 0) seen.sloped += 1;
  }
  // The fights drawn are of every sort that the rules tell apart.
  for (const [sort, count] of Object.entries(seen)) expect(count, sort).toBeGreaterThan(20);
});

describe('a lit shot at a thing', () => {
  const ahead = (lit: boolean): Sim => {
    const sim = fireRange([bowman(0), AWAY], { burnables: [barrel(5)] });
    if (lit) light(sim);
    run(sim, 30, aim(0, 5, 0));
    return sim;
  };

  it('is foreseen as it is flown: sloped to the thing, and ending at its face', () => {
    const sim = ahead(true);

    const seen = ask(sim, SHOT);

    expect(seen).toMatchObject({ target: -1, sure: true });
    expect(seen.reach).toBeCloseTo(5 - RADIUS, 9);
    run(sim, 120, use(0, SHOT));
    const arrow = arrowsIn(sim).find(({ state }) => state !== 'quiver');
    expect(arrow?.position.x).toBeCloseTo(seen.reach, 1);
  });

  it('flies level over it while no arrow is lit', () => {
    expect(ask(ahead(false), SHOT).reach).toBe(18);
  });
});
