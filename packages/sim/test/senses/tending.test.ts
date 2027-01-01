// Which lights a bearer knows to be dark: those that stood lit at the start, that he has seen dark
// since, and that a hand of his can come to.
import type { UtilityPersonality } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type Box,
  type CharacterSpawn,
  createSim,
  hashSim,
  type LightPlacement,
  type Point,
  type Sim,
} from '../../src';
import { type DarkSeen, knowsDark } from '../../src/senses';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, RULES, source, spawn, WARRIOR } from '../fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import { block, slab } from '../walks';
import { inside, put, sense, utility } from './scenes';

/** One that puts lights out, and learns of things 12 ticks late. */
const KEEPER: UtilityPersonality = (() => {
  const plain = utility(0.2) as UtilityPersonality;
  return { ...plain, weights: { ...plain.weights, snuff: 1 } };
})();

const keeper = (x = 0, z = 0, facing = 0): CharacterSpawn => ({
  ...spawn(GOBLIN, x, z, facing, 'brain'),
  personality: KEEPER,
});

/** The player, far behind and out of it all. */
const AWAY = spawn(WARRIOR, -40, 0, 0);

const brazier = (x: number, z = 0, over: Partial<LightPlacement> = {}): LightPlacement => ({
  source: source({ reach: 6 }),
  position: { x, y: 1.5, z },
  ...over,
});

const torchOf = (carriedBy: number): LightPlacement => ({
  source: source(),
  position: { x: 0, y: 0, z: 0 },
  carriedBy,
});

interface Scene {
  readonly lights?: readonly LightPlacement[];
  readonly characters?: readonly CharacterSpawn[];
  /** Who holds a torch. It comes after the room's own lights. */
  readonly torches?: readonly LightPlacement[];
  readonly boxes?: readonly Box[];
  /** Whether the paths are given the boxes. */
  readonly ways?: boolean;
}

function scene({
  lights = [brazier(4)],
  characters = [keeper(), AWAY],
  torches = [torchOf(0)],
  boxes = [],
  ways = false,
}: Scene = {}): Sim {
  return createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    ...(ways ? { boxes } : {}),
    lights: [...lights, ...torches],
    rules: RULES,
    characters,
  });
}

function put_out(sim: Sim, light = 0): void {
  const found = inside(sim).lights[light];
  if (!found) throw new Error(`No light ${String(light)}`);
  found.lit = false;
  found.brightness = 0;
}

function relight(sim: Sim, by: number | null, light = 0): void {
  const found = inside(sim).lights[light];
  if (!found) throw new Error(`No light ${String(light)}`);
  found.lit = true;
  found.brightness = 1;
  found.litBy = by;
}

/** What the brain of one would be handed now. */
function handed(sim: Sim, id = 0): DarkSeen {
  const out = { bearer: false, seen: false, x: 0, y: 0, z: 0, seconds: 0 };
  knowsDark(inside(sim), id, out);
  return out;
}

function sensed(sim: Sim, ticks: number): void {
  for (let tick = 0; tick < ticks; tick += 1) sense(sim);
}

/** Whether it is handed a dark light once its reaction has long passed. */
function comesToKnow(sim: Sim): boolean {
  sensed(sim, 40);
  return handed(sim).seen;
}

describe('who bears', () => {
  it('is one whom a brain commands, who puts lights out and began with a lit torch', () => {
    const sim = scene();
    expect(inside(sim).tending?.known.map((notes) => notes !== null)).toEqual([true, false]);
    expect(handed(sim).bearer).toBe(true);
    expect(handed(sim, 1).bearer).toBe(false);
  });

  const orc: CharacterSpawn = {
    ...keeper(),
    personality: { ...KEEPER, weights: { ...KEEPER.weights, snuff: 0 } },
  };

  it.each<[string, Scene]>([
    ['a player', { characters: [{ ...keeper(), control: 'player' }, AWAY] }],
    ['a dummy', { characters: [spawn(GOBLIN, 0, 0, 0, 'brain'), AWAY] }],
    ['one who puts no lights out, as an orc or the bot', { characters: [orc, AWAY] }],
    ['one whose torch is dark', { torches: [{ ...torchOf(0), lit: false }] }],
    ['one with a free hand', { torches: [] }],
  ])('is not %s, and the run keeps nothing', (_who, given) => {
    const sim = scene(given);
    expect(inside(sim).tending).toBeNull();
    put_out(sim);
    expect(comesToKnow(sim)).toBe(false);
    expect(handed(sim).bearer).toBe(false);
  });
});

describe('which lights', () => {
  it('are those that stood lit at the start, in no hand, and can be kindled', () => {
    const sim = scene({
      lights: [
        brazier(4, 0),
        brazier(4, 1, { lit: false }),
        brazier(4, -1, { source: source({ kindle: null }) }),
        brazier(4, 2),
      ],
    });
    expect(inside(sim).tending?.lights).toEqual([0, 3]);
  });
});

describe('a light that is put out', () => {
  it('is known on the tick on which he sees its place, and handed over a reaction later', () => {
    const sim = scene();
    sense(sim);
    put_out(sim);
    sense(sim);
    const seen = sim.tick;
    expect(inside(sim).tending?.known[0]).toEqual([seen]);
    sensed(sim, 11);
    expect(handed(sim).seen).toBe(false);
    sense(sim);
    expect(handed(sim)).toEqual({ bearer: true, seen: true, x: 4, y: 1.5, z: 0, seconds: 1 });
    // It stays as he first saw it.
    sensed(sim, 5);
    expect(inside(sim).tending?.known[0]).toEqual([seen]);
  });

  it.each<[string, Scene]>([
    ['behind his back', { characters: [keeper(0, 0, 180), AWAY] }],
    ['behind a wall', { boxes: [block(2, 2.3, -3, 3)] }],
    ['beyond his sight', { lights: [brazier(16)] }],
  ])('is not known %s', (_where, given) => {
    const sim = scene(given);
    put_out(sim);
    expect(comesToKnow(sim)).toBe(false);
    expect(inside(sim).tending?.known[0]).toEqual([0]);
  });

  it('stays known when he looks away', () => {
    const sim = scene();
    put_out(sim);
    sense(sim);
    put(sim, 0, 0, 0, 180);
    expect(comesToKnow(sim)).toBe(true);
  });

  it('is handed only while he holds a lit torch', () => {
    const sim = scene();
    put_out(sim);
    expect(comesToKnow(sim)).toBe(true);
    const torch = inside(sim).lights[1];
    if (!torch) throw new Error('No torch');
    torch.lit = false;
    expect(handed(sim).seen).toBe(false);
    torch.lit = true;
    torch.carriedBy = null;
    expect(handed(sim)).toMatchObject({ bearer: true, seen: false });
  });
});

describe('a light that burns again', () => {
  /** He has seen it dark and then gone behind a wall, from where he sees neither it nor its flame. */
  function behindAWall(): Sim {
    const sim = scene({
      boxes: [block(-5, -4.7, -10, 10)],
      characters: [keeper(), AWAY, { ...keeper(30, 30), control: 'player' }],
    });
    put_out(sim);
    expect(comesToKnow(sim)).toBe(true);
    put(sim, 0, -8, 0);
    return sim;
  }

  it('is known no longer at once, seen or not, when his side lit it', () => {
    const sim = behindAWall();
    relight(sim, 2);
    sense(sim);
    expect(handed(sim).seen).toBe(false);
    expect(inside(sim).tending?.known[0]).toEqual([0]);
  });

  it.each([
    ['the other side', 1],
    ['nobody', null],
  ])('is still taken to be dark when %s lit it out of his sight', (_who, by) => {
    const sim = behindAWall();
    relight(sim, by);
    sense(sim);
    expect(handed(sim).seen).toBe(true);
    // Until he sees its flame, whichever way he faces.
    put(sim, 0, 0, 0, 180);
    sense(sim);
    expect(handed(sim).seen).toBe(false);
  });

  it('is news again once it is seen dark again', () => {
    const sim = scene();
    put_out(sim);
    expect(comesToKnow(sim)).toBe(true);
    relight(sim, 0);
    sense(sim);
    put_out(sim);
    sense(sim);
    const again = sim.tick;
    sensed(sim, 11);
    expect(handed(sim).seen).toBe(false);
    sense(sim);
    expect(handed(sim).seen).toBe(true);
    expect(inside(sim).tending?.known[0]).toEqual([again]);
  });
});

describe('of two dark lights', () => {
  const nearest = (lights: readonly LightPlacement[]): Point => {
    const sim = scene({ lights, torches: [torchOf(0)] });
    put_out(sim, 0);
    put_out(sim, 1);
    expect(comesToKnow(sim)).toBe(true);
    const { x, z } = handed(sim);
    return { x, y: 0, z };
  };

  it.each([
    ['the nearer listed first', [brazier(3), brazier(4, 1)]],
    ['the nearer listed last', [brazier(4, 1), brazier(3)]],
  ])('he is handed the nearest: %s', (_how, lights) => {
    expect(nearest(lights)).toEqual({ x: 3, y: 0, z: 0 });
  });

  it.each([
    ['one way round', [brazier(3, 1), brazier(3, -1)]],
    ['the other', [brazier(3, -1), brazier(3, 1)]],
  ])('as near, the one that comes first by its place, listed %s', (_how, lights) => {
    expect(nearest(lights)).toEqual({ x: 3, y: 0, z: -1 });
  });
});

describe('a light that no way leads to', () => {
  const FLOOR = slab(-10, 10, -10, 10, 0);

  /** A light just over a ledge, `over` metres along it from the rim. */
  function onA(ledge: number, over: number): Sim {
    // Seen over the rim, by one who stands well back from it.
    return scene({
      boxes: [FLOOR, block(3, 5, -1, 1, ledge)],
      ways: true,
      lights: [{ source: source({ reach: 6 }), position: { x: 3 + over, y: ledge + 0.2, z: 0 } }],
      characters: [keeper(-2, 0), AWAY],
    });
  }

  it.each([
    ['is left: out of reach of his hand', 2.8, 0.05, false],
    ['is left: behind the rim, as seen from where the way to it ends', 1.5, 0.2, false],
    ['is not left on the rim, where he has a line to it from the end of the way', 1.5, 0.05, true],
  ])('%s', (_what, height, over, known) => {
    const sim = onA(height, over);
    put(sim, 0, -1, 0);
    put_out(sim);
    expect(comesToKnow(sim)).toBe(known);
    // It is asked about once, and then no more.
    const note = inside(sim).tending?.known[0]?.[0] ?? 0;
    expect(Math.sign(note)).toBe(known ? 1 : -1);
  });

  it('is left behind a wall that closes it in, though he sees over it', () => {
    const ring = [
      block(1.8, 5.2, -2, -1.8, 0.9),
      block(1.8, 5.2, 1.8, 2, 0.9),
      block(1.8, 2, -2, 2, 0.9),
      block(5, 5.2, -2, 2, 0.9),
    ];
    const sim = scene({
      boxes: [FLOOR, ...ring],
      ways: true,
      lights: [brazier(3.8)],
      characters: [keeper(), AWAY],
    });
    put_out(sim);
    expect(comesToKnow(sim)).toBe(false);
    expect(inside(sim).tending?.known[0]?.[0]).toBeLessThan(0);
  });

  it('is not left at the end of a way so long that it is cut short', () => {
    // Walls across the floor with a gap at one end and the other in turn: over 16 places to turn at.
    const walls = Array.from({ length: 9 }, (_, place) => {
      const x = -6.4 + place * 1.6;
      return place % 2 === 0 ? block(x, x + 0.2, -10, 8) : block(x, x + 0.2, -8, 10);
    });
    const sim = scene({
      boxes: [FLOOR, ...walls],
      ways: true,
      lights: [brazier(9.5)],
      characters: [keeper(-9, 0), AWAY],
    });
    // He comes to see it from near by.
    put(sim, 0, 8, 0);
    put_out(sim);
    expect(comesToKnow(sim)).toBe(true);
  });
});

describe('what the hash takes of it', () => {
  it('is nothing in a run without a bearer', () => {
    const sim = scene({ torches: [] });
    put_out(sim);
    sensed(sim, 3);
    expect(inside(sim).tending).toBeNull();
    expect(hashSim(sim)).toBe(hashByBytes(sim));
  });

  it('is what each bearer knows, in one with a bearer', () => {
    const sim = scene();
    put_out(sim);
    sensed(sim, 3);
    const with_ = hashSim(sim);
    expect(with_).toBe(hashByBytes(sim));
    const notes = inside(sim).tending?.known[0];
    if (!notes) throw new Error('No notes');
    notes[0] = 0;
    expect(hashSim(sim)).not.toBe(with_);
    expect(hashSim(sim)).toBe(hashByBytes(sim));
  });
});
