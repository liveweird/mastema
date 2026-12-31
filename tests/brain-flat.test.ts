// On a flat floor the edges change nothing for a brain (decision 31 of docs/milestones/m4.md): how far
// its body can go is how far the sweep says, in the room of the duel with the real numbers.
import type { Room } from '@mastema/contracts';
import { step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { clearance } from '../packages/sim/src/brain/steer';
import type { RunningSim } from '../packages/sim/src/sim';
import { draws } from './random-rooms';

it('on a flat floor an edge changes no clearance', () => {
  const room = entry(ROOMS, 'duel');
  const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
  const spawns: Room['spawns'] = [
    {
      character: 'goblin-skirmisher',
      control: 'brain',
      personality: 'goblin-skirmisher',
      position: { x: 0, y: 0, z: 3 },
      facing: 0,
    },
  ];
  const sim = createFight({ ...room, spawns }, 1, world) as RunningSim;
  step(sim);
  const view = sim.views[0];
  if (!view) throw new Error('It does not think');
  const shape = { radius: view.own.radius + 0.01, height: view.own.height };
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  const r = draws(7);
  let asked = 0;
  let stopped = 0;
  while (asked < 2000) {
    const from = { x: -9 + 18 * r(), y: 0, z: -7 + 14 * r() };
    if (world.sweep(shape, from, from, hit)) continue;
    const turn = 2 * Math.PI * r();
    const x = Math.cos(turn);
    const z = Math.sin(turn);
    const length = 0.1 + 4 * r();
    const to = { x: from.x + x * length, y: 0, z: from.z + z * length };
    const free = world.sweep(shape, from, to, hit) ? hit.fraction : 1;
    Object.assign(view.own.position, from);
    const found = clearance(view, x, z, length);
    asked += 1;
    stopped += free < 1 ? 1 : 0;
    if (found !== free) expect({ from, x, z, length, found }).toEqual({ found: free });
  }

  // Walls and pillars are met often enough for the property to mean something.
  expect(stopped).toBeGreaterThan(200);
});
