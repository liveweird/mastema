// Enemies on their way home through the shut doors of generated dungeons (slice 16b of
// docs/milestones/m4-doors.md). Ways are made with every door open, so one can bend just short of a
// door, where the door leaves the body no room to stand.
import type { Room } from '@mastema/contracts';
import { createSim, type Point, step } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { PIECES } from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import { dungeonOf } from '../apps/game/src/dungeon';
import { boxesOf } from '../apps/game/src/world/pieces';
import type { RunningSim } from '../packages/sim/src/sim';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

/** One enemy that has given up and goes home, and the ticks that it takes, or `null` after a minute. */
function home(seed: number, character: string, from: Point, post: Point): number | null {
  const { room } = dungeonOf(seed);
  const [player] = room.spawns;
  if (!player) throw new Error('A dungeon has the Warrior');
  const alone: Room = {
    ...room,
    lights: [],
    spawns: [
      // Far out of the way, on nothing that the enemy could hear or see.
      { ...player, position: { x: from.x + 500, y: from.y, z: from.z } },
      { character, control: 'brain', personality: 'orc-warrior', position: from, facing: 90 },
    ],
  };
  const world = new FakeWorld(boxesOf(room, PIECES));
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
    expect(home(29, 'orc-warrior', from, { x: 18.2, y: 3, z: -8.575 })).not.toBeNull();
  });
});
