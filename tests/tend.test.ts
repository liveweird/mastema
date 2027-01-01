// A goblin lights a brazier again, with the real pieces (docs/design/ai.md#tending-lights): it stands
// on its holder, which is solid under the flame, and for all that a way and a hand come to it.
import type { Room } from '@mastema/contracts';
import { createSim, type Sim, step } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { entry, PIECES, ROOMS } from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import type { RunningSim } from '../packages/sim/src/sim';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

const room: Room = entry(ROOMS, 'fire');
const BRAZIER = { x: 4, y: 0, z: 0 };
const GOBLIN = 1;

/** The hall of the room of fire with a brazier on its holder, and a goblin who holds a torch. */
function hall(): Sim {
  const built: Room = {
    ...room,
    pieces: [{ piece: 'brazier', position: BRAZIER, turn: 0 }],
    lights: [
      {
        source: 'brazier',
        position: { ...BRAZIER, y: 1.7 },
        lit: true,
        mount: 'none',
        towards: null,
        carriedBy: null,
      },
      {
        source: 'torch',
        position: { x: -1, y: 1.5, z: 0 },
        lit: true,
        mount: 'hand',
        towards: null,
        carriedBy: GOBLIN,
      },
    ],
    burnables: [],
    spawns: [
      // The Warrior, far behind the goblin, whom nobody commands.
      {
        character: 'warrior',
        control: 'player',
        personality: 'training-dummy',
        position: { x: -6.5, y: 0, z: 4 },
        facing: 0,
      },
      {
        character: 'goblin-skirmisher',
        control: 'brain',
        personality: 'goblin-skirmisher',
        position: { x: -1, y: 0, z: 0 },
        facing: 0,
      },
    ],
  };
  return createSim({ ...setupOf(built, 1), world: new FakeWorld(boxesOf(built, PIECES)) });
}

describe('a brazier on its holder', () => {
  it('is known as one that a way leads to, and lit again by the goblin', () => {
    const sim = hall();
    const brazier = (sim as RunningSim).lights[0] ?? expect.fail();
    step(sim);
    brazier.lit = false;
    brazier.brightness = 0;

    let noted = 0;
    let kindledBy: number | null = null;
    for (let tick = 0; tick < 900 && kindledBy === null; tick += 1) {
      step(sim);
      const notes = (sim as RunningSim).tending?.known[GOBLIN] ?? expect.fail('no bearer');
      noted ||= notes[0] ?? 0;
      for (const event of sim.events) {
        if (event.kind === 'kindled') kindledBy = event.character;
      }
    }

    expect(noted).toBeGreaterThan(0);
    expect(kindledBy).toBe(GOBLIN);
    expect(brazier.lit).toBe(true);
  });
});
