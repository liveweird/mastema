// The treasure of a dungeon, with the real content (docs/milestones/m4-filling.md, "20g"): one who
// walks to it takes it, and the run keeps that it is gone.
import type { Room } from '@mastema/contracts';
import { type Box, handOf, type Point, type Sim, step, treasureOf, webOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { dungeonOf } from '../apps/game/src/dungeon';
import { cameraAround } from '../apps/game/src/render/camera';
import { boxesOf, worldBoxesOf } from '../apps/game/src/world/pieces';
import { withoutHeld } from '../apps/game/test/rooms';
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

// The first has a side room of the crypt and a vault, the next two have ossuaries.
describe.each([1, 2, 3])('the dungeon of seed %i', (seed) => {
  const { room } = dungeonOf(seed);

  it('has its treasure taken by one who walks to it', () => {
    // Alone: with no brain the enemies stand where they are, and one may stand in a doorway.
    const fought = withoutHeld({ ...room, spawns: room.spawns.slice(0, 1) });
    expect(room.treasures.length).toBeGreaterThanOrEqual(2);

    for (const [place, { position }] of room.treasures.entries()) {
      const sim = createFight(fought, 1, new FakeWorld(worldBoxesOf(fought, PIECES, BURNABLES)));

      expect(walkTo(sim, position).arrived).toBe(true);
      // One under a web takes a press for the web first, which takes nothing.
      const web = fought.webs.findIndex(
        ({ over, thing }) => over === 'treasure' && thing === place,
      );
      if (web >= 0) {
        expect(take(sim)).toEqual([]);
        expect(webOf(sim, web)?.whole).toBe(false);
      }
      expect(take(sim)).toEqual(['treasure']);
      expect(treasureOf(sim, place)).toBe(0);
    }
  });
});

/** Metres about a treasure that hold all that a hand near it can come upon. */
const ABOUT = 6;
/** What the player's body needs about its middle. */
const BODY = 0.45;

/** One treasure and what is about it, moved so that it stands in the origin. */
function cutOut(room: Room, { x, y, z }: Point): { room: Room; boxes: Box[] } {
  const moved = <T extends Point>(at: T): T => ({ ...at, x: at.x - x, y: at.y - y, z: at.z - z });
  const isAbout = (at: Point): boolean =>
    Math.abs(at.x) < ABOUT && Math.abs(at.z) < ABOUT && Math.abs(at.y) < 3;
  const boxes = boxesOf(room, PIECES, BURNABLES)
    .map((box) => ({ ...box, centre: moved(box.centre) }))
    .filter(
      ({ centre, size }) =>
        Math.abs(centre.x) < ABOUT + size.x / 2 && Math.abs(centre.z) < ABOUT + size.z / 2,
    );
  const lights = room.lights
    .filter(({ carriedBy }) => carriedBy === null)
    .map((light) => ({ ...light, position: moved(light.position) }))
    .filter(({ position }) => isAbout(position));
  const own = room.lights.filter(({ carriedBy }) => carriedBy === 0);
  return {
    room: {
      ...room,
      boxes: [],
      pieces: [],
      areas: [],
      doorways: [],
      exits: [],
      // They name things by their places, which the cut changes. The reliquary is bare here.
      webs: [],
      lights: [...own, ...lights],
      treasures: [{ position: { x: 0, y: 0, z: 0 }, worth: 100 }],
    },
    boxes,
  };
}

/** Whether nothing solid is where a body would stand on the floor of the origin. */
const hasRoom = (boxes: readonly Box[], at: Point): boolean =>
  !boxes.some(
    ({ centre, size }) =>
      centre.y + size.y / 2 > 0.02 &&
      centre.y - size.y / 2 < 1.8 &&
      Math.abs(at.x - centre.x) < size.x / 2 + BODY &&
      Math.abs(at.z - centre.z) < size.z / 2 + BODY,
  );

// The reliquary of content/pieces/, on a bare floor and in side rooms of every kind, where a wall
// torch may hang by it. It is not solid, so one may stand in it.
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
    treasures: [{ position: { x: 0, y: 0, z: 0 }, worth: 100 }],
  };
  const places = [
    { name: 'on a bare floor', room: bare, boxes: boxesOf(bare, PIECES, BURNABLES) },
    ...[1, 3].flatMap((seed) => {
      const { room } = dungeonOf(seed);
      return room.treasures.map(({ position }, place) => ({
        name: `in side room ${String(place)} of dungeon ${String(seed)}`,
        ...cutOut(room, position),
      }));
    }),
  ];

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
  function handAt(room: Room, world: FakeWorld, from: Point, aim: Point): string {
    if (!warrior) return expect.fail();
    const facing = (Math.atan2(aim.z - from.z, aim.x - from.x) * 180) / Math.PI;
    const alone = { ...room, spawns: [{ ...warrior, position: from, facing }] };
    const sim = createFight(withoutHeld(alone), 1, world);
    step(sim, [{ kind: 'aim', character: 0, x: aim.x, z: aim.z }]);
    return handOf(sim, 0).work;
  }

  // Behind it, as the camera sees it, the floor under such a cursor lies behind him too.
  it.each(places)('is offered $name to one who has his cursor on it', ({ room, boxes }) => {
    const world = new FakeWorld(boxes);
    const stands = ANGLES.flatMap((angle) =>
      AWAY.map((away) => ({ x: away * Math.cos(angle), y: 0, z: away * Math.sin(angle) })),
    ).filter((from) => hasRoom(boxes, from));
    const missed = stands.flatMap((from) =>
      SEEN.map((seen) => ({ seen, work: handAt(room, world, from, under(seen, from)) }))
        .filter(({ work }) => work !== 'treasure')
        .map(
          ({ seen, work }) =>
            `${work} from ${from.x.toFixed(2)}, ${from.z.toFixed(2)}, the cursor ${String(seen.y)} m up`,
        ),
    );

    expect(stands.length).toBeGreaterThan(30);
    expect(missed).toEqual([]);
  });

  it('is tried where a wall torch hangs within reach of the same hand', () => {
    const byIt = places.filter(({ room }) =>
      room.lights.some(
        ({ carriedBy, position: { x, z } }) => carriedBy === null && x * x + z * z < 1.5 * 1.5,
      ),
    );

    expect(byIt.length).toBeGreaterThanOrEqual(2);
  });
});
