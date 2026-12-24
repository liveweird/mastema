// One case at a time: how a character walks, turns, slides and stops.
import type { Character } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type CharacterSpawn,
  type Command,
  createSim,
  type IWorldQuery,
  type Pace,
  type Sim,
  step,
} from '../src';
import { FakeWorld } from '../src/testing/fake-world';
import { GOBLIN, open, RULES, spawn, WARRIOR } from './fixtures';
import { block } from './walks';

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

  it('walks over what is lower than the step', () => {
    const sim = simOf([spawn(WARRIOR, 0, 0)], new FakeWorld([block(1, 2, -5, 5, 0.25)]));

    run(sim, 60, move(1, 0));

    expect(place(sim).x).toBeCloseTo(3, 12);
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
