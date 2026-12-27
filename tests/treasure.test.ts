// The treasure of a dungeon, with the real content (docs/milestones/m4-filling.md, "20g"): one who
// walks to it takes it, and the run keeps that it is gone.
import { handOf, type Point, type Sim, step, treasureOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { entry, PIECES, ROOMS } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { dungeonOf } from '../apps/game/src/dungeon';
import { cameraAround } from '../apps/game/src/render/camera';
import { boxesOf } from '../apps/game/src/world/pieces';
import { walkTo } from '../apps/game/test/walker';

/** More than the work takes. */
const MOST = 60;

/** Asks for the work of the hand and plays on, and returns what was taken. */
function take(sim: Sim): string[] {
  const taken: string[] = [];
  step(sim, [{ kind: 'interact', character: 0 }]);
  for (let i = 0; i < MOST; i++) {
    for (const event of sim.events) if (event.kind === 'took') taken.push(event.item);
    step(sim);
  }
  return taken;
}

// The first has an ossuary and a vault, the next two have side rooms of the other kinds.
describe.each([1, 2, 3])('the dungeon of seed %i', (seed) => {
  const { room } = dungeonOf(seed);

  it('has its treasure taken by one who walks to it', () => {
    // Alone: with no brain the enemies stand where they are, and one may stand in a doorway.
    const fought = { ...room, spawns: room.spawns.slice(0, 1) };
    expect(room.treasures.length).toBeGreaterThanOrEqual(2);

    for (const [place, { position }] of room.treasures.entries()) {
      const sim = createFight(fought, 1, new FakeWorld(boxesOf(fought, PIECES)));

      expect(walkTo(sim, position).arrived).toBe(true);
      expect(take(sim)).toEqual(['treasure']);
      expect(treasureOf(sim, place)).toBe(0);
    }
  });
});

// The reliquary of content/pieces/, on a bare floor. It is not solid, so one may stand in it.
describe('the reliquary and the hand', () => {
  const floor = {
    centre: { x: 0, y: -0.2, z: 0 },
    size: { x: 8, y: 0.4, z: 8 },
    stone: 'floor',
  } as const;
  const practice = entry(ROOMS, 'practice');
  const [warrior] = practice.spawns;
  const bare = {
    ...practice,
    boxes: [floor],
    pieces: [],
    lights: [],
    treasures: [{ position: { x: 0, y: 0, z: 0 } }],
  };
  const world = new FakeWorld(boxesOf(bare, PIECES));

  /** Places of the casket that a cursor can rest on: its step, its eaves, its ridge and its cross. */
  const SEEN = [
    { x: 0, y: 0.35, z: 0 },
    { x: -0.36, y: 0.16, z: -0.24 },
    { x: 0.36, y: 0.16, z: 0.24 },
    { x: -0.3, y: 0.47, z: 0.17 },
    { x: 0.3, y: 0.47, z: -0.17 },
    { x: 0, y: 0.66, z: 0 },
    { x: 0, y: 0.85, z: 0 },
  ];
  /** Metres from its middle to his, out to the reach of the hand. */
  const AWAY = [0, 0.2, 0.4, 0.55, 0.7, 0.9, 1.1, 1.3, 1.49];
  const ANGLES = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);

  /** The point of the floor under a cursor that rests on `seen`, for the camera that looks at him. */
  function under(seen: Point, him: Point): Point {
    const { eye } = cameraAround(him);
    const far = (eye.y - him.y) / (eye.y - seen.y);
    return { x: eye.x + (seen.x - eye.x) * far, y: him.y, z: eye.z + (seen.z - eye.z) * far };
  }

  /** What his hand would do, for one who stands at `from` with his cursor at `aim` on the floor. */
  function handAt(from: Point, aim: Point): string {
    if (!warrior) return expect.fail();
    const facing = (Math.atan2(aim.z - from.z, aim.x - from.x) * 180) / Math.PI;
    const sim = createFight(
      { ...bare, spawns: [{ ...warrior, position: from, facing }] },
      1,
      world,
    );
    step(sim, [{ kind: 'aim', character: 0, x: aim.x, z: aim.z }]);
    return handOf(sim, 0).work;
  }

  // Behind it, as the camera sees it, the floor under such a cursor lies behind him too.
  it('is offered all round it to one who has his cursor on it', () => {
    const missed = ANGLES.flatMap((angle) =>
      AWAY.flatMap((away) => {
        const from = { x: away * Math.cos(angle), y: 0, z: away * Math.sin(angle) };
        return SEEN.filter((seen) => handAt(from, under(seen, from)) !== 'treasure').map(
          (seen) => `${String(away)} m off at ${String(angle)}, the cursor ${String(seen.y)} m up`,
        );
      }),
    );

    expect(missed).toEqual([]);
  });
});
