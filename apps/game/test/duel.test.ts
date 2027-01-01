import {
  type Command,
  doorOf,
  hashSim,
  lightLevelAt,
  replay,
  type SimEvent,
  step,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, COMBAT_RULES, entry, PIECES, ROOMS } from '../src/content';
import {
  type CommandSource,
  createDuel,
  createFight,
  type Duel,
  playerOf,
  type Pose,
  setupOf,
} from '../src/duel';
import { boxesOf } from '../src/world/pieces';

const room = entry(ROOMS, 'duel');
const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));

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

    const cones = createFight(
      kinds,
      1,
      new FakeWorld(boxesOf(kinds, PIECES, BURNABLES)),
    ).lights.filter(({ cone }) => cone !== null);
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
    const duel = createDuel({
      room: torchRoom,
      seed: 1,
      world: new FakeWorld(boxesOf(torchRoom, PIECES, BURNABLES)),
    });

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
    expect(warriorX(duel)).toBeCloseTo(7 - 2 * (3.3 / 60), 9);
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

    expect(warriorX(duel)).toBeCloseTo(7 - 3.3 / 60, 9);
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

  it('has the checkpoint of its last tick, on a full second and between two', () => {
    const duel = createDuel({ room, seed: 1, world });
    const found: unknown[] = [];
    const meant: unknown[] = [];
    duel.listen({
      ticked: (sim) => {
        if (sim.tick < 60) return;
        found.push(duel.lastCheckpoint());
        meant.push({ tick: sim.tick, hash: hashSim(sim) });
      },
    });

    for (let tick = 0; tick < 61; tick++) duel.tick();

    expect(found).toEqual(meant);
    duel.restart();
    expect(() => duel.lastCheckpoint()).toThrow('tick 0');
  });

  it('gives its listeners the commands of the tick, those of the input before those played', () => {
    const { source } = pretendInput((tick) => (tick === 0 ? [walkWest] : []));
    const duel = createDuel({ room, seed: 1, world, input: source });
    const heard: (readonly Command[])[] = [];
    duel.listen({ ticked: (_sim, commands) => heard.push([...commands]) });

    duel.play([stand]);
    duel.tick();
    duel.tick();

    expect(heard).toEqual([[walkWest, stand], []]);
  });
});

describe('drawing between ticks', () => {
  it('stands where the character stood before the last tick, or where it stands now', () => {
    const duel = createDuel({ room, seed: 1, world });
    duel.play([walkWest]);
    duel.tick();
    duel.tick();

    expect(duel.poseBetween(WARRIOR, 0, pose()).x).toBeCloseTo(7 - 3.3 / 60, 9);
    expect(duel.poseBetween(WARRIOR, 1, pose()).x).toBeCloseTo(7 - 6.6 / 60, 9);
    expect(duel.poseBetween(WARRIOR, 0.25, pose()).x).toBeCloseTo(7 - (1.25 * 3.3) / 60, 9);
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

it('begins each fight with what it is told to change, a restarted one too', () => {
  const duel = createDuel({
    room,
    seed: 1,
    world,
    adapt: (setup) => ({ ...setup, characters: setup.characters.slice(0, 1) }),
  });
  expect(duel.sim.characters).toHaveLength(1);

  duel.restart(2);

  expect(duel.sim.characters).toHaveLength(1);
  expect(duel.recording().setup.characters).toHaveLength(1);
});

describe('a carried light', () => {
  const carrying = {
    ...room,
    lights: room.lights.map((light, index) =>
      index === 0 ? { ...light, mount: 'hand' as const, carriedBy: WARRIOR } : light,
    ),
  };
  const place = () => ({ x: 0, y: 0, z: 0 });

  it('is drawn between two ticks, as its carrier is', () => {
    const duel = createDuel({ room: carrying, seed: 1, world });
    duel.play([walkWest]);
    duel.tick();
    duel.tick();

    for (const part of [0, 0.25, 0.5, 1]) {
      const { x, z } = duel.poseBetween(WARRIOR, part, pose());
      const light = duel.lightBetween(0, part, place());
      const now = duel.poseBetween(WARRIOR, 1, pose());
      const lightNow = duel.sim.lights[0]?.position;
      expect(light.x - x).toBeCloseTo((lightNow?.x ?? 0) - now.x, 9);
      expect(light.z - z).toBeCloseTo((lightNow?.z ?? 0) - now.z, 9);
    }
    expect(duel.lightBetween(0, 0, place()).x).toBeGreaterThan(
      duel.lightBetween(0, 1, place()).x + 0.04,
    );
  });

  it('is after the tick where the simulation has it, to the bit', () => {
    const duel = createDuel({ room: carrying, seed: 1, world });
    duel.play([walkWest]);
    for (let tick = 0; tick < 7; tick++) duel.tick();

    expect(duel.lightBetween(0, 1, place())).toEqual(duel.sim.lights[0]?.position);
  });

  it('goes back to its carrier with a restart', () => {
    const duel = createDuel({ room: carrying, seed: 1, world });
    const start = duel.lightBetween(0, 1, place());
    duel.play([walkWest]);
    for (let tick = 0; tick < 30; tick++) duel.tick();

    duel.restart();

    expect(duel.lightBetween(0, 0, place())).toEqual(start);
  });

  it('leaves the others where they stand', () => {
    const duel = createDuel({ room: carrying, seed: 1, world });
    duel.tick();

    expect(duel.lightBetween(1, 0.5, place())).toEqual(room.lights[1]?.position);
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

describe('what a duel remembers of a fight', () => {
  const practice = entry(ROOMS, 'practice');
  const hall = new FakeWorld(boxesOf(practice, PIECES, BURNABLES));
  const DUMMY = 1;
  const cleave: Command = { kind: 'use', character: WARRIOR, skill: 'cleave' };

  /** Ticks on, with a Cleave whenever the Warrior is free, until the fight ends. */
  function fightItOut(duel: Duel): void {
    while (!duel.ending && duel.sim.tick < 1000) {
      if (duel.sim.tick % 60 === 0) duel.play([cleave]);
      duel.tick();
    }
  }

  it('knows the seed it runs with', () => {
    const duel = createDuel({ room: practice, seed: 7, world: hall });
    expect(duel.seed).toBe(7);

    duel.restart(8);
    expect(duel.seed).toBe(8);
    duel.restart();
    expect(duel.seed).toBe(8);
  });

  it('knows who fell and when, and how the fight ended', () => {
    const duel = createDuel({ room: practice, seed: 1, world: hall });
    let toldAt: number | undefined;
    duel.listen({
      ticked: () => {
        // The listeners can ask on the very tick.
        if (duel.ending) toldAt ??= duel.sim.tick;
      },
    });
    expect(duel.ending).toBeNull();
    expect(duel.diedAt(DUMMY)).toBeNull();

    fightItOut(duel);

    const at = duel.sim.tick;
    expect(duel.sim.characters[DUMMY]?.dead).toBe(true);
    expect(duel.ending).toEqual({ at, winner: 'adventurers', escaped: false });
    expect(duel.diedAt(DUMMY)).toBe(at);
    expect(duel.diedAt(WARRIOR)).toBeNull();
    expect(toldAt).toBe(at);

    // It is told once, and what was told stays.
    duel.tick();
    expect(duel.ending).toEqual({ at, winner: 'adventurers', escaped: false });
  });

  it('forgets it all at a restart', () => {
    const duel = createDuel({ room: practice, seed: 1, world: hall });
    fightItOut(duel);

    duel.restart();

    expect(duel.ending).toBeNull();
    expect(duel.diedAt(DUMMY)).toBeNull();
  });

  it('runs the same after a restart from the end as the first time', () => {
    const duel = createDuel({ room: practice, seed: 1, world: hall });
    const hashAt600 = (): number => {
      while (duel.sim.tick < 600) duel.tick();
      return hashSim(duel.sim);
    };
    const first = hashAt600();
    while (!duel.ending && duel.sim.tick < 2000) duel.tick();
    // A Warrior who stands still is killed by the dummy.
    expect(duel.ending).toMatchObject({ winner: 'greenskins' });

    duel.restart();

    expect(hashAt600()).toBe(first);
  });
});

describe('the recording of a duel', () => {
  // The input gives the same objects again and again, as the keys and the mouse do.
  const move = { kind: 'move' as const, character: WARRIOR, x: -1, z: 0, pace: 'walk' as const };
  const reusing = (): CommandSource =>
    pretendInput((tick) => {
      if (tick % 40 !== 0) return [];
      move.x = tick % 80 === 0 ? -1 : 1;
      return [move];
    }).source;

  it('replays to the same hash: the commands of the input and those played', () => {
    const duel = createDuel({ room, seed: 7, world, input: reusing() });
    for (let tick = 0; tick < 200; tick++) {
      if (tick === 90) duel.play([{ kind: 'use', character: WARRIOR, skill: 'cleave' }]);
      duel.tick();
    }

    const file = JSON.parse(JSON.stringify(duel.recording())) as ReturnType<Duel['recording']>;
    const { sim, differsAt } = replay(file, new FakeWorld(file.setup.boxes));

    expect(file.ticks).toBe(200);
    expect(file.room).toBe(room.id);
    expect(file.commands.map(({ tick }) => tick)).toEqual([1, 41, 81, 91, 121, 161]);
    expect(differsAt).toBeNull();
    expect(hashSim(sim)).toBe(hashSim(duel.sim));
  });

  it('begins anew with a restart, with the new seed', () => {
    const duel = createDuel({ room, seed: 7, world, input: reusing() });
    for (let tick = 0; tick < 50; tick++) duel.tick();

    duel.restart(8);
    expect(duel.recording()).toMatchObject({ ticks: 0, commands: [] });
    for (let tick = 0; tick < 30; tick++) duel.tick();

    const file = duel.recording();
    expect(file.setup.seed).toBe(8);
    expect(file.ticks).toBe(30);
    expect(replay(file, world).differsAt).toBeNull();
  });
});

describe('the setup of a room', () => {
  it('has the rules of a web only with one, across a way or over a thing', () => {
    const web = entry(ROOMS, 'web');
    const over = {
      ...room,
      treasures: [{ position: { x: 0, y: 0, z: 0 }, worth: 1 }],
      webs: [{ over: 'treasure' as const, thing: 0 }],
    };

    expect(setupOf(room, 1).rules.combat.web).toBeUndefined();
    expect(setupOf(web, 1).rules.combat.web).toEqual(entry(COMBAT_RULES, 'rules').web);
    expect(setupOf(over, 1).rules.combat.web).toEqual(entry(COMBAT_RULES, 'rules').web);
    expect(setupOf(over, 1).webs).toEqual(over.webs);
    // And no key of webs over things without one.
    expect(Object.keys(setupOf({ ...web, webs: [] }, 1))).not.toContain('webs');
  });

  it('carries the areas and doorways of one with doorways, and has neither key without', () => {
    const doors = entry(ROOMS, 'doors');

    const setup = setupOf(doors, 1);
    expect(setup.areas).toEqual(doors.areas);
    expect(setup.doorways).toEqual(doors.doorways);
    expect(doors.doorways.length).toBeGreaterThan(0);

    const without = Object.keys(setupOf(room, 1));
    expect(without).toEqual(['seed', 'boxes', 'lights', 'rules', 'characters']);
  });

  it('shuts the door of the room doors from the start, to the light of its torch too', () => {
    const doors = entry(ROOMS, 'doors');
    const sim = createFight(doors, 1, new FakeWorld(boxesOf(doors, PIECES, BURNABLES)));
    /** On the floor behind the first gap, as seen from the torch in his hand. */
    const behind = { x: -0.6, y: 0, z: -3 };
    const beside = { x: 1.4, y: 0, z: -1.5 };

    expect(doorOf(sim, 0)).toEqual({
      shut: true,
      since: -1000,
      web: false,
      burned: false,
      thing: 0,
    });
    expect(doorOf(sim, 1)).toBeNull();
    expect(lightLevelAt(sim, beside)).toBeGreaterThan(0.3);
    const torch = sim.lights[0]?.position;
    if (!torch) throw new Error('The room has no torch');
    expect(sim.world.lineOfSight(torch, behind)).toBe(false);
  });
});
