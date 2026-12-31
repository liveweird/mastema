// What a dungeon draws of the candidates that its templates state: which glows and shafts stand, and
// which cobwebs hang, where a pyre burns, and which piles of things that burn stand.
import type {
  DungeonKind,
  Room,
  RoomBurnable,
  RoomLight,
  RoomPiece,
  Template,
} from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { burning, type Dungeon, generate, type Position } from '../src';
import { CELL, detailed, FILLED, STOREY, TEMPLATES } from './fixtures';

const at = (x: number, y: number, z: number): Position => ({ x, y, z });

const glow = (position: Position, source = 'glow'): RoomLight => ({
  source,
  position,
  lit: true,
  mount: 'none',
  towards: null,
  carriedBy: null,
});

/** Two places near the corner of a room where x and z are least, where its walls are full. */
const GLOWS = [glow(at(1.25, 0.3, 1.25), 'one'), glow(at(1.55, 0.15, 1.55), 'two')];
const SHAFTS = [{ ...glow(at(2, 2, 2), 'beam'), towards: at(2.5, 0, 2.5) }];
const WEBS: RoomPiece[] = [
  { piece: 'web-a', position: at(1, 2, 1), turn: 0 },
  { piece: 'web-b', position: at(2, 2, 1), turn: 90 },
  { piece: 'web-c', position: at(1, 2, 2), turn: 180 },
];

/** The test templates with these candidates in every room. */
const dressed = (dressing: Template['dressing']): readonly Template[] =>
  TEMPLATES.map((template) => (template.kind === 'room' ? { ...template, dressing } : template));

const WITH_GLOWS = dressed({ glows: GLOWS, shafts: [], cobwebs: [], pyres: [], burnables: [] });
const WITH_ALL = dressed({
  glows: GLOWS,
  shafts: SHAFTS,
  cobwebs: WEBS,
  pyres: [],
  burnables: [],
});

/** The filled kind with these numbers of dressing in place of its own. */
const kindOf = (dressing: Partial<DungeonKind['dressing']> = {}): DungeonKind => ({
  ...FILLED,
  dressing: { ...FILLED.dressing, ...dressing },
});

/** More than a layout has rooms: every room with a clear candidate gets one. */
const EVERY = { least: 32, most: 32 };

const SEEDS = 200;
const seeds = Array.from({ length: SEEDS }, (_, seed) => seed);

/** A length as it is compared: the last bits of a sum count for nothing. */
const mm = (value: number): number => Math.round(value * 1000) / 1000;
const placeOf = ({ x, y, z }: Position): string => [mm(x), mm(y), mm(z)].join();

/** Where the corner of a placed template lies in the room, by the area that the room gives it. */
function cornerOf({ areas }: Room, placed: number): Position {
  const area = areas[placed];
  if (!area) throw new Error(`no area ${String(placed)}`);
  const { centre, size } = area;
  // An area begins 0.3 m under the floor of its template.
  return at(centre.x - size.x / 2, centre.y - size.y / 2 + 0.3, centre.z - size.z / 2);
}

const inRoom = (room: Room, placed: number, { x, y, z }: Position): Position => {
  const corner = cornerOf(room, placed);
  return at(corner.x + x, corner.y + y, corner.z + z);
};

/** The cells of the lattice that each template of a dungeon takes, on each of its storeys. */
function cellsOf({ plan }: Dungeon, templates: readonly Template[]) {
  return plan.templates.flatMap(({ template, cell, storey }, placed) => {
    const found = templates.find(({ id }) => id === template);
    if (!found) throw new Error(`no template ${template}`);
    const { cells, rise } = found;
    return Array.from({ length: cells.x }, (_, i) => i).flatMap((i) =>
      Array.from({ length: cells.z }, (_, j) => j).flatMap((j) =>
        Array.from({ length: rise + 1 }, (_, up) => ({
          placed,
          x: cell.x + i,
          z: cell.z + j,
          storey: storey + up,
        })),
      ),
    );
  });
}

/** The storeys, counted from that of a candidate, on which another template is near it. */
function near(
  dungeon: Dungeon,
  templates: readonly Template[],
  placed: number,
  { x, y, z }: Position,
  clear: number,
): number[] {
  const own = dungeon.plan.templates[placed];
  if (!own) throw new Error(`nothing is placed at ${String(placed)}`);
  const [px, pz] = [own.cell.x * CELL + x, own.cell.z * CELL + z];
  const level = own.storey + Math.floor(y / STOREY);
  return cellsOf(dungeon, templates)
    .filter((cell) => cell.placed !== placed)
    .filter((cell) => {
      const dx = Math.max(0, cell.x * CELL - px, px - (cell.x + 1) * CELL);
      const dz = Math.max(0, cell.z * CELL - pz, pz - (cell.z + 1) * CELL);
      return Math.hypot(dx, dz) <= clear;
    })
    .map(({ storey }) => storey - level);
}

/** The places of the templates that have this list of candidates. */
const roomsWith = (
  { plan }: Dungeon,
  templates: readonly Template[],
  list: 'glows' | 'shafts',
): number[] =>
  plan.templates.flatMap(({ template }, placed) =>
    templates.find(({ id }) => id === template)?.dressing[list].length ? [placed] : [],
  );

/** The candidates of each room that are clear, by where they lie in the room. */
function clearOf(
  dungeon: Dungeon,
  templates: readonly Template[],
  candidates: readonly RoomLight[],
  clear: number,
): string[][] {
  return roomsWith(dungeon, templates, 'glows').map((placed) =>
    candidates
      .filter(({ position }) =>
        near(dungeon, templates, placed, position, clear).every((up) => up !== 0 && up !== -1),
      )
      .map(({ position }) => placeOf(inRoom(dungeon.room, placed, position))),
  );
}

const sourced = ({ room }: Dungeon, ...sources: string[]): readonly RoomLight[] =>
  room.lights.filter(({ source }) => sources.includes(source));

describe('the glows of a dungeon', () => {
  it('are the same for the same seed', () => {
    for (const seed of seeds.slice(0, 20)) {
      expect(generate(seed, kindOf(), WITH_ALL)).toEqual(generate(seed, kindOf(), WITH_ALL));
    }
  });

  it('are as many as drawn from the range, and no more than the rooms that have a clear place', () => {
    const counts = new Set<number>();
    for (const seed of seeds) {
      const dungeon = generate(seed, kindOf(), WITH_GLOWS);
      const open = clearOf(dungeon, WITH_GLOWS, GLOWS, 2.6).filter((places) => places.length > 0);
      const count = sourced(dungeon, 'one', 'two').length;

      expect(count).toBeGreaterThanOrEqual(Math.min(2, open.length));
      expect(count).toBeLessThanOrEqual(Math.min(4, open.length));
      counts.add(count);
    }

    expect([...counts]).toEqual(expect.arrayContaining([2, 3, 4]));
  });

  // Who is under a floor or behind a wall would see it shine through.
  it('stand one in every room that has a clear place, and nowhere near another template', () => {
    let [rejected, below, above] = [0, 0, 0];
    for (const seed of seeds) {
      const dungeon = generate(seed, kindOf({ glows: EVERY }), WITH_GLOWS);
      const found = sourced(dungeon, 'one', 'two').map(({ position }) => placeOf(position));
      const rooms = clearOf(dungeon, WITH_GLOWS, GLOWS, 2.6);
      const open = rooms.filter((places) => places.length > 0);

      expect(found).toHaveLength(open.length);
      // In the order of the plan, each on a clear place of its own room.
      found.forEach((place, i) => {
        expect(open[i]).toContain(place);
      });
      rejected += rooms.length - open.length;
      for (const placed of roomsWith(dungeon, WITH_GLOWS, 'glows')) {
        for (const { position } of GLOWS) {
          const levels = near(dungeon, WITH_GLOWS, placed, position, 2.6);
          if (levels.includes(-1) && !levels.includes(0)) below += 1;
          if (levels.includes(1) && !levels.includes(0) && !levels.includes(-1)) above += 1;
        }
      }
    }

    // Each case of the rule comes up.
    expect(rejected).toBeGreaterThan(0);
    expect(below).toBeGreaterThan(0);
    expect(above).toBeGreaterThan(0);
  });

  it('take either candidate of a room where both are clear', () => {
    const sources = seeds.flatMap((seed) =>
      sourced(generate(seed, kindOf(), WITH_GLOWS), 'one', 'two').map(({ source }) => source),
    );

    expect(new Set(sources)).toEqual(new Set(['one', 'two']));
  });

  it('go after the lights of the templates, which keep their places', () => {
    const lit = WITH_GLOWS.map((template) => ({
      ...template,
      lights: [glow(at(3, 2, 3), 'torch')],
    }));
    for (const seed of seeds.slice(0, 20)) {
      const bare = generate(seed, kindOf({ glows: { least: 0, most: 0 } }), lit).room.lights;
      const { lights } = generate(seed, kindOf(), lit).room;

      expect(lights.slice(0, bare.length)).toEqual(bare);
      expect(lights.slice(bare.length).map(({ source }) => source)).not.toContain('torch');
    }
  });
});

describe('the shafts and cobwebs of a dungeon', () => {
  it('stand a shaft in as many rooms as drawn, with its aim moved with it', () => {
    let shafts = 0;
    for (const seed of seeds.slice(0, 50)) {
      const { room } = generate(seed, kindOf({ shafts: { least: 1, most: 1 } }), WITH_ALL);
      const found = room.lights.filter(({ source }) => source === 'beam');

      expect(found.length).toBeLessThanOrEqual(1);
      for (const { position, towards } of found) {
        expect(towards?.x).toBeCloseTo(position.x + 0.5);
        expect(towards?.y).toBeCloseTo(position.y - 2);
        expect(towards?.z).toBeCloseTo(position.z + 0.5);
      }
      shafts += found.length;
    }

    expect(shafts).toBeGreaterThan(0);
  });

  // Daylight comes from above: there is open stone over it, and nothing under it either.
  it('stand one in every room that has nothing over or under the cell of its shaft', () => {
    const [shaft = expect.fail()] = SHAFTS;
    const kind = kindOf({ shafts: EVERY, clear: 0 });
    let [open, over, under] = [0, 0, 0];
    for (const seed of seeds) {
      const dungeon = generate(seed, kind, WITH_ALL);
      const cells = cellsOf(dungeon, WITH_ALL);
      const expected = roomsWith(dungeon, WITH_ALL, 'glows').flatMap((placed) => {
        const own = dungeon.plan.templates[placed] ?? expect.fail();
        const [x, z] = [
          own.cell.x + Math.floor(shaft.position.x / CELL),
          own.cell.z + Math.floor(shaft.position.z / CELL),
        ];
        const mine = cells.filter((cell) => cell.x === x && cell.z === z);
        const others = mine.filter((cell) => cell.placed !== placed);
        if (others.some((cell) => cell.storey > own.storey)) over += 1;
        if (others.some((cell) => cell.storey < own.storey)) under += 1;
        return others.length === 0 ? [placeOf(inRoom(dungeon.room, placed, shaft.position))] : [];
      });

      expect(sourced(dungeon, 'beam').map(({ position }) => placeOf(position))).toEqual(expected);
      open += expected.length;
    }

    // Each case of the rule comes up.
    expect(open).toBeGreaterThan(0);
    expect(over).toBeGreaterThan(0);
    expect(under).toBeGreaterThan(0);
  });

  it('draw the shafts from a stream of their own, after the glows', () => {
    for (const seed of seeds.slice(0, 50)) {
      const without = generate(seed, kindOf(), WITH_ALL).room.lights;
      const { lights } = generate(seed, kindOf({ shafts: EVERY }), WITH_ALL).room;

      expect(lights.slice(0, without.length)).toEqual(without);
    }
  });

  it('hang none, all or some of the cobwebs, after the other pieces', () => {
    const webs = ({ room }: Dungeon): readonly RoomPiece[] =>
      room.pieces.filter(({ piece }) => piece.startsWith('web-'));
    let [hung, asked] = [0, 0];
    for (const seed of seeds.slice(0, 50)) {
      const none = generate(seed, kindOf({ cobwebs: 0 }), WITH_ALL);
      const all = generate(seed, kindOf({ cobwebs: 1 }), WITH_ALL);
      const some = generate(seed, kindOf({ cobwebs: 0.5 }), WITH_ALL);
      const rooms = roomsWith(all, WITH_ALL, 'glows');

      expect(webs(none)).toEqual([]);
      expect(webs(all).map(({ position }) => placeOf(position))).toEqual(
        rooms.flatMap((placed) =>
          WEBS.map(({ position }) => placeOf(inRoom(all.room, placed, position))),
        ),
      );
      expect(all.room.pieces.slice(0, none.room.pieces.length)).toEqual(none.room.pieces);
      hung += webs(some).length;
      asked += webs(all).length;
    }

    expect(hung / asked).toBeGreaterThan(0.4);
    expect(hung / asked).toBeLessThan(0.6);
  });
});

describe('the pyres of a dungeon', () => {
  const lit = (source: string, x: number): RoomLight => glow(at(x, 1, 2), source);
  const piece = (id: string, x: number): RoomPiece => ({
    piece: id,
    position: at(x, 0, 2),
    turn: 0,
  });
  const PYRE = {
    instead: { light: 1, piece: 2 },
    light: lit('pyre', 3),
    piece: piece('logs', 3),
  };
  /** Each room with a dark torch, a fire in a bowl, and a stone before the bowl and after it. */
  const templates: readonly Template[] = TEMPLATES.map((template) =>
    template.kind === 'room'
      ? {
          ...template,
          lights: [{ ...lit('torch', 1), lit: false }, lit('fire', 2)],
          pieces: [piece('stone', 1), piece('stone', 1.5), piece('bowl', 2), piece('stone', 2.5)],
          dressing: { glows: GLOWS, shafts: [], cobwebs: WEBS, pyres: [PYRE], burnables: [] },
        }
      : template,
  );
  const withPyres = (least: number, most = least): DungeonKind =>
    kindOf({ pyres: { least, most } });

  it('take the place of a fire and of its bowl, in the same places of both lists', () => {
    const room = templates.find(({ kind }) => kind === 'room') ?? expect.fail();
    const { lights, pieces } = burning(room, PYRE);

    expect(lights.map(({ source }) => source)).toEqual(['torch', 'pyre']);
    expect(pieces.map(({ piece: id }) => id)).toEqual(['stone', 'stone', 'logs', 'stone']);
    // The template is content: it stays as it is.
    expect(room.lights.map(({ source }) => source)).toEqual(['torch', 'fire']);
  });

  it('burn in as many rooms as are drawn, each with one fire, and change nothing else', () => {
    const counts = new Set<number>();
    for (const seed of seeds.slice(0, 50)) {
      const without = generate(seed, withPyres(0), templates);
      const some = generate(seed, withPyres(1, 2), templates);
      const all = generate(seed, withPyres(32), templates);
      const rooms = roomsWith(all, templates, 'glows').length;

      expect(sourced(without, 'pyre')).toEqual([]);
      expect(sourced(all, 'pyre')).toHaveLength(rooms);
      expect(sourced(all, 'fire')).toEqual([]);
      expect(sourced(some, 'pyre').length + sourced(some, 'fire').length).toBe(rooms);
      counts.add(sourced(some, 'pyre').length);
      expect(
        roomsWith(all, templates, 'glows')
          .map((placed) => inRoom(all.room, placed, PYRE.light.position))
          .map(placeOf),
      ).toEqual(sourced(all, 'pyre').map(({ position }) => placeOf(position)));
      expect(
        roomsWith(all, templates, 'glows')
          .map((placed) => inRoom(all.room, placed, PYRE.piece.position))
          .map(placeOf),
      ).toEqual(
        all.room.pieces
          .filter(({ piece: id }) => id === 'logs')
          .map(({ position }) => placeOf(position)),
      );
      // Nobody and nothing else has moved, and what has not burned is as it was.
      expect(some.plan).toEqual(without.plan);
      expect(all.plan).toEqual(without.plan);
      expect({ ...some.room, lights: [], pieces: [] }).toEqual({
        ...without.room,
        lights: [],
        pieces: [],
      });
      some.room.lights.forEach((light, index) => {
        if (light.source !== 'pyre') expect(light).toEqual(without.room.lights[index]);
        else expect(without.room.lights[index]?.source).toBe('fire');
      });
      some.room.pieces.forEach((stands, index) => {
        if (stands.piece !== 'logs') expect(stands).toEqual(without.room.pieces[index]);
        else expect(without.room.pieces[index]?.piece).toBe('bowl');
      });
    }

    expect(counts).toEqual(new Set([1, 2]));
  });
});

describe('the piles of things that burn in a dungeon', () => {
  const thing = (kind: string, position: Position, turn: RoomBurnable['turn']): RoomBurnable => ({
    kind,
    position,
    turn,
  });
  /** Three piles, with a thing at each turn and one on a floor higher up than the room's. */
  const PILES: Template['dressing']['burnables'] = [
    [thing('one', at(2.5, 0, 1.5), 0)],
    [thing('two', at(1.5, 0, 2.5), 90)],
    [thing('three', at(2, 0, 3.5), 180), thing('four', at(2.75, STOREY, 3.5), 270)],
  ];
  /** Every room but the entrance has the piles. */
  const piled: readonly Template[] = TEMPLATES.map((template) =>
    template.kind === 'room' && !template.roles.includes('entrance')
      ? { ...template, dressing: { ...template.dressing, burnables: PILES } }
      : template,
  );
  const withPiles = (least: number, most = least): DungeonKind =>
    kindOf({ burnables: { least, most } });

  /** The places in the plan of the templates that have piles. */
  const open = ({ plan }: Dungeon): number[] =>
    plan.templates.flatMap(({ template }, placed) =>
      piled.find(({ id }) => id === template)?.dressing.burnables.length ? [placed] : [],
    );

  /** How many piles of a dungeon there are, by the first thing of each. */
  const count = ({ room }: Dungeon): number =>
    room.burnables.filter(({ kind }) => PILES.some(([first]) => first.kind === kind)).length;

  it('are the same for the same seed', () => {
    for (const seed of seeds.slice(0, 20)) {
      expect(generate(seed, kindOf(), piled)).toEqual(generate(seed, kindOf(), piled));
    }
  });

  // Their stream is their own: no template, join, fight, find, light, web or piece moves.
  it(`change nothing but the things that burn, for ${String(SEEDS)} seeds`, () => {
    const full = TEMPLATES.map(detailed);
    const holding = (burnables: Template['dressing']['burnables']): readonly Template[] =>
      full.map((template) =>
        template.kind === 'room'
          ? { ...template, dressing: { ...template.dressing, burnables } }
          : template,
      );
    const [bare, held] = [holding([]), holding(PILES)];
    const one = { least: 1, most: 1 };
    const kind = kindOf({ shafts: one, pyres: one });
    const none = { ...kind, dressing: { ...kind.dressing, burnables: { least: 0, most: 0 } } };
    let things = 0;
    for (const seed of seeds) {
      const without = generate(seed, kind, bare);
      const { plan, room } = generate(seed, kind, held);

      expect(without.room.burnables).toEqual([]);
      expect(plan).toEqual(without.plan);
      expect({ ...room, burnables: [] }).toEqual(without.room);
      expect(generate(seed, none, held)).toEqual(without);
      things += room.burnables.length;
    }

    expect(things).toBeGreaterThan(0);
  });

  it('stand in as many rooms as drawn from the range, and no more than have a pile', () => {
    const counts = new Set<number>();
    for (const seed of seeds) {
      const dungeon = generate(seed, withPiles(2, 3), piled);
      const rooms = open(dungeon).length;

      expect(count(dungeon)).toBeGreaterThanOrEqual(Math.min(2, rooms));
      expect(count(dungeon)).toBeLessThanOrEqual(Math.min(3, rooms));
      counts.add(count(dungeon));
    }

    expect(counts).toEqual(new Set([2, 3]));
  });

  it('are one pile in a room, each thing at its place and turn on the storey of its room', () => {
    const [kinds, turns] = [new Set<string>(), new Set<number>()];
    let higher = 0;
    for (const seed of seeds) {
      const dungeon = generate(seed, withPiles(32), piled);
      const { room, plan } = dungeon;
      let next = 0;
      // In the order of the plan, and in each pile in its own.
      for (const placed of open(dungeon)) {
        const pile = PILES.find(([first]) => first.kind === room.burnables[next]?.kind);
        const found = room.burnables.slice(next, next + (pile?.length ?? 0));
        next += found.length;

        expect(pile).toBeDefined();
        expect(found.map(({ kind, position, turn }) => [kind, placeOf(position), turn])).toEqual(
          pile?.map(({ kind, position, turn }) => [
            kind,
            placeOf(inRoom(room, placed, position)),
            turn,
          ]),
        );
        for (const { kind, turn } of found) {
          kinds.add(kind);
          turns.add(turn);
        }
        if ((plan.templates[placed]?.storey ?? 0) > 0) higher += 1;
      }

      expect(next).toBe(room.burnables.length);
    }

    // Each pile and each turn comes up, and a room above the ground.
    expect(kinds).toEqual(new Set(['one', 'two', 'three', 'four']));
    expect(turns).toEqual(new Set([0, 90, 180, 270]));
    expect(higher).toBeGreaterThan(0);
  });
});

it('move no template, join, fight, spawn or find, whatever its numbers are', () => {
  const others = [
    kindOf({ glows: EVERY, shafts: EVERY, cobwebs: 1, clear: 0 }),
    kindOf({ glows: { least: 0, most: 0 }, cobwebs: 0, clear: 20 }),
  ];
  for (const seed of seeds.slice(0, 50)) {
    const { plan, room } = generate(seed, kindOf(), WITH_ALL);
    for (const kind of others) {
      const other = generate(seed, kind, WITH_ALL);

      expect(other.plan.templates).toEqual(plan.templates);
      expect(other.plan.joins).toEqual(plan.joins);
      expect(other.plan.fights).toEqual(plan.fights);
      expect(other.room.spawns).toEqual(room.spawns);
      expect(other.room.finds).toEqual(room.finds);
    }
  }
});
