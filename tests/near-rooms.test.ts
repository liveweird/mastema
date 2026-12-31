// The near grid in the rooms of the game: along random walks, so that many moves touch something,
// every sweep and ray is what the loop over all boxes says, to the last bit.
import type { Room } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { boxesOf } from '../apps/game/src/world/pieces';
import { measuringDungeon } from '../apps/game/test/tiles';
import { held } from '../packages/sim/test/reference/compare';
import { createRng } from '../packages/sim/src/rng';

/** The bodies of the game, in metres. */
const RADII = [0.3, 0.4, 0.45, 0.55] as const;
const MOVES = 100_000;

/**
 * Walkers from each place where a character starts, one step each in turn. One that is stopped turns
 * away, so most walk along the walls and into them.
 */
function walkers(room: Room, seed: number) {
  const rng = createRng(seed);
  const world = held(boxesOf(room, PIECES, BURNABLES));
  const walking = room.spawns.map(({ position }) => ({
    x: position.x,
    z: position.z,
    wayX: 1,
    wayZ: 0,
  }));
  let asked = 0;
  const turn = (walker: (typeof walking)[number]): void => {
    const x = rng.next() - 0.5;
    const z = rng.next() - 0.5;
    const long = Math.sqrt(x * x + z * z) || 1;
    walker.wayX = x / long;
    walker.wayZ = z / long;
  };
  for (const walker of walking) turn(walker);

  return {
    world,
    walk(moves: number): void {
      for (const end = asked + moves; asked < end; asked += 1) {
        const walker = walking[asked % walking.length];
        const radius = RADII[(asked % walking.length) % RADII.length];
        if (!walker || radius === undefined) throw new Error('Nobody walks');
        const body = { radius, height: 1.8 };
        const from = { x: walker.x, y: 0, z: walker.z };
        // A tick's step, and now and then a way of up to 30 m, which is only asked about.
        const far = rng.next() < 0.02;
        const length = far ? 30 * rng.next() : 0.01 + 0.32 * rng.next();
        const to = { x: from.x + walker.wayX * length, y: 0, z: from.z + walker.wayZ * length };
        const share = world.sweep(body, from, to);
        if (asked % 10 === 0) {
          const reach = 30 * rng.next();
          world.ray(
            { x: from.x, y: 0.1 + 2 * rng.next(), z: from.z },
            { x: from.x + walker.wayZ * reach, y: 3 * rng.next(), z: from.z - walker.wayX * reach },
          );
        }
        if (far) continue;
        walker.x += (to.x - from.x) * share;
        walker.z += (to.z - from.z) * share;
        if (share < 1 || rng.next() < 0.02) turn(walker);
      }
    },
  };
}

/** Walks `MOVES` in equal parts, each a test of its own, so that none runs long. */
function along(name: string, room: Room, parts: number, seed: number): void {
  describe(name, () => {
    const walk = walkers(room, seed);

    it.each(Array.from({ length: parts }, (_, part) => part))(
      `the grid answers as all boxes do (part %i of ${String(parts)})`,
      () => {
        const before = walk.world.stopped.sweeps;
        walk.walk(MOVES / parts);
        // Many of them touch something.
        expect(walk.world.stopped.sweeps - before).toBeGreaterThan(MOVES / parts / 20);
      },
    );
  });
}

along('in the catacomb', entry(ROOMS, 'catacomb'), 4, 1);
along('in the twelve catacombs', measuringDungeon(), 10, 2);
