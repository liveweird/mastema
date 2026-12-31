// Nobody holds off a tall body by where he stands on a raised floor. A brain reckons its reach by
// the way and sees with its eyes, which look over the bowl of a fire, and a blow needs a clear line
// between the middles of the two bodies. Where a dais left no room to get round the fire, the orc
// brute stood and swung at one behind it for as long as he stood there. docs/milestones/m4.md, step
// 18e. A room of two storeys is asked the same of both its floors and of its stair (step 19c).
import type { RoomBox, Template } from '@mastema/contracts';
import { CLEARANCE, footingAt, type Point, STEP, step, vitalsOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, PIECES } from '../apps/game/src/content';
import { createFight } from '../apps/game/src/duel';
import { walkedFrom } from '../apps/game/test/standing';
import { boxesOf } from '../apps/game/src/world/pieces';
import { arena, fight, TICKS } from './arena';
import { burnsAt, EVERY_TEMPLATE } from './every-template';

/** The largest body of the game, which gets round a thing the worst. */
const FOE = 'orc-brute';
/** The places that are asked are so far apart, in metres. */
const GRID = 0.5;
/** The runs of each place and start. Where one held the foe off, about every other run did. */
const SEEDS = [1, 2, 3, 4];
const top = ({ centre, size }: RoomBox): number => centre.y + size.y / 2;
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * The daises of a room: the boxes of its own that nobody steps onto. A stair's landing is no dais.
 */
const daises = ({ kind, boxes }: Template): readonly RoomBox[] =>
  kind === 'room' ? boxes.filter((box) => top(box) > STEP) : [];

/** The places of a grid on a dais where the Warrior has room and does not burn. */
function placesOn(template: Template, dais: RoomBox): Point[] {
  const room = arena(template, dais.centre, dais.centre, FOE);
  const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
  const { radius, height } = entry(CHARACTERS, 'warrior');
  const body = { radius: radius + CLEARANCE, height };
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  const places: Point[] = [];
  const first = (axis: 'x' | 'z'): number =>
    Math.ceil((dais.centre[axis] - dais.size[axis] / 2) / GRID) * GRID;
  for (let x = first('x'); x < dais.centre.x + dais.size.x / 2; x += GRID) {
    for (let z = first('z'); z < dais.centre.z + dais.size.z / 2; z += GRID) {
      const place = { x, y: top(dais), z };
      if (burnsAt(template, place, height)) continue;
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
  EVERY_TEMPLATE.filter((template) => !storeyed(template) && daises(template).length > 0),
)('a dais of the template $name', (template) => {
  it('has no place where one who stands still is never hit', () => {
    // Where the template's own marks stand, on the floor below.
    const starts = template.marks.filter(({ position }) => position.y === 0);
    const places = daises(template).flatMap((dais) => placesOn(template, dais));
    const unhit: string[] = [];
    for (const stands of places) {
      for (const { position: from } of starts) {
        const room = arena(template, stands, from, FOE);
        const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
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

/** In a room of two storeys both orcs are asked here, and the goblin in `blows-reach.test.ts`. */
const FOES = ['orc-brute', 'orc-warrior'];
/** The places that are asked on the floors and the stair of such a room are so far apart. */
const APART = 1;

/** Every place of a grid of 1 m, at every height, to which the Warrior walks and does not burn. */
function placesAll(template: Template): Point[] {
  const [first, second] = template.marks;
  if (!first || !second) throw new Error(`${template.id} has no two marks`);
  const room = arena(template, first.position, second.position, FOE);
  const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
  const warrior = entry(CHARACTERS, 'warrior');
  return walkedFrom(
    world,
    warrior,
    template.marks.map(({ position }) => position),
  ).filter(
    (place) =>
      place.x % APART === 0 && place.z % APART === 0 && !burnsAt(template, place, warrior.height),
  );
}

describe.each(EVERY_TEMPLATE.filter(storeyed))('the floors of the template $name', (template) => {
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
});
