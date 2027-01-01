// Where the piles of things that burn of content/templates/ may stand. What holds of a template
// holds with each pile standing too (`templates.test.ts`); here is what is a pile's own. Where one
// of these fails, move the pile, never the number.
import type { Room, RoomBox, Template, TemplatePile, TemplateSocket } from '@mastema/contracts';
import {
  burnableOf,
  CLEARANCE,
  createSim,
  FLOOR_WIDTH,
  footingAt,
  groundAt,
  type Sim,
  step,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  COMBAT_RULES,
  DUNGEONS,
  entry,
  LIGHT_SOURCES,
  PIECES,
  TEMPLATES,
} from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import {
  boxesOf,
  boxesOfPiece,
  burnablePiecesOf,
  sizeOfPiece,
} from '../apps/game/src/world/pieces';
import { heightsOf, placeKey, walkedFrom } from '../apps/game/test/standing';
import { ignite } from '../packages/sim/src/burnables';
import { reachesHeight } from '../packages/sim/src/fires';
import type { RunningSim } from '../packages/sim/src/sim';
import { burnsAt, EVERY_TEMPLATE, type NamedTemplate } from './every-template';
import { flameOf, FLAMES, isAtFlames, RADIUS, WIDEST } from './flames';

const KIND = entry(DUNGEONS, 'catacombs');
const { cell, storey } = KIND;
const { fire, hand } = entry(COMBAT_RULES, 'rules');

/** A wider gap than this between two things of a pile would let somebody between them, in metres. */
const CLOSED = 0.6;
/** How far in front of a doorway's wall its lane is kept free, in metres from the border. */
const INTO = 2.45;
/** The opening of a doorway, in metres. */
const DOORWAY = 1.9;
/** So far inside its footprint a thing stays, and meets no neighbour, in metres. */
const INSIDE = 0.1;
/** The piece of the grate, which the hand works at to leave. */
const GRATE = 'well-grate';
/** A rounding error in the content's decimals is not a gap. */
const ROUNDING = 1e-9;

const BODIES = Object.values(CHARACTERS);
interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const flat = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);
const at = ({ x, y, z }: Point): string => `${String(x)}, ${String(y)}, ${String(z)}`;

function roomOf(
  { id, boxes, pieces, lights }: Template,
  burnables: Room['burnables'],
  plugged: readonly TemplateSocket[] = [],
): Room {
  return {
    id,
    atmosphere: KIND.atmosphere,
    boxes: [...boxes, ...plugged.flatMap(({ plug }) => plug.boxes)],
    pieces: [...pieces, ...plugged.flatMap(({ plug }) => plug.pieces)],
    lights: [...lights],
    spawns: [],
    areas: [],
    doorways: [],
    exits: [],
    treasures: [],
    finds: [],
    burnables,
    webs: [],
  };
}

/** The solid boxes of a template, without its piles. */
const solid = (template: Template, plugged: readonly TemplateSocket[] = []): readonly RoomBox[] =>
  boxesOf(roomOf(template, [], plugged), PIECES, BURNABLES);

/** The boxes of the things of a pile, each with where its thing stands. */
const thingsOf = (pile: TemplatePile): { position: Point; boxes: readonly RoomBox[] }[] =>
  pile.map((thing) => ({
    position: thing.position,
    boxes: burnablePiecesOf({ burnables: [thing] }, BURNABLES).flatMap((piece) =>
      boxesOfPiece(piece, PIECES),
    ),
  }));

/** A rule of a pile: what of a pile breaks it in a template, so it holds where it names nothing. */
type Rule = (template: Template, pile: TemplatePile) => readonly string[];

const stands: Rule = (template, pile) => {
  const boxes = solid(template);
  return pile.flatMap(({ position }) =>
    groundAt(boxes, position, FLOOR_WIDTH) === position.y ? [] : [at(position)],
  );
};

const inside: Rule = ({ cells }, pile) => {
  const size = { x: cells.x * cell, z: cells.z * cell };
  return thingsOf(pile).flatMap(({ position, boxes }) =>
    boxes.every(({ centre, size: of }) =>
      (['x', 'z'] as const).every(
        (axis) =>
          centre[axis] - of[axis] / 2 >= INSIDE &&
          centre[axis] + of[axis] / 2 <= size[axis] - INSIDE,
      ),
    )
      ? []
      : [at(position)],
  );
};

/** Lights that burn, and the pyre that may stand in the place of the brazier. */
const catchesByItself: Rule = ({ lights, dressing }, pile) => {
  const fires = [...lights, ...dressing.pyres.map(({ light }) => light)].filter(
    ({ source }) => entry(LIGHT_SOURCES, source).burns !== null,
  );
  return pile.flatMap(({ position }) =>
    fires.some((light) => flat(light.position, position) <= fire.heat) ? [at(position)] : [],
  );
};

/** Each pair stands within heat, on one floor, and nobody gets between the two. */
const apart: Rule = (_, pile) =>
  thingsOf(pile).flatMap((one, i) =>
    thingsOf(pile)
      .slice(i + 1)
      .flatMap((other) => {
        const gaps = (['x', 'z'] as const).map((axis) => {
          const [a, b] = [one, other].map(({ boxes }) =>
            Math.max(...boxes.map(({ size }) => size[axis])),
          );
          return Math.abs(one.position[axis] - other.position[axis]) - ((a ?? 0) + (b ?? 0)) / 2;
        });
        return flat(one.position, other.position) <= fire.heat &&
          one.position.y === other.position.y &&
          Math.max(...gaps) < CLOSED - ROUNDING
          ? []
          : [`${at(one.position)} and ${at(other.position)}`];
      }),
  );

const inDoorway: Rule = ({ sockets, cells }, pile) =>
  thingsOf(pile).flatMap(({ position, boxes }) =>
    sockets.flatMap(({ side, cell: place, storey: level }) => {
      if (level * storey !== position.y) return [];
      const acrossX = side.endsWith('x');
      const [along, across] = acrossX ? (['z', 'x'] as const) : (['x', 'z'] as const);
      const border = side.startsWith('-') ? 0 : (acrossX ? cells.x : cells.z) * cell;
      const inWay = boxes.some(
        ({ centre, size }) =>
          Math.abs(centre[along] - (place + 0.5) * cell) < (size[along] + DOORWAY) / 2 &&
          Math.abs(centre[across] - border) < size[across] / 2 + INTO,
      );
      return inWay ? [`${at(position)} at ${side} ${String(place)}`] : [];
    }),
  );

/** What else the free hand works at: with a thing beside it, F would mean two deeds. */
const inReach: Rule = ({ marks, lights, pieces }, pile) => {
  const others = [
    ...marks.filter(({ mark }) => mark === 'treasure' || mark === 'find'),
    ...lights.filter(({ lit }) => !lit),
    ...pieces.filter(({ piece }) => piece === GRATE),
  ].map(({ position }) => position);
  return pile.flatMap(({ position }) =>
    others.flatMap((other) =>
      flat(position, other) <= hand.reach ? [`${at(position)} by ${at(other)}`] : [],
    ),
  );
};

/** Just inside each doorway of a template. */
function doorsOf({ cells, sockets }: Template): Point[] {
  const length = { x: cells.x * cell, z: cells.z * cell };
  return sockets.map(({ side, cell: place, storey: level }) => {
    const along = (place + 0.5) * cell;
    const y = level * storey;
    if (side.endsWith('x')) return { x: side === '-x' ? 0.5 : length.x - 0.5, y, z: along };
    return { x: along, y, z: side === '-z' ? 0.5 : length.z - 0.5 };
  });
}

/** To which doorways and marks one of the widest body walks from just inside each doorway. */
function waysOf(template: Template, world: FakeWorld): string[] {
  const doors = doorsOf(template);
  const places = [
    ...doors.map((door, i) => ({ to: door, what: `doorway ${String(i)}` })),
    ...template.marks.map(({ mark, position }) => ({
      to: position,
      what: `${mark} ${at(position)}`,
    })),
  ];
  return doors.flatMap((from, i) => {
    const walked = walkedFrom(world, WIDEST, [from]);
    return places.flatMap(({ to, what }) =>
      walked.some((place) => flat(place, to) < 0.15 && Math.abs(place.y - to.y) < 0.01)
        ? [`from doorway ${String(i)} to ${what}`]
        : [],
    );
  });
}

/** A thing with the height of its flame. */
type Flame = Point & { readonly kind: string };

/**
 * A world whose flames the widest body does not step into: the round ones of the things given, and
 * those of the template's own fires that burn, as a pyre.
 */
function alight(
  template: Template,
  boxes: readonly RoomBox[],
  things: readonly Flame[],
): FakeWorld {
  const world = new FakeWorld(boxes);
  // The sweep is a property of the world and no method, so it is put in its place.
  const solidSweep = world.sweep;
  const inOne = (to: Point): boolean =>
    burnsAt(template, to, WIDEST) ||
    things.some(
      (thing) =>
        flat(to, thing) <= FLAMES &&
        reachesHeight(thing.y + flameOf(thing.kind), RADIUS, to.y, WIDEST.height),
    );
  const sweep: FakeWorld['sweep'] = (body, from, to, hit) =>
    inOne(to) || solidSweep(body, from, to, hit);
  return Object.assign(world, { sweep });
}

/** With all of it alight, its flames cut no way for any body, whether or not a pyre burns too. */
const barsTheWay: Rule = (template, pile) => {
  const bare = solid(template);
  const standing = [...bare, ...thingsOf(pile).flatMap((thing) => thing.boxes)];
  const things = pile.map(({ kind, position }) => ({ kind, ...position }));
  const burning = waysOf(template, alight(template, standing, things));
  return waysOf(template, alight(template, bare, [])).filter((way) => !burning.includes(way));
};

/**
 * No pile walls a nook off: until it is burnt out, a torch, an arrow or a find that came to lie there
 * would be out of reach, and the paths of a brain keep it shut for good.
 */
const wallsOff: Rule = (template, pile) => {
  const bare = solid(template);
  const standing = [...bare, ...thingsOf(pile).flatMap((thing) => thing.boxes)];
  const [before, after] = [new FakeWorld(bare), new FakeWorld(standing)];
  const doors = doorsOf(template);
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  return BODIES.flatMap((body) => {
    const reached = new Set(walkedFrom(after, body, doors).map(placeKey));
    const swept = { radius: body.radius + CLEARANCE, height: body.height };
    const [lost, ...more] = walkedFrom(before, body, doors).filter(
      (place) =>
        !reached.has(placeKey(place)) &&
        !after.sweep(swept, place, place, hit) &&
        footingAt(after, body.radius, place, place.y, { y: 0 }) === 'ground',
    );
    return lost
      ? [`the ${body.id} is kept from ${String(more.length + 1)} places, as ${at(lost)}`]
      : [];
  });
};

/** Where guards are put. */
const guarded: Rule = ({ marks }, pile) =>
  marks.flatMap(({ mark, position }) =>
    (mark === 'post' || mark === 'middle') &&
    position.y === pile[0].position.y &&
    isAtFlames(
      position,
      pile.map((thing) => thing.position),
    )
      ? [at(position)]
      : [],
  );

/** The heights at which any body stands stay what they were: nobody gets up onto a pile. */
const climbed: Rule = (template, pile) => {
  const bare = solid(template);
  const piled = [...bare, ...thingsOf(pile).flatMap((t) => t.boxes)];
  const from = template.marks.map(({ position }) => position);
  return BODIES.flatMap((body) => {
    const [before, after] = [bare, piled].map((boxes) =>
      heightsOf(walkedFrom(new FakeWorld(boxes), body, from)),
    );
    const more = (after ?? []).filter((height) => !before?.includes(height));
    return more.length > 0 ? [`the ${body.id} stands at ${more.join()}`] : [];
  });
};

const RULES: Readonly<Record<string, Rule>> = {
  'each thing stands on a floor that is wide enough': stands,
  'no thing reaches to the border of its footprint': inside,
  'nothing stands within heat of a fire or of the pyre that may burn': catchesByItself,
  'the things of a pile stand together, on one floor': apart,
  'no thing stands in a doorway or the lane before it': inDoorway,
  "no thing stands within a hand's reach of a treasure, a find, a dark light or the grate": inReach,
  'a burning pile bars no way, not even for the widest': barsTheWay,
  'no pile walls off a place that was walked to': wallsOff,
  'nobody can climb onto a pile': climbed,
  "no guard's place is in the flames of a pile or between its things": guarded,
};

/** A run of a template with a pile in it, nobody there. */
function runOf(template: NamedTemplate, pile: TemplatePile): Sim {
  const setup = setupOf(roomOf(template, pile, template.sockets), 1);
  return createSim({ ...setup, world: new FakeWorld(setup.boxes) });
}

const stagesOf = (sim: Sim, pile: TemplatePile): (string | undefined)[] =>
  pile.map((_, thing) => burnableOf(sim, thing)?.stage);

/** How long a pile is left alone, to see that nothing of it catches, in ticks. */
const LEFT = 20 * 60;
/** How long it takes at the most for all of a pile to be burnt once one of it burns, in ticks. */
const OUT = pileTicks();
function pileTicks(): number {
  const kinds = Object.values(BURNABLES);
  return 2 * Math.max(...kinds.map(({ warms, lasts }) => warms + lasts)) * 60;
}

describe('the piles of the templates', () => {
  it('are two in each hall, one thing and two, one in each side room, and none else', () => {
    for (const template of Object.values(TEMPLATES)) {
      const sizes = template.dressing.burnables.map((pile) => pile.length).sort();
      const { roles, id } = template;

      if (roles.includes('hall')) expect(sizes, id).toEqual([1, 2]);
      else expect(sizes.length, id).toBe(roles.includes('side') ? 1 : 0);
    }
  });
});

describe.each(EVERY_TEMPLATE.filter(({ dressing }) => dressing.burnables.length > 0))(
  'the piles of $name',
  (template) => {
    const piles = template.dressing.burnables;

    it.each(Object.entries(RULES))('%s', (_, rule) => {
      expect(piles.flatMap((pile) => rule(template, pile))).toEqual([]);
    });

    it('are whole until somebody sets them alight', () => {
      for (const pile of piles) {
        const sim = runOf(template, pile);
        for (let tick = 0; tick < LEFT; tick += 1) step(sim);

        expect(stagesOf(sim, pile)).toEqual(pile.map(() => 'whole'));
      }
    });

    it('burn to the last thing, whichever of one is set alight', () => {
      for (const pile of piles) {
        for (const [thing] of pile.entries()) {
          const sim = runOf(template, pile);
          ignite(sim as RunningSim, thing, -1);
          for (let tick = 0; tick < OUT; tick += 1) step(sim);

          expect(stagesOf(sim, pile)).toEqual(pile.map(() => 'burnt'));
        }
      }
    });
  },
);

// Each rule against a pile that breaks it.
describe('the rules of a pile would catch', () => {
  const thing = (x: number, z: number, y = 0) => ({
    kind: 'barrel',
    position: { x, y, z },
    turn: 0 as const,
  });
  const hall = entry(TEMPLATES, 'crypt-hall');
  const [pyre = expect.fail('the hall has a pyre')] = hall.dressing.pyres;
  const chapel = entry(TEMPLATES, 'chapel');
  const post = hall.marks.find(({ mark }) => mark === 'post') ?? expect.fail();

  it.each<[string, Template, TemplatePile]>([
    [
      'each thing stands on a floor that is wide enough',
      entry(TEMPLATES, 'charnel-pit'),
      [thing(8, 6, 3)],
    ],
    ['no thing reaches to the border of its footprint', hall, [thing(0.4, 2)]],
    [
      'nothing stands within heat of a fire or of the pyre that may burn',
      hall,
      [thing(pyre.light.position.x + 1.4, pyre.light.position.z)],
    ],
    ['the things of a pile stand together, on one floor', hall, [thing(2, 2), thing(3.4, 2)]],
    ['no thing stands in a doorway or the lane before it', hall, [thing(1.5, 6)]],
    [
      "no thing stands within a hand's reach of a treasure, a find, a dark light or the grate",
      entry(TEMPLATES, 'crypt-side'),
      [thing(6, 4.6)],
    ],
    [
      'a burning pile bars no way, not even for the widest',
      hall,
      [thing(0.6, 5.5), thing(0.6, 6.5)],
    ],
    // Its flames are over a guard's post, beside which a body could stand but for them.
    [
      'a burning pile bars no way, not even for the widest',
      hall,
      [thing(post.position.x + 0.85, post.position.z)],
    ],
    // As the pile of the collapse first stood: behind it lay a nook between rubble and a pier.
    [
      'no pile walls off a place that was walked to',
      entry(TEMPLATES, 'collapse'),
      [thing(7.5, 1.5), { ...thing(7.5, 2.3), kind: 'crate' }],
    ],
    // A crate by the side of the dais, a step under its top.
    ['nobody can climb onto a pile', chapel, [{ ...thing(5, 3.6), kind: 'crate' }]],
    // Each thing out of its reach, and his place between the two.
    [
      "no guard's place is in the flames of a pile or between its things",
      hall,
      [
        thing(post.position.x - 1.2, post.position.z),
        thing(post.position.x + 1.2, post.position.z),
      ],
    ],
  ])('one that breaks "%s"', (name, template, pile) => {
    expect((RULES[name] ?? expect.fail(name))(template, pile)).not.toEqual([]);
  });

  // The walk of the rule of the ways asks the world for its sweep, and there the flames are.
  it('a walk into the flames', () => {
    const flame = { x: 6, y: 0, z: 6 };
    const near = (world: FakeWorld): boolean =>
      walkedFrom(world, WIDEST, [{ x: 2, y: 0, z: 6 }]).some(
        (place) => flat(place, flame) <= FLAMES,
      );

    expect(near(new FakeWorld(solid(hall)))).toBe(true);
    expect(near(alight(hall, solid(hall), [{ ...flame, kind: 'barrel' }]))).toBe(false);
  });

  it('a walk into the pyre', () => {
    const template =
      EVERY_TEMPLATE.find(({ name }) => name === 'crypt-hall with its pyre') ?? expect.fail();
    const burns = template.lights.find(({ source }) => source === 'pyre') ?? expect.fail();
    const near = (world: FakeWorld): boolean =>
      walkedFrom(world, WIDEST, doorsOf(template)).some(
        (place) => flat(place, burns.position) <= FLAMES,
      );

    expect(near(new FakeWorld(solid(template)))).toBe(true);
    expect(near(alight(template, solid(template), []))).toBe(false);
  });
});

// A crate that burns sets a door beside it alight, and a door the crate.
describe('the piles and the doorways', () => {
  it('reach a door only in the side room of the vault', () => {
    const { heat, rise } = entry(COMBAT_RULES, 'rules').fire;
    const reaching = Object.values(TEMPLATES).filter(({ sockets, dressing }) =>
      dressing.burnables.flat().some(({ kind, position }) => {
        const { piece, light } = entry(BURNABLES, kind);
        const flame = position.y + sizeOfPiece(piece, PIECES).height + light.above;
        return sockets.some(({ doorway }) => {
          if (!doorway) return false;
          const { centre, size } = doorway;
          const leaf = size.x < size.z ? { x: 0, z: size.z / 4 } : { x: size.x / 4, z: 0 };
          const within = [-1, 1].some(
            (side) =>
              Math.hypot(
                position.x - centre.x - side * leaf.x,
                position.z - centre.z - side * leaf.z,
              ) <= heat,
          );
          return within && Math.abs(flame - centre.y) <= rise;
        });
      }),
    );

    expect(reaching.map(({ id }) => id)).toEqual(['vault']);
  });
});
