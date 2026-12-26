// Nobody holds off a tall body by where he stands on a dais. A brain reckons its reach by the way
// and sees with its eyes, which look over the bowl of a fire, and a blow needs a clear line between
// the middles of the two bodies. Where a dais left no room to get round the fire, the orc brute stood
// and swung at one behind it for as long as he stood there. docs/milestones/m4.md, step 18e.
import type { Room, RoomBox, Template } from '@mastema/contracts';
import { CLEARANCE, footingAt, type Point, STEP, step, vitalsOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { CHARACTERS, DUNGEONS, entry, PIECES, TEMPLATES } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';

/** The largest body of the game, which gets round a thing the worst. */
const FOE = 'orc-brute';
/** The places that are asked are so far apart, in metres. */
const GRID = 0.5;
/**
 * He looks towards +x, the side that the foe comes from: with his back to it the foe goes for him in
 * another way, and was not held off.
 */
const FACING = 0;
/** The runs of each place and start. Where one held the foe off, about every other run did. */
const SEEDS = [1, 2, 3, 4];
/** A minute: the foe has crossed the room many times over. */
const TICKS = 3600;
/** How far over his feet the torch begins, in metres: the run holds it in his hand. */
const HELD = 1.5;

const top = ({ centre, size }: RoomBox): number => centre.y + size.y / 2;

/**
 * The daises of a room: the boxes of its own that nobody steps onto. A stair's landing is no dais.
 */
const daises = ({ kind, boxes }: Template): readonly RoomBox[] =>
  kind === 'room' ? boxes.filter((box) => top(box) > STEP) : [];

/** The template as a room of its own, every socket plugged, with one who stands and one who comes. */
function arena(template: Template, stands: Point, from: Point): Room {
  const { sockets } = template;
  return {
    id: template.id,
    atmosphere: entry(DUNGEONS, 'catacombs').atmosphere,
    boxes: [...template.boxes, ...sockets.flatMap(({ plug }) => plug.boxes)],
    pieces: [...template.pieces, ...sockets.flatMap(({ plug }) => plug.pieces)],
    lights: [
      {
        source: 'torch',
        position: { x: stands.x, y: stands.y + HELD, z: stands.z },
        lit: true,
        mount: 'hand',
        towards: null,
        carriedBy: 0,
      },
      ...template.lights,
    ],
    spawns: [
      // Nobody commands him.
      {
        character: 'warrior',
        control: 'player',
        personality: 'average-player',
        position: stands,
        facing: FACING,
      },
      {
        character: FOE,
        control: 'brain',
        personality: FOE,
        position: from,
        facing: (Math.atan2(stands.z - from.z, stands.x - from.x) * 180) / Math.PI,
      },
    ],
    areas: [],
    doorways: [],
  };
}

/** The places of a grid on a dais where the Warrior has room. */
function placesOn(template: Template, dais: RoomBox): Point[] {
  const world = new FakeWorld(boxesOf(arena(template, dais.centre, dais.centre), PIECES));
  const { radius, height } = entry(CHARACTERS, 'warrior');
  const body = { radius: radius + CLEARANCE, height };
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  const places: Point[] = [];
  const first = (axis: 'x' | 'z'): number =>
    Math.ceil((dais.centre[axis] - dais.size[axis] / 2) / GRID) * GRID;
  for (let x = first('x'); x < dais.centre.x + dais.size.x / 2; x += GRID) {
    for (let z = first('z'); z < dais.centre.z + dais.size.z / 2; z += GRID) {
      const place = { x, y: top(dais), z };
      if (footingAt(world, radius, place, place.y, { y: 0 }) !== 'ground') continue;
      if (!world.sweep(body, place, place, hit)) places.push(place);
    }
  }
  return places;
}

describe.each(Object.values(TEMPLATES).filter((template) => daises(template).length > 0))(
  'a dais of the template $id',
  (template) => {
    it('has no place where one who stands still is never hit', () => {
      // Where the template's own marks stand, on the floor below.
      const starts = template.marks.filter(({ position }) => position.y === 0);
      const places = daises(template).flatMap((dais) => placesOn(template, dais));
      const unhit: string[] = [];
      for (const stands of places) {
        for (const { position: from } of starts) {
          const room = arena(template, stands, from);
          const world = new FakeWorld(boxesOf(room, PIECES));
          for (const seed of SEEDS) {
            const sim = createFight(room, seed, world);
            const full = vitalsOf(sim, 0).health;
            while (sim.tick < TICKS && vitalsOf(sim, 0).health === full) step(sim);
            if (vitalsOf(sim, 0).health === full) {
              unhit.push(
                `at ${String(stands.x)},${String(stands.z)}, ` +
                  `the foe from ${String(from.x)},${String(from.z)}, seed ${String(seed)}`,
              );
            }
          }
        }
      }

      expect(places.length).toBeGreaterThan(20);
      expect(starts.length).toBeGreaterThan(1);
      expect(unhit).toEqual([]);
    });
  },
);
