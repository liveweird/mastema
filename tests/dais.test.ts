// Nobody holds off a tall body by where he stands on a raised floor. A brain reckons its reach by
// the way and sees with its eyes, which look over the bowl of a fire, and a blow needs a clear line
// between the middles of the two bodies. Where a dais left no room to get round the fire, the orc
// brute stood and swung at one behind it for as long as he stood there. docs/milestones/m4.md, step
// 18e. A room of two storeys is asked the same of both its floors and of its stair (step 19c).
import type { Room, RoomBox, Template } from '@mastema/contracts';
import { awareness, CLEARANCE, footingAt, type Point, STEP, step, vitalsOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { CHARACTERS, DUNGEONS, entry, PIECES, TEMPLATES } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { walkedFrom } from '../apps/game/test/standing';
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
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * The daises of a room: the boxes of its own that nobody steps onto. A stair's landing is no dais.
 */
const daises = ({ kind, boxes }: Template): readonly RoomBox[] =>
  kind === 'room' ? boxes.filter((box) => top(box) > STEP) : [];

/** The template as a room of its own, every socket plugged, with one who stands and one who comes. */
function arena(template: Template, stands: Point, from: Point, foe: string = FOE): Room {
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
        character: foe,
        control: 'brain',
        personality: foe,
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

/** A room with a socket of an upper storey is one of two floors that are walked on. */
const storeyed = ({ kind, sockets }: Template): boolean =>
  kind === 'room' && sockets.some(({ storey }) => storey > 0);

describe.each(
  Object.values(TEMPLATES).filter((template) => !storeyed(template) && daises(template).length > 0),
)('a dais of the template $id', (template) => {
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
});

/**
 * In a room of two storeys both orcs are asked. A goblin that lunges at a side of a stair, or at the
 * edge of a floor over its head, can be stopped by it: that is a fault of its brain (BACKLOG.md), and
 * no room of open stairs is free of it.
 */
const FOES = ['orc-brute', 'orc-warrior'];
/** The places that are asked on the floors and the stair of such a room are so far apart. */
const APART = 1;
/** One that has not noticed him by then, both standing, never does. */
const UNAWARE = 900;

/** Every place of a grid of 1 m, at every height, to which the Warrior walks from the marks. */
function placesAll(template: Template): Point[] {
  const [first, second] = template.marks;
  if (!first || !second) throw new Error(`${template.id} has no two marks`);
  const world = new FakeWorld(boxesOf(arena(template, first.position, second.position), PIECES));
  return walkedFrom(
    world,
    entry(CHARACTERS, 'warrior'),
    template.marks.map(({ position }) => position),
  ).filter(({ x, z }) => x % APART === 0 && z % APART === 0);
}

interface Outcome {
  readonly noticed: boolean;
  /** Whether he lost health, or the foe never noticed him. */
  readonly fair: boolean;
  /** Whether the foe fell on the way. */
  readonly fell: boolean;
}

/** One who stands still at `stands` against a foe that starts at `from`. */
function fight(template: Template, stands: Point, from: Point, foe: string): Outcome {
  const room = arena(template, stands, from, foe);
  const sim = createFight(room, 1, new FakeWorld(boxesOf(room, PIECES)));
  const full = vitalsOf(sim, 0).health;
  let noticed = false;
  let fell = false;
  while (sim.tick < TICKS && vitalsOf(sim, 0).health === full) {
    step(sim);
    noticed ||= awareness(sim, 1, 0).stage !== 'unaware';
    fell ||= sim.events.some((event) => event.kind === 'fell' && event.character === 1);
    if (!noticed && sim.tick === UNAWARE) return { noticed, fair: true, fell };
  }
  return { noticed, fair: !noticed || vitalsOf(sim, 0).health < full, fell };
}

describe.each(Object.values(TEMPLATES).filter(storeyed))(
  'the floors of the template $id',
  (template) => {
    it('have no place where one who stands still is never hit, and no orc falls', () => {
      const places = placesAll(template);
      const starts = template.marks.map(({ position }) => position);
      const unhit: string[] = [];
      let fallen = 0;
      let fought = 0;
      let known = 0;
      for (const [index, stands] of places.entries()) {
        // One mark and one orc for each place, by turns, so that the test stays short.
        const from = starts[index % starts.length];
        const foe = FOES[index % FOES.length];
        if (!from || !foe || (from.y === stands.y && distance(from, stands) < 1.2)) continue;
        const { noticed, fair, fell } = fight(template, stands, from, foe);
        fought += 1;
        if (noticed) known += 1;
        if (fell) fallen += 1;
        if (!fair) {
          unhit.push(`${foe} from ${JSON.stringify(from)}, he at ${JSON.stringify(stands)}`);
        }
      }

      expect(places.filter(({ y }) => y === 0).length).toBeGreaterThan(20);
      expect(places.filter(({ y }) => y === 3).length).toBeGreaterThan(20);
      expect(unhit).toEqual([]);
      expect(fallen).toBe(0);
      // Where a floor hides him from the foe nothing is asked: more than half of the fights are some.
      expect(known).toBeGreaterThan(fought / 2);
    });
  },
);
