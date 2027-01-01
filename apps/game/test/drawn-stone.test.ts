// The stone that is drawn and is not solid (scene/drawn-stone.ts): how much higher a thing at rest in
// it is drawn.
import type { Room, RoomPiece } from '@mastema/contracts';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import type { RunningSim } from '../../../packages/sim/src/sim';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { createDuel } from '../src/duel';
import { createRise } from '../src/scene/drawn-stone';
import { boxesOf, worldBoxesOf } from '../src/world/pieces';
import { withTreasure } from './rooms';

/** A reliquary where the Warrior stands, and another far off. */
const room = withTreasure(entry(ROOMS, 'practice'), 1);
const [reliquary] = room.treasures;
if (!reliquary) throw new Error('There is no treasure');
const { x, y, z } = reliquary.position;

function built(of: Room = room) {
  const duel = createDuel({
    room: of,
    seed: 1,
    world: new FakeWorld(boxesOf(of, PIECES, BURNABLES)),
  });
  return { duel, rise: createRise(of, duel) };
}

/** A torch on the floor lies this far over it. */
const LIES = 0.3;
/** The ridge of a reliquary's roof, over its floor. */
const RIDGE = 0.68;

describe('a torch at a reliquary', () => {
  const torch = (dx: number, dz: number) => ({ x: x + dx, y: y + LIES, z: z + dz });

  it('rests where it is beside one', () => {
    const { rise } = built();

    for (const [dx, dz] of [
      [0.39, 0],
      [-0.39, 0],
      [0, 0.27],
      [0, -0.27],
      [2, 2],
    ] as const) {
      expect(rise(torch(dx, dz), LIES), `${String(dx)}, ${String(dz)}`).toBe(0);
    }
  });

  it('is drawn on the ridge from the edge of its step to its middle', () => {
    const { rise } = built();

    for (const [dx, dz] of [
      [0, 0],
      [0.38, 0.26],
      [-0.38, -0.26],
    ] as const) {
      expect(rise(torch(dx, dz), LIES), `${String(dx)}, ${String(dz)}`).toBeCloseTo(RIDGE, 9);
    }
  });

  it('is on the floor again once the treasure is taken, and on the roof after a restart', () => {
    const { duel, rise } = built();

    duel.play([{ kind: 'interact', character: 0 }]);
    for (let tick = 0; tick < 40; tick++) duel.tick();

    expect(rise(torch(0, 0), LIES)).toBe(0);

    duel.restart();

    expect(rise(torch(0, 0), LIES)).toBeCloseTo(RIDGE, 9);
  });

  it('is left alone on a floor below, and over the roof', () => {
    const { rise } = built();

    expect(rise({ x, y: y - 3 + LIES, z }, LIES)).toBe(0);
    expect(rise({ x, y: y + RIDGE + LIES, z }, LIES)).toBe(0);
    // Half way up, it comes up by the rest.
    expect(rise({ x, y: y + 0.5 + LIES, z }, LIES)).toBeCloseTo(RIDGE - 0.5, 9);
  });

  it('raises what lies on the floor with nothing under it, as a flask does', () => {
    const { rise } = built();

    expect(rise({ x, y, z }, 0)).toBeCloseTo(RIDGE, 9);
  });
});

describe('the stair behind the way out', () => {
  const at = { x: 10, y: 6, z: 20 };
  const grate = (turn: RoomPiece['turn']) =>
    built({ ...room, treasures: [], pieces: [{ piece: 'well-grate', position: at, turn }] }).rise;
  const floor = (dx: number, dz: number) => ({ x: at.x + dx, y: at.y, z: at.z + dz });

  it('raises nothing before the grate, between it and the first step, or beside the stair', () => {
    const rise = grate(0);

    for (const [dx, dz] of [
      [0, 0.5],
      [0, -0.1],
      [0.73, -1],
      [-0.73, -1],
      [0, -2],
    ] as const) {
      expect(rise(floor(dx, dz), 0), `${String(dx)}, ${String(dz)}`).toBe(0);
    }
  });

  it('raises a thing onto the step under it, each a quarter of a metre higher', () => {
    const rise = grate(0);

    for (let step = 1; step <= 9; step++) {
      // The middle of the step: they begin 0.14 m behind the grate and are 0.2 m deep.
      const dz = -0.14 - (step - 0.5) * 0.2;
      expect(rise(floor(0.5, dz), 0), String(step)).toBeCloseTo(step * 0.25, 9);
    }
  });

  it('brings what stands in the wall behind it up to the top step', () => {
    const rise = grate(0);

    expect(rise({ ...floor(0, -1.93), y: at.y + 1.6 }, 0)).toBeCloseTo(9 * 0.25 - 1.6, 9);
    expect(rise({ ...floor(0, -1.93), y: at.y + 2.3 }, 0)).toBe(0);
  });

  it('turns with its piece', () => {
    const middle = -1.04;
    // A quarter turn takes what lay towards -z to +x, and so on round.
    for (const [turn, dx, dz] of [
      [90, -middle, 0],
      [180, 0, -middle],
      [270, middle, 0],
    ] as const) {
      const rise = grate(turn);
      expect(rise(floor(dx, dz), 0), String(turn)).toBeCloseTo(5 * 0.25, 9);
      expect(rise(floor(-dx, -dz), 0), String(turn)).toBe(0);
    }
  });
});

describe('a torch at what is left of a barrel', () => {
  const fire = entry(ROOMS, 'fire');
  const at = fire.burnables[0]?.position ?? { x: 0, y: 0, z: 0 };
  const torch = { x: at.x + 0.1, y: at.y + LIES, z: at.z };

  it('is drawn on the boards once it has burnt out, and not while it stands', () => {
    const duel = createDuel({
      room: fire,
      seed: 1,
      world: new FakeWorld(worldBoxesOf(fire, PIECES, BURNABLES)),
    });
    const rise = createRise(fire, duel);
    expect(rise(torch, LIES)).toBe(0);

    const { burnables } = duel.sim as RunningSim;
    if (burnables) burnables.stage[0] = 'burnt';

    expect(rise(torch, LIES)).toBeCloseTo(0.08, 9);
    expect(rise({ ...torch, x: at.x + 0.4 }, LIES)).toBe(0);
  });
});
