// One case at a time: how a character walks, turns, slides and stops.
import type { Character } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type Box,
  type CharacterSpawn,
  CLEARANCE,
  type Command,
  createSim,
  type IWorldQuery,
  type Pace,
  type Sim,
  STEP,
  step,
  type SweepHit,
} from '../src';
import { createRng, type Rng } from '../src/rng';
import { FakeWorld } from '../src/testing/fake-world';
import { dodge, fight, LUNGE, placed, use } from './combat/fixtures';
import { GOBLIN, open, RULES, spawn, WARRIOR } from './fixtures';
import { block, slab, stair } from './walks';

function simOf(characters: CharacterSpawn[], world: IWorldQuery = open): Sim {
  return createSim({ seed: 1, world, lights: [], rules: RULES, characters });
}

const move = (x: number, z: number, pace: Pace = 'walk', character = 0): Command => ({
  kind: 'move',
  character,
  x,
  z,
  pace,
});
const aim = (x: number, z: number, character = 0): Command => ({ kind: 'aim', character, x, z });

/** Steps `ticks` ticks, with the commands given on the first of them. */
function run(sim: Sim, ticks: number, ...commands: Command[]): void {
  step(sim, commands);
  for (let tick = 1; tick < ticks; tick += 1) step(sim);
}

function place(sim: Sim, id = 0): { x: number; z: number } {
  const { x, z } = sim.characters[id]?.position ?? { x: Number.NaN, z: Number.NaN };
  return { x, z };
}

function height(sim: Sim, id = 0): number {
  return sim.characters[id]?.position.y ?? Number.NaN;
}

/** A character whose feet start at this height. */
function standing(character: Character, x: number, y: number, z: number): CharacterSpawn {
  return { ...spawn(character, x, z), position: { x, y, z } };
}

function noise(sim: Sim, id = 0): number | undefined {
  return sim.characters[id]?.noise;
}

/** Where the first character faces, in degrees as content states a facing. */
function faces(sim: Sim): number {
  const { x, z } = sim.characters[0]?.facing ?? { x: Number.NaN, z: Number.NaN };
  return ((Math.atan2(z, x) * 180) / Math.PI + 360) % 360;
}

/** A wall whose near face is at x = 2. */
const wall = new FakeWorld([block(2, 3, -20, 20)]);
/** Two walls with their near faces at x = 2 and z = 2, which overlap in the corner. */
const corner = new FakeWorld([block(2, 3, -20, 3), block(-20, 3, 2, 3)]);
/** A pillar 1 m square about the origin. */
const pillar = new FakeWorld([block(-0.5, 0.5, -0.5, 0.5)]);

describe('a character that walks', () => {
  it.each<[Pace, number]>([
    ['sneak', 1.5],
    ['walk', 3],
    ['run', 5],
  ])('covers its %s speed in a second, whatever the length of the direction', (pace, speed) => {
    const sim = simOf([spawn(WARRIOR, 0, 0)]);

    run(sim, 60, move(7, 0, pace));

    expect(place(sim).x).toBeCloseTo(speed, 12);
    expect(place(sim).z).toBe(0);
  });

  it('goes the same distance in every direction', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0)]);

    run(sim, 60, move(-1, -1));

    expect(place(sim).x).toBeCloseTo(-3 / Math.SQRT2, 12);
    expect(place(sim).z).toBeCloseTo(-3 / Math.SQRT2, 12);
  });

  it('keeps going until told to stand', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0)]);

    run(sim, 30, move(1, 0));
    run(sim, 30);
    run(sim, 30, move(0, 0));

    expect(place(sim).x).toBeCloseTo(3, 12);
  });

  it('runs only towards where it faces, within the run angle', () => {
    for (const [degrees, speed] of [
      [0, 5],
      [44, 5],
      [45, 5],
      [-45, 5],
      [46, 3],
      [180, 3],
    ] as const) {
      const sim = simOf([spawn(WARRIOR, 0, 0, 0)]);
      const radians = (degrees * Math.PI) / 180;

      run(sim, 60, move(Math.cos(radians), Math.sin(radians), 'run'));

      const { x, z } = place(sim);
      expect(Math.hypot(x, z), `at ${String(degrees)} degrees`).toBeCloseTo(speed, 9);
      expect(noise(sim)).toBe(speed === 5 ? 12 : 6);
    }
  });

  it('runs once it has turned far enough', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0, 180)]);

    // Half a turn at 9 degrees a tick: within 45 degrees of +x after 15 ticks.
    run(sim, 14, move(1, 0, 'run'), aim(100, 0));
    expect(noise(sim)).toBe(6);
    run(sim, 1);
    expect(noise(sim)).toBe(12);
  });

  it.each<[Pace, number]>([
    ['sneak', 2],
    ['walk', 6],
    ['run', 12],
  ])('makes the noise of its pace at %s', (pace, reach) => {
    const sim = simOf([spawn(WARRIOR, 0, 0, 0)]);
    expect(noise(sim)).toBe(0);

    run(sim, 2, move(1, 0, pace));
    expect(noise(sim)).toBe(reach);

    run(sim, 1, move(0, 0, pace));
    expect(noise(sim)).toBe(0);
  });

  it('walks over what is lower than the step, up on it and down again', () => {
    const world = new FakeWorld([slab(-5, 10, -5, 5, 0), block(1, 2, -5, 5, 0.25)]);
    const sim = simOf([spawn(WARRIOR, 0, 0)], world);

    run(sim, 30, move(1, 0));
    expect(height(sim)).toBe(0.25);
    run(sim, 30);

    expect(place(sim).x).toBeCloseTo(3, 12);
    expect(height(sim)).toBe(0);
  });
});

describe('a character that turns', () => {
  it('turns towards its aim at its turning speed, the short way', () => {
    for (const [z, after] of [
      [0.001, 9],
      [-0.001, 351],
    ] as const) {
      const sim = simOf([spawn(WARRIOR, 0, 0, 0)]);

      run(sim, 1, aim(-10, z));
      expect(faces(sim)).toBeCloseTo(after, 9);

      run(sim, 19);
      expect(faces(sim)).toBeCloseTo(180, 1);
    }
  });

  it('turns even when the aim is straight behind', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0, 0)]);

    run(sim, 20, aim(-10, 0));

    expect(faces(sim)).toBeCloseTo(180, 9);
  });

  it('keeps the aim point in view as it walks past it', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0, 0)]);

    run(sim, 60, move(1, 0), aim(1.5, 1));

    // It turns before it moves, so the last turn was from a tick's walk short of x = 3.
    expect(faces(sim)).toBeCloseTo((Math.atan2(1, 1.5 - 2.95) * 180) / Math.PI, 9);
  });

  it('keeps its facing when the aim is where it stands', () => {
    const sim = simOf([spawn(WARRIOR, 1, 1, 90)]);

    run(sim, 10, aim(1, 1));

    expect(faces(sim)).toBeCloseTo(90, 9);
  });

  it('turns at once when its turning speed is past any need', () => {
    const quick: Character = { ...WARRIOR, turnSpeed: 36_000 };
    const sim = simOf([spawn(quick, 0, 0, 0)]);

    run(sim, 1, aim(0, -5));

    expect(faces(sim)).toBeCloseTo(270, 9);
  });
});

describe('a character against a wall', () => {
  /** 1 cm short of the wall at x = 2. */
  const STOP = 2 - 0.4 - 0.01;

  it('stops 1 cm clear of it, and makes no noise while held', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0)], wall);

    run(sim, 60, move(1, 0));

    expect(place(sim).x).toBeCloseTo(STOP, 9);
    expect(noise(sim)).toBe(0);
  });

  it('slides along it at the part of its speed that runs along', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0)], wall);
    run(sim, 60, move(1, 1));
    const before = place(sim);

    run(sim, 60);

    expect(place(sim).z - before.z).toBeCloseTo(3 / Math.SQRT2, 1);
    expect(place(sim).x).toBeGreaterThan(STOP - 0.005);
    expect(place(sim).x).toBeLessThanOrEqual(STOP + 1e-9);
  });

  it('keeps 1 cm square to it, however side on it comes', () => {
    const sim = simOf([spawn(WARRIOR, STOP - 0.01, 0)], wall);

    // Half a degree off the wall: 1 cm back along the move would be next to nothing off it.
    run(sim, 120, move(Math.sin(0.0087), Math.cos(0.0087)));

    expect(place(sim).x).toBeLessThanOrEqual(STOP + 1e-9);
    expect(place(sim).z).toBeGreaterThan(5.9);
  });

  it('comes to rest in an inside corner, and can walk out again', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0.3)], corner);
    run(sim, 60, move(1, 1));
    const rest = place(sim);

    for (let tick = 0; tick < 60; tick += 1) {
      step(sim);
      expect(Math.abs(place(sim).x - rest.x)).toBeLessThan(0.001);
      expect(Math.abs(place(sim).z - rest.z)).toBeLessThan(0.001);
    }
    expect(rest.x).toBeCloseTo(STOP, 2);
    expect(rest.z).toBeCloseTo(STOP, 2);

    run(sim, 60, move(-1, 0));
    expect(place(sim).x).toBeCloseTo(rest.x - 3, 9);
  });

  it('gets round the corner of a pillar', () => {
    // 0.3 m beside the middle of the pillar, so that the circle meets the corner.
    const sim = simOf([spawn(WARRIOR, -3, 0.8)], pillar);

    run(sim, 180, move(1, 0));

    expect(place(sim).x).toBeGreaterThan(2);
    expect(place(sim).z).toBeGreaterThan(0.9);
  });
});

describe('two characters', () => {
  it('stop at each other, and neither is pushed', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0), spawn(GOBLIN, 2, 0)]);

    run(sim, 60, move(1, 0));

    expect(place(sim).x).toBeCloseTo(2 - 0.7 - 0.01, 9);
    expect(place(sim, 1)).toEqual({ x: 2, z: 0 });
  });

  it('slide round each other', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0), spawn(GOBLIN, 2, 0.3)]);

    run(sim, 120, move(1, 0));

    expect(place(sim).x).toBeGreaterThan(3);
    expect(place(sim).z).toBeLessThan(-0.3);
    expect(place(sim, 1)).toEqual({ x: 2, z: 0.3 });
  });

  it('that walk into each other meet and hold', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0), spawn(GOBLIN, 3, 0)]);

    run(sim, 120, move(1, 0), move(-1, 0, 'walk', 1));

    expect(place(sim, 1).x - place(sim).x).toBeCloseTo(0.71, 9);
  });

  it('walk through the dead, who stay where they fell', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0), spawn(GOBLIN, 1, 0, 0)]);
    // Only a blow kills, so it is made dead by hand.
    (sim.characters[1] as { dead: boolean }).dead = true;

    run(sim, 60, move(1, 0), move(0, 1, 'walk', 1), aim(0, 5, 1));

    expect(place(sim).x).toBeCloseTo(3, 12);
    expect(place(sim, 1)).toEqual({ x: 1, z: 0 });
    expect(sim.characters[1]?.facing).toEqual({ x: 1, z: 0 });
    expect(noise(sim, 1)).toBe(0);
  });
});

/** The bodies of the game, the goblin's and the Warrior's and those of the two orcs. */
const EVERY_BODY = [
  [0.3, 1.2],
  [0.4, 1.8],
  [0.45, 1.9],
  [0.55, 2.1],
] as const;

describe('a character on a stair', () => {
  const world = new FakeWorld(stair(24, 0.125, 0.3));

  it('walks up 24 treads and stands 3 m higher, and down again', () => {
    const sim = simOf([spawn(WARRIOR, -2, 0)], world);
    const heights = new Set<number>();

    run(sim, 1, move(1, 0));
    for (let tick = 1; tick < 240; tick += 1) {
      step(sim);
      heights.add(height(sim));
    }
    expect(height(sim)).toBe(3);
    expect(place(sim).x).toBeCloseTo(10, 9);
    // Every tread on the way, and nothing between two of them.
    expect([...heights]).toEqual(Array.from({ length: 25 }, (_, tread) => tread * 0.125));

    run(sim, 240, move(-1, 0));
    expect(height(sim)).toBe(0);
    expect(place(sim).x).toBeCloseTo(-2, 9);
  });

  it.each(EVERY_BODY)('is climbed by a body of radius %s m', (radius, tall) => {
    const sim = simOf([spawn({ ...WARRIOR, radius, height: tall }, -2, 0)], world);

    run(sim, 360, move(1, 0));

    expect(height(sim)).toBe(3);
  });

  // Its disc meets the second riser before its middle is over the first tread.
  it.each(EVERY_BODY)('of 25 cm on 30 cm stops a body of radius %s m', (radius, tall) => {
    const body: Character = { ...WARRIOR, radius, height: tall };
    const sim = simOf([spawn(body, -2, 0)], new FakeWorld(stair(12, 0.25, 0.3)));

    run(sim, 240, move(1, 0));

    expect(height(sim)).toBe(0);
    expect(place(sim).x).toBeLessThan(0);
  });

  type Seen = ReturnType<typeof place> & { y: number };

  /** An order to the Warrior or to the goblin, told by which of them it is for. */
  type Told = (warrior: number, goblin: number) => Command[];

  /** Where the Warrior and the goblin are on every tick, whichever of them is listed first. */
  function onTheStair(
    first: 'warrior' | 'goblin',
    at: { warrior: [number, number]; goblin: [number, number, number] },
    script: Record<number, Told>,
  ): [Seen, Seen][] {
    const warrior = spawn(WARRIOR, at.warrior[0], at.warrior[1]);
    const goblin = standing(GOBLIN, ...at.goblin);
    const characters = first === 'warrior' ? [warrior, goblin] : [goblin, warrior];
    const sim = simOf(characters, new FakeWorld(stair(24, 0.125, 0.3)));
    const him = first === 'warrior' ? 0 : 1;
    const seen = (id: number): Seen => ({ ...place(sim, id), y: height(sim, id) });
    return Array.from({ length: 120 }, (_, tick): [Seen, Seen] => {
      step(sim, script[tick]?.(him, 1 - him) ?? []);
      return [seen(him), seen(1 - him)];
    });
  }

  it('lets one climb beside one who comes down, both alike whoever is listed first', () => {
    const at = { warrior: [-1, 0.6], goblin: [5.85, 2.5, -0.6] } as const;
    const script: Record<number, Told> = {
      0: (him, it) => [move(1, 0, 'walk', him), move(-1, 0, 'walk', it)],
    };
    const one = onTheStair('warrior', { warrior: [...at.warrior], goblin: [...at.goblin] }, script);

    expect(
      onTheStair('goblin', { warrior: [...at.warrior], goblin: [...at.goblin] }, script),
    ).toEqual(one);
    const [warrior, goblin] = one.at(-1) ?? expect.fail();
    expect(warrior.y).toBeGreaterThan(1);
    expect(goblin.y).toBe(0);
  });

  it('gives a tread that one walks to and one dodges to, to the dodge, whoever is listed first', () => {
    const at = (): { warrior: [number, number]; goblin: [number, number, number] } => ({
      warrior: [-1, 0],
      goblin: [3, 1.25, 0],
    });
    // He climbs towards it, and it dodges down into his way and stands.
    const script: Record<number, Told> = {
      0: (him) => [move(1, 0, 'walk', him)],
      45: (_, it) => [move(-1, 0, 'walk', it), { kind: 'dodge', character: it }],
      46: (_, it) => [move(0, 0, 'walk', it)],
    };
    const one = onTheStair('warrior', at(), script);

    expect(onTheStair('goblin', at(), script)).toEqual(one);
    const apart = one.map(([warrior, goblin]) => Math.abs(goblin.x - warrior.x));
    expect(Math.min(...apart)).toBeCloseTo(WARRIOR.radius + GOBLIN.radius + CLEARANCE, 6);
    const [warrior, goblin] = one.at(-1) ?? expect.fail();
    expect(warrior.y).toBeGreaterThan(0);
    expect(goblin.y).toBeLessThan(1.25);
  });
});

describe('a character at an edge', () => {
  /** A floor that ends at x = 2. */
  const ledge = new FakeWorld([slab(-10, 2, -10, 10, 0)]);

  it('stops short of it, and makes no noise while held', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0)], ledge);

    run(sim, 60, move(1, 0));

    expect(place(sim).x).toBeGreaterThan(2 - 0.05);
    expect(place(sim).x).toBeLessThanOrEqual(2 + 1e-9);
    expect(height(sim)).toBe(0);
    expect(noise(sim)).toBe(0);
  });

  // With nothing below it there is nowhere to fall to (`fall.test.ts` has the ledges that there are).
  it('dodges no further than its disc is held where there is nothing to fall to', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0)], ledge);

    run(sim, 30, move(1, 0), dodge(0));

    expect(place(sim).x).toBeGreaterThan(2);
    expect(place(sim).x).toBeLessThanOrEqual(2 + WARRIOR.radius + CLEARANCE + 1e-9);
    expect(height(sim)).toBe(0);
  });

  it('leaps no further than its disc is held where there is nothing to fall to', () => {
    const sim = fight([placed({ stats: GOBLIN })], new FakeWorld([slab(-10, 1, -10, 10, 0)]));

    run(sim, 78, use(0, LUNGE));

    // A sixth of 2 m on each of the ticks of the leap.
    expect(place(sim).x).toBeGreaterThan(1 - 2 / 6);
    expect(place(sim).x).toBeLessThanOrEqual(1 + GOBLIN.radius + CLEARANCE + 1e-9);
    expect(height(sim)).toBe(0);
  });

  it.each([
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])('keeps the part of its move towards %s, %s that runs along the edge', (x, z) => {
    for (const [floor, along, across] of [
      [slab(-2, 2, -20, 20, 0), 'z', 'x'],
      [slab(-20, 20, -2, 2, 0), 'x', 'z'],
    ] as const) {
      const sim = simOf([spawn(WARRIOR, 0, 0)], new FakeWorld([floor]));
      run(sim, 70, move(x, z));
      const before = place(sim);

      run(sim, 60);

      expect(Math.abs(place(sim)[along] - before[along])).toBeCloseTo(3 / Math.SQRT2, 9);
      expect(place(sim)[across]).toBe(before[across]);
      expect(Math.abs(place(sim)[across])).toBeLessThanOrEqual(2 + 1e-9);
    }
  });

  /** A floor but for the quarter beyond x = 2 and z = 2. */
  const notched = new FakeWorld([slab(-10, 2, -10, 10, 0), slab(-10, 10, -10, 2, 0)]);

  it.each([
    ['x', 0.8, 0.6, { x: 2.02, z: 1.98 }],
    ['z', 0.6, 0.8, { x: 1.98, z: 2.02 }],
  ])('takes the longer part first where either would hold: along %s', (_, x, z, after) => {
    const sim = simOf([spawn(WARRIOR, 1.98, 1.98)], notched);

    run(sim, 1, move(x, z));

    expect(place(sim).x).toBeCloseTo(after.x, 9);
    expect(place(sim).z).toBeCloseTo(after.z, 9);
  });

  it('takes the shorter part where the longer leads over the drop', () => {
    const sim = simOf([spawn(WARRIOR, 1.98, 0)], ledge);

    run(sim, 1, move(0.8, 0.6));

    expect(place(sim).x).toBe(1.98);
    expect(place(sim).z).toBeCloseTo(0.03, 9);
  });

  it('stays where neither part of its move holds', () => {
    const sim = simOf([spawn(WARRIOR, 1.98, 1.98)], new FakeWorld([slab(-10, 2, -10, 2, 0)]));

    run(sim, 30, move(0.8, 0.6));

    expect(place(sim)).toEqual({ x: 1.98, z: 1.98 });
  });

  it('walks back from a rim, and no further out than its disc is held', () => {
    // The middle is beyond the edge, and the disc still reaches it.
    const out = simOf([spawn(WARRIOR, 2.2, 0)], ledge);

    run(out, 60, move(1, 0));

    expect(place(out).x).toBeGreaterThan(2 + WARRIOR.radius + CLEARANCE - 0.05);
    expect(place(out).x).toBeLessThanOrEqual(2 + WARRIOR.radius + CLEARANCE + 1e-9);
    expect(height(out)).toBe(0);

    run(out, 60, move(-1, 0));
    expect(place(out).x).toBeLessThan(0);
  });
});

/** Whether a body of this size is free where its feet are, as the movement sweeps it. */
function free(world: IWorldQuery, { stats, position }: Sim['characters'][number]): boolean {
  const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
  const swept = { radius: stats.radius + CLEARANCE, height: stats.height };
  return !world.sweep(swept, position, position, hit);
}

/** Tiles of 1 m over 8 by 8 m, each with a top of its own, reaching 5 cm into its neighbours. */
function terraces(rng: Rng): Box[] {
  const tops = [-1, -0.25, 0, 0, 0, 0.125, 0.25, 0.3, 0.6, 1];
  return Array.from({ length: 64 }, (_, tile) => {
    const x = (tile % 8) - 4;
    const z = Math.floor(tile / 8) - 4;
    const top = tops[Math.floor(rng.next() * tops.length)] ?? 0;
    return slab(x, x + 1.05, z, z + 1.05, top);
  });
}

/** Boxes at several heights on a floor, some of them hanging over the head. */
function stacks(rng: Rng): Box[] {
  const floor = slab(-6, 6, -6, 6, 0);
  const boxes = Array.from({ length: 60 }, (): Box => {
    const at = (): number => rng.next() * 8 - 4;
    const top = [0.125, 0.25, 0.3, 0.45, 0.6, 1, 2.2][Math.floor(rng.next() * 7)] ?? 0;
    const size = {
      x: 0.2 + rng.next(),
      y: rng.next() < 0.3 ? 0.2 : top + 0.1,
      z: 0.2 + rng.next(),
    };
    return { centre: { x: at(), y: top - size.y / 2, z: at() }, size };
  });
  return [floor, ...boxes];
}

/** A character that stands on what is under it, clear of everything, somewhere in the middle. */
function somewhere(rng: Rng, world: IWorldQuery, character: Character): Sim | null {
  const x = rng.next() * 6 - 3;
  const z = rng.next() * 6 - 3;
  const y = world.ground(0, { x, y: 0, z });
  if (y === -Infinity) return null;
  const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
  const swept = { radius: character.radius + CLEARANCE, height: character.height };
  const at = { x, y, z };
  return world.sweep(swept, at, at, hit) ? null : simOf([standing(character, x, y, z)], world);
}

/**
 * Walks, and with `dodges` also dodges, about at random on random boxes, and shows each tick. Returns how often the body
 * was told to go where it did not get, for a box or an edge.
 */
function wander(
  rng: Rng,
  boxes: (rng: Rng) => Box[],
  ticks: number,
  check: (world: IWorldQuery, sim: Sim) => void,
  dodges = true,
): { held: number; climbed: number } {
  let held = 0;
  let climbed = 0;
  let walked = 0;
  while (walked < ticks) {
    const world = new FakeWorld(boxes(rng));
    const sim = somewhere(rng, world, rng.next() < 0.5 ? WARRIOR : GOBLIN);
    if (!sim) continue;
    for (let tick = 0; tick < 200; tick += 1) {
      const before = { ...place(sim) };
      const from = height(sim);
      const asked: Command[] = [];
      if (tick % 20 === 0) {
        asked.push(move(rng.next() - 0.5, rng.next() - 0.5, 'run'));
        if (dodges && rng.next() < 0.3) asked.push(dodge(0));
      }
      step(sim, asked);
      walked += 1;
      if (place(sim).x === before.x && place(sim).z === before.z) held += 1;
      if (height(sim) !== from) climbed += 1;
      check(world, sim);
    }
  }
  return { held, climbed };
}

describe('over random walks', () => {
  it('a walk never ends with the middle over a drop', () => {
    const met = wander(
      createRng(911),
      terraces,
      100_000,
      (world, sim) => {
        const [character] = sim.characters;
        if (!character) return;
        const under = world.ground(0, character.position);
        // `expect` is slow, and there are very many of these.
        if (character.position.y - under > STEP + 1e-8) {
          expect.fail(JSON.stringify({ at: character.position, under }));
        }
        // A dodge does, and may hang on a rim: see `fall.test.ts`.
      },
      false,
    );

    expect(met.held).toBeGreaterThan(5000);
    expect(met.climbed).toBeGreaterThan(1000);
  });

  it('no body ends a tick inside a box', () => {
    const met = wander(createRng(353), stacks, 100_000, (world, sim) => {
      const [character] = sim.characters;
      if (character && !free(world, character)) {
        expect.fail(JSON.stringify({ at: character.position, radius: character.stats.radius }));
      }
    });

    expect(met.held).toBeGreaterThan(5000);
    expect(met.climbed).toBeGreaterThan(1000);
  });
});

describe('a change of height', () => {
  /** A step of 25 cm from x = 1, under a ceiling at 1.9 m from x = 0.5. */
  const low = new FakeWorld([
    slab(-10, 10, -10, 10, 0),
    block(1, 3, -5, 5, 0.25),
    { centre: { x: 1.75, y: 2.4, z: 0 }, size: { x: 2.5, y: 1, z: 10 } },
  ]);

  it('that would leave no room is not made, and the body can still leave', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0)], low);

    run(sim, 60, move(1, 0));

    expect(place(sim).x).toBeGreaterThan(0.95);
    expect(place(sim).x).toBeLessThanOrEqual(1);
    expect(height(sim)).toBe(0);
    expect(free(low, sim.characters[0] ?? expect.fail())).toBe(true);

    const before = place(sim).x;
    run(sim, 60, move(-1, 0));
    expect(before - place(sim).x).toBeCloseTo(3, 9);
  });

  // Up on the step of 25 cm the body passes over the kerb of 50 cm, which is too high from the floor.
  it('is not made down into a box that it was passing over', () => {
    const world = new FakeWorld([
      slab(-10, 10, -10, 10, 0),
      block(-5, 1, -5, 5, 0.25),
      block(-5, 5, 0.3, 1, 0.5),
    ]);
    const sim = simOf([standing(WARRIOR, 0, 0.25, 0)], world);

    run(sim, 60, move(1, 0));

    expect(place(sim).x).toBeGreaterThan(0.95);
    expect(place(sim).x).toBeLessThanOrEqual(1 + 1e-9);
    expect(height(sim)).toBe(0.25);
    run(sim, 30, move(-1, 0));
    expect(place(sim).x).toBeLessThan(0);
  });

  it.each([0, 3, 6, 9])('of exactly 0.3 m is a step from a floor at %s m, both ways', (floor) => {
    // As a room writes a box of 30 cm that stands on the floor: by its middle and its height.
    const kerb: Box = {
      centre: { x: 1.5, y: (floor * 100 + 15) / 100, z: 0 },
      size: { x: 1, y: STEP, z: 10 },
    };
    const world = new FakeWorld([slab(-5, 10, -5, 5, floor), kerb]);
    const sim = simOf([standing(WARRIOR, 0, floor, 0)], world);

    run(sim, 30, move(1, 0));
    expect(height(sim)).toBe(kerb.centre.y + kerb.size.y / 2);
    run(sim, 30);

    expect(place(sim).x).toBeCloseTo(3, 9);
    expect(height(sim)).toBe(floor);
  });

  it('is none on a flat floor, where the height stays exactly 0', () => {
    const world = new FakeWorld([slab(-4, 4, -4, 4, 0), slab(-1, 4, -4, 4, 0)]);
    const rng = createRng(77);
    const sim = simOf([spawn(WARRIOR, 0, 0)], world);

    for (let tick = 0; tick < 2000; tick += 1) {
      const asked: Command[] = [];
      if (tick % 20 === 0) {
        asked.push(move(rng.next() - 0.5, rng.next() - 0.5, 'run'));
        if (rng.next() < 0.3) asked.push(dodge(0));
      }
      step(sim, asked);
      expect(Object.is(height(sim), 0)).toBe(true);
    }
  });
});

/** A world with nothing in it has nothing to stand on, and so no edge. */
describe('a character over nothing', () => {
  it('walks as it did', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0)], open);

    run(sim, 60, move(1, 0));

    expect(place(sim).x).toBeCloseTo(3, 12);
    expect(height(sim)).toBe(0);
  });
});
