import { type Command, hashSim, type SimEvent, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { CHARACTERS, entry, ROOMS } from '../src/content';
import {
  type CommandSource,
  createDuel,
  createFight,
  type Duel,
  playerOf,
  type Pose,
} from '../src/duel';

const room = entry(ROOMS, 'duel');
const world = new FakeWorld(room.boxes);

/** The goblin and the Warrior's ids in the duel room. */
const WARRIOR = 0;
const GOBLIN = 1;

const walkWest: Command = { kind: 'move', character: WARRIOR, x: -1, z: 0, pace: 'walk' };
const stand: Command = { kind: 'move', character: WARRIOR, x: 0, z: 0, pace: 'walk' };

const pose = (): Pose => ({ x: 0, y: 0, z: 0, facingX: 0, facingZ: 0 });

/** A source that gives what it is told to, and writes down what it is asked. */
function pretendInput(given: (tick: number) => readonly Command[] = () => []) {
  const log: string[] = [];
  const source: CommandSource = {
    commands: (sim) => {
      log.push(`asked at ${String(sim.tick)}`);
      return given(sim.tick);
    },
    reset: () => {
      log.push('reset');
    },
  };
  return { source, log };
}

const warriorX = (duel: Duel): number => duel.sim.characters[WARRIOR]?.position.x ?? Number.NaN;

describe('a fight from a room', () => {
  it('places the characters of its spawns, in their order, with their numbers', () => {
    const sim = createFight(room, 1, world);

    expect(sim.tick).toBe(0);
    expect(sim.lights).toHaveLength(2);
    expect(sim.characters.map(({ stats, control }) => [stats.id, control])).toEqual([
      ['warrior', 'player'],
      ['goblin-skirmisher', 'brain'],
    ]);
    expect(sim.characters[GOBLIN]?.skills.map(({ id }) => id)).toEqual(
      entry(CHARACTERS, 'goblin-skirmisher').skills,
    );
    expect(sim.characters[WARRIOR]?.position).toEqual({ x: 7, y: 0, z: 0 });
    expect(sim.characters[WARRIOR]?.facing.x).toBeCloseTo(-1, 9);
  });

  it('hands the direction of a cone and the carrier of a light to the simulation', () => {
    const [torch] = room.lights;
    if (!torch) throw new Error('The duel room has no light');
    const kinds = entry(ROOMS, 'light-kinds');
    const carried = { ...torch, mount: 'hand' as const, carriedBy: GOBLIN };

    const cones = createFight(kinds, 1, new FakeWorld(kinds.boxes)).lights.filter(
      ({ cone }) => cone !== null,
    );
    const sim = createFight({ ...room, lights: [carried] }, 1, world);

    expect(cones.map(({ source }) => source.id)).toEqual(['shaft']);
    // The goblin starts at (−4, 0, −3.5) facing −z, so its left is −x.
    expect(sim.lights[0]?.carriedBy).toBe(GOBLIN);
    expect(sim.lights[0]?.position.x).toBeCloseTo(-4.2, 9);
    expect(sim.lights[0]?.position.y).toBe(1);
    expect(sim.lights[0]?.position.z).toBeCloseTo(-3.7, 9);
  });

  it('knows which of them the player controls', () => {
    expect(playerOf(room)).toBe(WARRIOR);
    expect(playerOf(entry(ROOMS, 'torch-room'))).toBeUndefined();
  });

  it('has nobody in a room without spawns, and still runs', () => {
    const torchRoom = entry(ROOMS, 'torch-room');
    const duel = createDuel({ room: torchRoom, seed: 1, world: new FakeWorld(torchRoom.boxes) });

    duel.tick();

    expect(duel.sim.characters).toEqual([]);
    expect(duel.sim.tick).toBe(1);
  });
});

describe('a tick of a duel', () => {
  it('asks the input for its commands before it steps', () => {
    const input = pretendInput(() => [walkWest]);
    const duel = createDuel({ room, seed: 1, world, input: input.source });

    duel.tick();
    duel.tick();

    expect(input.log).toEqual(['asked at 0', 'asked at 1']);
    expect(warriorX(duel)).toBeCloseTo(7 - 2 * (3 / 60), 9);
  });

  it('runs as the simulation alone does with the same commands', () => {
    const duel = createDuel({
      room,
      seed: 9,
      world,
      input: pretendInput((tick) => (tick === 0 ? [walkWest] : [])).source,
    });
    const alone = createFight(room, 9, world);

    for (let tick = 0; tick < 30; tick++) {
      duel.tick();
      step(alone, tick === 0 ? [walkWest] : []);
    }

    expect(hashSim(duel.sim)).toBe(hashSim(alone));
  });

  it('takes the commands played to it on the next tick only, after those of the input', () => {
    const input = pretendInput((tick) => [[walkWest], [], [stand]][tick] ?? []);
    const duel = createDuel({ room, seed: 1, world, input: input.source });

    duel.play([stand]);
    duel.tick();

    expect(warriorX(duel)).toBe(7);

    duel.play([walkWest]);
    duel.tick();
    // The input says stand. What was played before must not be said again over it.
    duel.tick();

    expect(warriorX(duel)).toBeCloseTo(7 - 3 / 60, 9);
    expect(duel.sim.characters[WARRIOR]?.intent.move).toEqual({ x: 0, z: 0 });
  });

  it('tells its listeners after every tick, while the events are still there', () => {
    const duel = createDuel({ room, seed: 1, world });
    const heard: (readonly [number, readonly SimEvent[]])[] = [];
    duel.listen({ ticked: (sim) => heard.push([sim.tick, sim.events]) });

    duel.tick();
    duel.tick();

    expect(heard.map(([tick]) => tick)).toEqual([1, 2]);
    expect(heard[1]?.[1]).toBe(duel.sim.events);
  });
});

describe('drawing between ticks', () => {
  it('stands where the character stood before the last tick, or where it stands now', () => {
    const duel = createDuel({ room, seed: 1, world });
    duel.play([walkWest]);
    duel.tick();
    duel.tick();

    expect(duel.poseBetween(WARRIOR, 0, pose()).x).toBeCloseTo(7 - 3 / 60, 9);
    expect(duel.poseBetween(WARRIOR, 1, pose()).x).toBeCloseTo(7 - 6 / 60, 9);
    expect(duel.poseBetween(WARRIOR, 0.25, pose()).x).toBeCloseTo(7 - 3.75 / 60, 9);
  });

  it('turns part of the way, and the facing stays one long', () => {
    const duel = createDuel({ room, seed: 1, world });
    duel.play([{ kind: 'aim', character: WARRIOR, x: 7, z: 5 }]);
    duel.tick();

    const before = duel.poseBetween(WARRIOR, 0, pose());
    const half = duel.poseBetween(WARRIOR, 0.5, pose());
    const after = duel.poseBetween(WARRIOR, 1, pose());

    expect(before.facingX).toBeCloseTo(-1, 9);
    expect(after.facingZ).toBeGreaterThan(0.1);
    expect(half.facingZ).toBeGreaterThan(before.facingZ);
    expect(half.facingZ).toBeLessThan(after.facingZ);
    expect(Math.hypot(half.facingX, half.facingZ)).toBeCloseTo(1, 9);
  });

  it('draws at the start where each one was put', () => {
    const duel = createDuel({ room, seed: 1, world });

    for (const part of [0, 0.5, 1]) {
      expect(duel.poseBetween(WARRIOR, part, pose())).toMatchObject({ x: 7, y: 0, z: 0 });
    }
  });

  it('leaves the run as it is', () => {
    const duel = createDuel({ room, seed: 1, world });
    duel.play([walkWest]);
    duel.tick();
    const hash = hashSim(duel.sim);

    duel.poseBetween(WARRIOR, 0.5, pose());

    expect(hashSim(duel.sim)).toBe(hash);
  });
});

describe('a restart', () => {
  it('builds the same fight again on the same world, and tells the input and the listeners', () => {
    const input = pretendInput();
    const duel = createDuel({ room, seed: 7, world, input: input.source });
    const starts: number[] = [];
    duel.listen({ restarted: (sim) => starts.push(sim.tick) });
    const first = duel.sim;
    const start = hashSim(first);
    duel.play([walkWest]);
    for (let tick = 0; tick < 10; tick++) duel.tick();
    const tenth = hashSim(duel.sim);
    // Still waiting when the restart comes: it belongs to the old fight.
    duel.play([walkWest]);

    duel.restart();

    expect(duel.sim).not.toBe(first);
    expect(duel.sim.world).toBe(world);
    expect(hashSim(duel.sim)).toBe(start);
    expect(starts).toEqual([0]);
    expect(input.log.at(-1)).toBe('reset');
    expect(duel.poseBetween(WARRIOR, 0, pose()).x).toBe(7);
    duel.tick();
    expect(warriorX(duel)).toBe(7);

    duel.restart();
    duel.play([walkWest]);
    for (let tick = 0; tick < 10; tick++) duel.tick();
    expect(hashSim(duel.sim)).toBe(tenth);
  });

  it('can take a new seed, and keeps it', () => {
    const duel = createDuel({ room, seed: 7, world });

    duel.restart(8);
    const other = hashSim(duel.sim);
    duel.restart();

    expect(other).toBe(hashSim(createFight(room, 8, world)));
    expect(hashSim(duel.sim)).toBe(other);
  });
});
