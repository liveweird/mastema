// Height in the real rooms, with the real numbers (decisions 21, 22 and 24 of docs/milestones/m4.md):
// what a hand still gets at, whom a fire still burns and where the bottom of a room is.
import type { Room } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Body, CLEARANCE, describeEffects, type Point, step } from '@mastema/sim';

import {
  CHARACTERS,
  COMBAT_RULES,
  entry,
  LIGHT_SOURCES,
  PIECES,
  ROOMS,
  BURNABLES,
} from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { worldBoxesOf } from '../apps/game/src/world/pieces';
import { walkedFrom } from '../apps/game/test/standing';
import { reachOf } from '../packages/sim/src/fires';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

/** The rooms where somebody starts: in the others, made for the picture, nobody walks. */
const rooms = Object.values(ROOMS).filter(({ spawns }) => spawns.length > 0);
const bodies = Object.values(CHARACTERS);
const { hand } = entry(COMBAT_RULES, 'rules');

/** Everywhere in a room that a body gets to from where someone starts. */
const stoodIn = (room: Room, body: Body): Point[] =>
  walkedFrom(
    new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)),
    body,
    room.spawns.map(({ position }) => position),
  );

const farFrom = (a: Point, b: Point): number =>
  Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));

/**
 * The places on the floor just inside a ring about a flame where a body has room. The places that are
 * walked lie too far apart to hold one of the nearest that a broad body can press to.
 */
function about(room: Room, body: Body, { x, z }: Point, ring: number): Point[] {
  const world = new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES));
  const grown = { radius: body.radius + CLEARANCE, height: body.height };
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  return Array.from({ length: 72 }, (_, at) => ({
    x: x + (ring - 0.001) * Math.cos((at * Math.PI) / 36),
    y: 0,
    z: z + (ring - 0.001) * Math.sin((at * Math.PI) / 36),
  })).filter((place) => !world.sweep(grown, place, place, hit));
}

/** The lights of the rooms that are not in a hand, with what their source says. */
const standing = rooms.flatMap((room) =>
  room.lights
    .filter(({ carriedBy }) => carriedBy === null)
    .map((light) => ({ room, light, source: entry(LIGHT_SOURCES, light.source) })),
);
const worked = standing.filter(({ source }) => source.putOut !== null || source.kindle !== null);
const burning = standing.filter(({ source }) => source.burns !== null);

describe('a hand in the rooms', () => {
  /** The places from which the Warrior could reach a light, were height no matter. */
  const about = worked.map(({ room, light }) => ({
    name: `${room.id} at ${String(light.position.x)}, ${String(light.position.z)}`,
    flame: light.position.y,
    places: stoodIn(room, entry(CHARACTERS, 'warrior')).filter(
      (place) => farFrom(place, light.position) <= hand.reach,
    ),
  }));

  it('gets at every light that can be put out or lit, at the height at which it hangs', () => {
    const high = about.filter(
      ({ flame, places }) =>
        places.length > 0 &&
        !places.some(({ y }) => flame - y <= hand.above && flame - y >= -hand.below),
    );
    expect(high.map(({ name }) => name)).toEqual([]);
  });

  // One torch of the catacomb burns behind a gate, where nobody comes to within an arm of it.
  it('has a place to stand by each such light but the one behind the gate', () => {
    expect(about.filter(({ places }) => places.length === 0).map(({ name }) => name)).toEqual([
      'catacomb at -11.7, -0.35',
    ]);
  });
});

describe('a fire in the rooms', () => {
  it('is one in the catacomb, at least', () => {
    expect(burning.map(({ room }) => room.id)).toContain('catacomb');
  });

  it.each(burning.map((one) => [one.room.id, one.light.source, one] as const))(
    'of %s still burns whoever stands in its %s',
    (_room, _source, { room, light, source }) => {
      const burns = source.burns ?? expect.fail();
      for (const body of bodies) {
        const reach = reachOf(burns, body.radius);
        const inside = [
          ...stoodIn(room, body).filter((place) => farFrom(place, light.position) <= reach),
          ...about(room, body, light.position, reach),
        ];
        // Few of the places will do: they are alike. The widest gets in too, as its edge comes near.
        const places = inside.filter((_, index) => index % 7 === 0);
        expect(places.length, body.id).toBeGreaterThan(0);
        for (const position of places) {
          const alone = {
            ...room,
            lights: [{ ...light, carriedBy: null }],
            spawns: [
              {
                character: body.id,
                control: 'player' as const,
                personality: 'training-dummy',
                position,
                facing: 0,
              },
            ],
          };
          const sim = createFight(alone, 1, new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)));
          step(sim);
          expect([position, describeEffects(sim, 0).map(({ effect }) => effect)]).toEqual([
            position,
            [source.burns?.effect],
          ]);
        }
      }
    },
  );
});

describe('the bottom of a room', () => {
  it('is its floor at 0, but in the room of the heights the floor of its pit', () => {
    for (const room of rooms) {
      const sim = createFight(room, 1, new FakeWorld(worldBoxesOf(room, PIECES, BURNABLES)));
      expect([room.id, sim.bottom]).toEqual([room.id, room.id === 'heights' ? -2 : 0]);
    }
  });
});
