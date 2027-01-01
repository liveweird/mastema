// The way out of a dungeon, with the real content (docs/milestones/m4-filling.md, "20f"): a walk to
// it leaves, and the hand finds it from all along its grate.
import { actionOf, type Command, handOf, type Point, type Sim, step, workOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, PIECES } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { dungeonOf } from '../apps/game/src/dungeon';
import { cameraAround } from '../apps/game/src/render/camera';
import { worldBoxesOf } from '../apps/game/src/world/pieces';
import { withoutHeld } from '../apps/game/test/rooms';
import { walkTo } from '../apps/game/test/walker';

/** Twice what the work takes. */
const MOST = 240;
/** The lock of the grate (content/pieces/well-grate.json): over its floor, and before its middle. */
const LOCK = { up: 1.15, out: 0.07 };
/** Metres from the middle of the grate along it, and from the face of its lock away from it. */
const ASIDE = [-0.7, -0.6, -0.5, -0.4, -0.25, 0, 0.25, 0.4, 0.5, 0.6, 0.7];
const AWAY = [0.42, 0.5, 0.6, 0.8, 1];

/** The point of the floor under a cursor that rests on `seen`, for the camera that looks at him. */
function under(seen: Point, him: Point): Point {
  const { eye } = cameraAround(him);
  const far = (eye.y - him.y) / (eye.y - seen.y);
  return { x: eye.x + (seen.x - eye.x) * far, y: him.y, z: eye.z + (seen.z - eye.z) * far };
}

/** Asks for the work of the hand and plays on, and returns the kinds of what was told. */
function leave(sim: Sim): string[] {
  const told: string[] = [];
  step(sim, [{ kind: 'interact', character: 0 }]);
  for (let i = 0; i < MOST && !told.includes('ended'); i++) {
    told.push(...sim.events.map(({ kind }) => kind));
    if (told.includes('ended')) break;
    step(sim);
  }
  return told;
}

describe.each([1, 2, 3])('the dungeon of seed %i', (seed) => {
  const { room, plan } = dungeonOf(seed);

  it('has one way out, the Warrior’s', () => {
    expect(room.exits.map(({ side }) => side)).toEqual([entry(CHARACTERS, 'warrior').side]);
  });

  const grate = room.pieces.find(({ piece }) => piece === 'well-grate') ?? expect.fail();
  const { x, y, z } = grate.position;
  const front = z + LOCK.out;
  const lock = { x, y: y + LOCK.up, z: front };
  const aimAt = ({ x, z }: Point): Command => ({ kind: 'aim', character: 0, x, z });

  it('is left by one who walks to the mark before it, looks at its lock and holds on', () => {
    // Alone: with no brain the enemies stand where they are, and one may stand in a doorway.
    const fought = withoutHeld({ ...room, spawns: room.spawns.slice(0, 1) });
    const world = new FakeWorld(worldBoxesOf(fought, PIECES, BURNABLES));
    const sim = createFight(fought, 1, world);
    const to = plan.marks.find(({ mark }) => mark === 'exit')?.position ?? expect.fail();

    expect(walkTo(sim, to).arrived).toBe(true);
    // Long enough to turn right round.
    step(sim, [aimAt(under(lock, to))]);
    for (let tick = 0; tick < 30; tick++) step(sim);
    expect(handOf(sim, 0)).toEqual({ work: 'leave', thing: 0 });

    expect(leave(sim)).toContain('left');
    expect([workOf(sim, 0), actionOf(sim, 0).kind]).toEqual(['none', 'free']);
  });

  /** What his hand would do, for one who stands at `from` with his cursor at `aim` on the floor. */
  function handAt(from: Point, aim: Point, standing = room): string {
    const facing = (Math.atan2(aim.z - from.z, aim.x - from.x) * 180) / Math.PI;
    const [warrior] = standing.spawns;
    if (!warrior) return expect.fail();
    const fought = withoutHeld({ ...standing, spawns: [{ ...warrior, position: from, facing }] });
    const sim = createFight(fought, 1, new FakeWorld(worldBoxesOf(fought, PIECES, BURNABLES)));
    step(sim, [aimAt(aim)]);
    return handOf(sim, 0).work;
  }

  it('is offered all along its grate to one who has his cursor on the lock', () => {
    const missed = ASIDE.flatMap((aside) =>
      AWAY.map((away) => ({ x: x + aside, y, z: front + away }))
        .filter((from) => handAt(from, under(lock, from)) !== 'leave')
        .map((from) => `${String(from.x - x)} m aside, ${String(from.z - front)} m off`),
    );

    expect(missed).toEqual([]);
  });

  it.each([-1, 1])('is not reached through a wall of its head (side %i)', (side) => {
    // Beside the well and behind the face of the grate: within reach, with a wall between.
    const from = { x: x + side * 1.3, y, z: z - 0.6 };
    const end = { x: x + side * 0.7, y, z };
    const open = { ...room, pieces: room.pieces.filter(({ piece }) => piece !== 'stair-head') };

    expect([handAt(from, end), handAt(from, end, open)]).toEqual(['none', 'leave']);
  });
});
