// Enemies on their way home through a shut door (slice 16b of docs/milestones/m4-doors.md). Ways are
// made with every door open, so one can bend just short of a door, where the door leaves the body no
// room to stand. The two rooms are those of the dungeon of seed 29 where this was found, as its
// templates were then: a door in a wall of 0.3 m. In a wall of 1 m no way bends that near a door.
import type { Room, RoomBox } from '@mastema/contracts';
import { createSim, type Point, step } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { setupOf } from '../apps/game/src/duel';
import type { RunningSim } from '../packages/sim/src/sim';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

/** A wall of `width` by `depth` metres about a point of the floor, which is at 3 m. */
const wall = (x: number, z: number, width: number, depth: number, height = 3.3): RoomBox => ({
  stone: 'wall',
  centre: { x, y: 2.7 + height / 2, z },
  size: { x: width, y: height, z: depth },
});
/** A wall towards the camera. */
const low = (x: number, z: number, width: number, depth: number): RoomBox =>
  wall(x, z, width, depth, 1.3);
const floor = (x: number, z: number, width: number, depth: number): RoomBox => ({
  stone: 'floor',
  centre: { x, y: 2.85, z },
  size: { x: width, y: 0.3, z: depth },
});

/** A side room and, towards +z of it, a chamber, with a shut door between them. */
const ROOMS: Room = {
  id: 'side-and-chamber',
  atmosphere: 'catacomb',
  boxes: [
    floor(28, -20, 8.1, 8.1),
    wall(24.1, -23.525, 0.3, 1.05),
    wall(24.1, -18.475, 0.3, 5.05),
    wall(24.475, -23.9, 1.05, 0.3),
    wall(26, -23.9, 2.1, 0.3),
    wall(29.525, -23.9, 5.05, 0.3),
    low(31.9, -23.525, 0.3, 1.05),
    low(31.9, -22, 0.3, 2.1),
    low(31.9, -18.475, 0.3, 5.05),
    low(24.475, -16.1, 1.05, 0.3),
    low(29.525, -16.1, 5.05, 0.3),
    floor(22, -12, 12.1, 8.1),
    wall(16.1, -15.525, 0.3, 1.05),
    wall(16.1, -10.475, 0.3, 5.05),
    wall(20.475, -15.9, 9.05, 0.3),
    wall(27.525, -15.9, 1.05, 0.3),
    low(27.9, -13.525, 0.3, 5.05),
    low(27.9, -8.475, 0.3, 1.05),
    low(16.475, -8.1, 1.05, 0.3),
    low(23.525, -8.1, 9.05, 0.3),
  ],
  pieces: [],
  lights: [],
  spawns: [],
  areas: [
    { centre: { x: 28, y: 4.35, z: -20 }, size: { x: 8, y: 3.3, z: 8 } },
    { centre: { x: 22, y: 4.35, z: -12 }, size: { x: 12, y: 3.3, z: 8 } },
  ],
  doorways: [
    {
      centre: { x: 26, y: 4.35, z: -15.9 },
      size: { x: 2.1, y: 3.3, z: 0.3 },
      between: [0, 1],
      door: 'shut',
    },
  ],
  exits: [],
  treasures: [],
  finds: [],
  burnables: [],
  webs: [],
};

/** One enemy that has given up and goes home, and the ticks that it takes, or `null` after a minute. */
function home(character: string, from: Point, post: Point): number | null {
  const alone: Room = {
    ...ROOMS,
    spawns: [
      // Far out of the way, on nothing that the enemy could hear or see.
      {
        character: 'warrior',
        control: 'player',
        personality: 'average-player',
        position: { x: from.x + 500, y: from.y, z: from.z },
        facing: 0,
      },
      { character, control: 'brain', personality: 'orc-warrior', position: from, facing: 90 },
    ],
  };
  const world = new FakeWorld(ROOMS.boxes);
  const sim = createSim({ ...setupOf(alone, 1), world }) as RunningSim;
  step(sim);
  const senses = sim.senses[1] ?? expect.fail();
  Object.assign(senses.post, post);
  Object.assign(sim.views[1]?.post ?? expect.fail(), post);
  for (const known of [senses.now[0], ...senses.ring.map(([first]) => first)]) {
    if (!known) continue;
    Object.assign(known, { stage: 'gaveUp', since: sim.tick, tick: sim.tick });
    Object.assign(known.place, from);
  }
  const self = sim.characters[1] ?? expect.fail();
  for (let ticks = 1; ticks <= 3600; ticks += 1) {
    step(sim);
    const { x, z } = self.position;
    if (Math.hypot(x - post.x, z - post.z) <= self.stats.radius) return ticks;
  }
  return null;
}

describe('one whose way bends just short of a shut door', () => {
  it.each([
    { x: 29.45, y: 3, z: -17.59 },
    { x: 28, y: 3, z: -17 },
    { x: 26, y: 3, z: -20 },
    { x: 27, y: 3, z: -17 },
  ])('opens it and comes home, from $x, $z', (from) => {
    expect(home('orc-warrior', from, { x: 18.2, y: 3, z: -8.575 })).not.toBeNull();
  });
});
