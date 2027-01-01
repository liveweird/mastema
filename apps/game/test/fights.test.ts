// The fights of content/fights: who stands where, and which of them the measure fights.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Fight } from '@mastema/contracts';
import { createPaths, type Point, secondsToTicks, type Waypoint } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  entry,
  FIGHTS,
  LIGHT_SOURCES,
  PERSONALITIES,
  PIECES,
  ROOMS,
} from '../src/content';
import { CLASSES } from '../src/classes';
import { createFight, roomOf } from '../src/duel';
import { boxesOf } from '../src/world/pieces';
import {
  HUNTER_FACE,
  HUNTER_KINDS,
  HUNTER_LATE,
  HUNTER_RUNS,
  KINDS,
  levelKinds,
  ONE_GOBLIN,
  ORC_BRUTE,
  ORC_WARRIOR,
  ROGUE_FACE,
  ROGUE_KINDS,
  ROGUE_LATE,
  ROGUE_STABS,
  THREE_GOBLINS,
  TORCH_KINDS,
  TWO_GOBLINS,
} from './difficulty/kinds';

/** Nearer than this, the middles of two who start a fight may not be, in metres. */
const APART = 1;

/** The pairs of spawns that start too near each other. */
function crowded({ spawns }: Fight): string[] {
  return spawns.flatMap(({ position }, i) =>
    spawns.slice(i + 1).flatMap((other, j) => {
      const x = other.position.x - position.x;
      const z = other.position.z - position.z;
      return Math.sqrt(x * x + z * z) < APART ? [`${String(i)} and ${String(i + 1 + j)}`] : [];
    }),
  );
}

/** The fires of a fight that burn from the start. */
const firesOf = (fight: Fight) =>
  roomOf(fight).lights.flatMap(({ source, position: { x, y, z }, lit }) => {
    const { burns } = entry(LIGHT_SOURCES, source);
    return burns && lit ? [{ x, y, z, radius: burns.radius, edge: burns.edge }] : [];
  });

/** The spawns that reach into a fire. */
function scorched(fight: Fight): number[] {
  return fight.spawns.flatMap(({ character, position }, index) => {
    const { radius } = entry(CHARACTERS, character);
    const burns = firesOf(fight).some(({ x, z, radius: fire }) => {
      const far = Math.sqrt((position.x - x) ** 2 + (position.z - z) ** 2);
      return far <= fire + radius;
    });
    return burns ? [index] : [];
  });
}

/** Whether a way of the path grid leads a body of this spawn to the player's place. */
function walksToPlayer(fight: Fight, spawn: Fight['spawns'][number]): boolean {
  const boxes = boxesOf(roomOf(fight), PIECES, BURNABLES);
  const { radius, height } = entry(CHARACTERS, spawn.character);
  const paths = createPaths(new FakeWorld(boxes), boxes, [{ radius, height }], firesOf(fight));
  const to = fight.spawns[0]?.position ?? spawn.position;
  let from: Point = spawn.position;
  // A way that is cut short goes on from its last waypoint.
  for (let asked = 0; asked < 4; asked += 1) {
    const way: Waypoint[] = [];
    const count = paths.route(radius, from, to, way);
    const last = way[count - 1];
    if (!last) return false;
    if (last.x === to.x && last.z === to.z) return true;
    from = { x: last.x, y: 0, z: last.z };
  }
  return false;
}

/** Builds the fight, which throws when a body would start in a box. */
function start(fight: Fight): void {
  const room = roomOf(fight);
  createFight(room, 1, new FakeWorld(boxesOf(room, PIECES, BURNABLES)));
}

/** The fights of the room `watch`, but for the one that the room itself holds. */
const WATCHED_FROM = [
  'one-goblin-across',
  'orc-brute-across',
  'orc-brute-away',
  'orc-warrior-across',
  'orc-warrior-away',
  'three-goblins-across',
  'three-goblins-away',
  'torch-two-goblins-across',
  'torch-two-goblins-away',
  'two-goblins-across',
  'two-goblins-away',
];

it('has fights', () => {
  expect(Object.keys(FIGHTS).sort()).toEqual([
    'ambush',
    'doors',
    'lair',
    'line-up',
    'orc-brute',
    'orc-warrior',
    'skirmisher-and-archer',
    'three-skirmishers',
    'torch-one-goblin',
    'torch-skirmisher-and-archer',
    'torch-two-skirmishers',
    'two-skirmishers',
    'two-skirmishers-and-archer',
    'warband',
    ...WATCHED_FROM.map((id) => `watch-${id}`),
  ]);
});

it('names the fight that hands a torch to nobody', () => {
  const fight = { ...entry(FIGHTS, 'torch-one-goblin'), torches: [5] };

  expect(() => roomOf(fight)).toThrow('torch-one-goblin: there is no spawn 5');
});

describe.each(Object.values(FIGHTS))('the fight $id', (fight) => {
  const { spawns } = fight;
  const room = entry(ROOMS, fight.room);

  it('names a room, characters and personalities that content has', () => {
    expect(Object.keys(ROOMS)).toContain(fight.room);
    for (const { character, personality } of spawns) {
      expect(Object.keys(CHARACTERS)).toContain(character);
      expect(Object.keys(PERSONALITIES)).toContain(personality);
    }
  });

  it("lists the player first, with the bot's personality, and no other player", () => {
    expect(spawns[0]).toMatchObject({ control: 'player', personality: 'average-player' });
    expect(spawns.slice(1).map(({ control }) => control)).not.toContain('player');
  });

  it('lets nobody start in a box, off the floor or within 1 m of another', () => {
    expect(() => {
      start(fight);
    }).not.toThrow();
    expect(spawns.map(({ position }) => position.y)).toEqual(spawns.map(() => 0));
    expect(crowded(fight)).toEqual([]);
  });

  it('lets nobody start in a fire, and everyone walk to the player', () => {
    expect(scorched(fight)).toEqual([]);
    expect(spawns.filter((spawn) => !walksToPlayer(fight, spawn))).toEqual([]);
  });

  it('keeps the boxes, the pieces and the lights of its room, with its own spawns', () => {
    const made = roomOf(fight);
    const lights = made.lights.slice(0, room.lights.length);

    expect({ ...made, lights }).toEqual({ ...room, spawns });
    expect(made.boxes).toBe(room.boxes);
    if (fight.torches.length === 0) expect(made.lights).toBe(room.lights);
  });

  // After the lights of its room, so that none of those changes its place or its flicker.
  it('hands each of its torches to a goblin skirmisher who has none from the room', () => {
    const added = roomOf(fight).lights.slice(room.lights.length);

    expect(added.map(({ carriedBy }) => carriedBy)).toEqual(fight.torches);
    for (const place of fight.torches) {
      expect(spawns[place]).toMatchObject({ character: 'goblin-skirmisher', control: 'brain' });
      expect(room.lights.map(({ carriedBy }) => carriedBy)).not.toContain(place);
    }
  });

  // A light names its carrier by its place among the spawns.
  it('puts each light that is carried into the hand of the same character', () => {
    for (const { carriedBy } of room.lights) {
      if (carriedBy === null) continue;
      expect(spawns[carriedBy]?.character).toBe(room.spawns[carriedBy]?.character);
    }
  });

  // And so does a find its holder.
  it('leaves each find that is held with the same character', () => {
    for (const { heldBy } of room.finds) {
      if (heldBy === null) continue;
      expect(spawns[heldBy]?.character).toBe(room.spawns[heldBy]?.character);
    }
  });
});

// The fight for the torch: the Warrior has his, against goblins of whom one shoots.
it('puts the Warrior into the catacomb with his torch, against two skirmishers and an archer', () => {
  const room = roomOf(entry(FIGHTS, 'ambush'));

  expect(room.id).toBe('catacomb');
  expect(room.spawns.map(({ character }) => character)).toEqual([
    'warrior',
    'goblin-skirmisher',
    'goblin-skirmisher',
    'goblin-archer',
  ]);
  expect(room.lights.filter(({ carriedBy }) => carriedBy === 0)).toHaveLength(1);
});

describe('a fight that is wrong', () => {
  const two = entry(FIGHTS, 'two-skirmishers');
  const moved = (x: number, z: number): Fight => ({
    ...two,
    spawns: two.spawns.map((spawn, id) =>
      id === 2 ? { ...spawn, position: { x, y: 0, z } } : spawn,
    ),
  });

  it('would be caught with two who start too near', () => {
    const [, first] = two.spawns;
    if (!first) throw new Error('There is no goblin');

    expect(crowded(moved(first.position.x + 0.8, first.position.z))).toEqual(['1 and 2']);
  });

  it('would be caught with one who starts in a pillar', () => {
    expect(() => {
      start(moved(-2, 3));
    }).toThrow('has no room to start');
  });

  it('would be caught with one who starts in the pyre, or walled in', () => {
    const lair = entry(FIGHTS, 'lair');
    const [player, brute] = lair.spawns;
    const pyre = roomOf(lair).lights.find(({ source }) => source === 'pyre');
    if (!player || !brute || !pyre) throw new Error('The lair has a player, a brute and a pyre');
    const at = (x: number, z: number) => ({ ...brute, position: { x, y: 0, z } });
    const inFire = at(pyre.position.x, pyre.position.z + 1);

    expect(scorched({ ...lair, spawns: [player, inFire] })).toEqual([1]);
    // Behind the walls of the room.
    expect(walksToPlayer(lair, at(-40, 0))).toBe(false);
  });
});

it.each([
  ['warband', ['warrior', 'orc-warrior', 'goblin-skirmisher', 'goblin-archer']],
  ['lair', ['warrior', 'orc-brute', 'goblin-skirmisher', 'goblin-skirmisher']],
])('has %s in the catacomb, for the hand and the eye', (id, who) => {
  const fight = entry(FIGHTS, id);

  expect(fight.room).toBe('catacomb');
  expect(fight.spawns.map(({ character }) => character)).toEqual(who);
  // The player's torch is that of the room.
  expect(roomOf(fight).lights.some(({ carriedBy }) => carriedBy === 0)).toBe(true);
  expect(KINDS.flatMap(({ parts }) => parts).map(({ room }) => room.spawns)).not.toContainEqual(
    fight.spawns,
  );
});

describe('the table of the measure', () => {
  const reports = resolve(import.meta.dirname, 'difficulty');
  const { scripts } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
  ) as { scripts: Record<string, string> };

  it('holds every kind to the band that the user gave it', () => {
    expect(KINDS.map(({ name, band }) => [name, band?.from, band?.to])).toEqual([
      ['one-goblin', 80, 90],
      ['two-goblins', 40, 50],
      ['three-goblins', 5, 15],
      ['orc-warrior', 55, 65],
      ['orc-brute', 55, 65],
    ]);
  });

  it('fights the duel as the room has it, 2,000 times and for 90 s', () => {
    expect(ONE_GOBLIN.parts).toEqual([
      { room: entry(ROOMS, 'duel'), timeOut: secondsToTicks(90), seeds: { from: 1, to: 2000 } },
    ]);
  });

  it.each([
    [TWO_GOBLINS, ['two-skirmishers', 'skirmisher-and-archer'], 3],
    [THREE_GOBLINS, ['three-skirmishers', 'two-skirmishers-and-archer'], 4],
  ])('fights $name in two halves of 1,000, as long as the fight says', (kind, ids, fighters) => {
    const halves = ids.map((id) => {
      const fight = entry(FIGHTS, id);
      expect(fight.room).toBe('duel');
      expect(fight.spawns).toHaveLength(fighters);
      return { room: roomOf(fight), timeOut: secondsToTicks(fight.timeOut) };
    });

    expect(kind.parts).toEqual([
      { ...halves[0], seeds: { from: 1, to: 1000 } },
      { ...halves[1], seeds: { from: 1001, to: 2000 } },
    ]);
  });

  it.each([
    [ORC_WARRIOR, 'orc-warrior'],
    [ORC_BRUTE, 'orc-brute'],
  ])('fights $name alone in the duel room, 2,000 times and for 90 s', (kind, id) => {
    const fight = entry(FIGHTS, id);

    expect(fight.room).toBe('duel');
    expect(fight.spawns).toHaveLength(2);
    expect(kind.parts).toEqual([
      { room: roomOf(fight), timeOut: secondsToTicks(90), seeds: { from: 1, to: 2000 } },
    ]);
    expect(kind.band).toEqual({ from: 55, to: 65 });
  });

  it.each(KINDS)('has a file that `make difficulty` runs for $name', ({ name }) => {
    expect(existsSync(resolve(reports, `${name}.measure.ts`))).toBe(true);
    expect(scripts['difficulty']?.split(' ')).toContain(`${name}.measure`);
  });
});

describe('the table of the Rogue’s measure', () => {
  const reports = resolve(import.meta.dirname, 'difficulty');
  const { scripts } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
  ) as { scripts: Record<string, string> };
  const watched = [...ROGUE_KINDS, ...ROGUE_FACE, ...ROGUE_LATE, ...ROGUE_STABS].filter(
    ({ band }) => !band,
  );
  const spawnsOf = (id: string) => (id === 'watch' ? entry(ROOMS, id) : roomOf(entry(FIGHTS, id)));

  // docs/milestones/m5.md, decision 1.
  it('holds five of his kinds to the bands that the user gave them, and only watches the others', () => {
    const asked = [...ROGUE_KINDS, ...ROGUE_FACE, ...ROGUE_LATE, ...ROGUE_STABS].filter(
      ({ band }) => band,
    );

    expect(asked.map(({ name, band }) => [name, band?.from, band?.to])).toEqual([
      ['rogue-two-goblins', 60, 75],
      ['rogue-three-goblins', 5, 15],
      ['rogue-orc-brute', 55, 65],
      ['rogue-face-one-goblin', 70, 80],
      ['rogue-face-orc-warrior', 50, 60],
    ]);
  });

  it.each(KINDS.map(({ name }, index) => [name, index] as const))(
    'opens %s in the room watch, half with the foes looking away and half across',
    (name, index) => {
      const kind = ROGUE_KINDS[index];
      const ids = [name === 'one-goblin' ? 'watch' : `watch-${name}-away`, `watch-${name}-across`];

      expect(kind?.parts).toEqual(
        ids.map((id, half) => ({
          room: spawnsOf(id),
          timeOut: secondsToTicks(id === 'watch' ? 90 : entry(FIGHTS, id).timeOut),
          // One that is only watched is fought 400 times.
          seeds: { from: 1 + 1000 * half, to: 1000 * half + (kind?.band ? 1000 : 200) },
        })),
      );
      expect(kind?.as).toEqual(CLASSES.rogue);
      expect(kind?.script).toBeDefined();
    },
  );

  it.each(ROGUE_KINDS.map((kind, index) => [kind.name, index] as const))(
    'fights whom %s fights in the Warrior’s place in the duel room',
    (_, index) => {
      const foes = (kind: (typeof KINDS)[number] | undefined, half: number) =>
        kind?.parts[half]?.room.spawns.slice(1).map(({ character }) => character) ?? [];
      const parts = KINDS[index]?.parts.length ?? 0;

      expect(foes(ROGUE_KINDS[index], 0)).toEqual(foes(KINDS[index], 0));
      expect(foes(ROGUE_KINDS[index], 1)).toEqual(foes(KINDS[index], parts - 1));
    },
  );

  it('watches 400 fights of each: face to face in the duel room, late, and only stabbing', () => {
    for (const kind of watched) {
      const fights = kind.parts.reduce((sum, { seeds }) => sum + seeds.to - seeds.from + 1, 0);
      expect(fights, kind.name).toBe(400);
    }
    for (const [index, { parts }] of KINDS.entries()) {
      const rooms = parts.map(({ room }) => room);
      expect(ROGUE_FACE[index]?.parts.map(({ room }) => room)).toEqual(rooms);
      expect(ROGUE_STABS[index]?.parts.map(({ room }) => room)).toEqual(rooms);
      expect(ROGUE_LATE[index]?.parts.map(({ room }) => room)).toEqual(
        ROGUE_KINDS[index]?.parts.map(({ room }) => room),
      );
      expect(ROGUE_FACE[index]?.script).toBeUndefined();
      expect(ROGUE_LATE[index]?.as?.personality).toBe('late-rogue');
    }
  });

  it('has `make difficulty` run a file for each', () => {
    const files = [
      ...ROGUE_KINDS.map(({ name }) => `${name}.measure`),
      ...['face', 'face-one-goblin', 'face-orc-warrior', 'late', 'stabs'].map(
        (way) => `rogue-${way}.measure`,
      ),
    ];

    for (const file of files) {
      expect(existsSync(resolve(reports, `${file}.ts`)), file).toBe(true);
      expect(scripts['difficulty']?.split(' '), file).toContain(file);
    }
  });
});

describe('the kinds in which a goblin holds a torch', () => {
  const reports = resolve(import.meta.dirname, 'difficulty');
  const { scripts } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
  ) as { scripts: Record<string, string> };
  const twins = [ONE_GOBLIN, TWO_GOBLINS, ...ROGUE_KINDS, ...HUNTER_KINDS];

  // The user's word: they have no band.
  it('are four, and only watched, in 400 fights each', () => {
    const said = TORCH_KINDS.map(({ name, band, parts }) => [
      name,
      band,
      parts.reduce((sum, { seeds }) => sum + seeds.to - seeds.from + 1, 0),
    ]);

    expect(said).toEqual([
      ['torch-one-goblin', undefined, 400],
      ['torch-two-goblins', undefined, 400],
      ['rogue-torch-two-goblins', undefined, 400],
      ['hunter-torch-two-goblins', undefined, 400],
    ]);
  });

  it.each(TORCH_KINDS)('fight $name as its twin, but that one skirmisher has a torch', (kind) => {
    const twin = twins.find(({ name }) => name === kind.name.replace('torch-', ''));

    expect(kind.parts).toHaveLength(twin?.parts.length ?? 0);
    for (const [half, { room, timeOut, seeds }] of kind.parts.entries()) {
      const its = twin?.parts[half];
      const lights = its?.room.lights.length;

      expect({ ...room, lights: room.lights.slice(0, lights) }).toEqual(its?.room);
      expect(room.lights.slice(lights).map(({ carriedBy }) => carriedBy)).toEqual([1]);
      expect([timeOut, seeds.from]).toEqual([its?.timeOut, its?.seeds.from]);
    }
    expect(kind.as).toEqual(twin?.as);
    expect(kind.script).toBe(twin?.script);
  });

  it.each(TORCH_KINDS)('have a file that `make difficulty` runs for $name', ({ name }) => {
    expect(existsSync(resolve(reports, `${name}.measure.ts`))).toBe(true);
    expect(scripts['difficulty']?.split(' ')).toContain(`${name}.measure`);
  });
});

describe('the watched lines of a level', () => {
  const reports = resolve(import.meta.dirname, 'difficulty');
  const { scripts } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
  ) as { scripts: Record<string, string> };

  it.each(['easy', 'hard'] as const)(
    'are each class against one goblin and against two, on %s, with no band',
    (level) => {
      const kinds = levelKinds(level);

      expect(kinds.map(({ name }) => name)).toEqual(
        [
          'one-goblin',
          'two-goblins',
          'rogue-two-goblins',
          'rogue-face-one-goblin',
          'hunter-face-one-goblin',
          'hunter-face-two-goblins',
        ].map((name) => `${level}-${name}`),
      );
      expect(kinds.filter(({ band, level: on }) => band || on !== level)).toEqual([]);
      expect(existsSync(resolve(reports, `level-${level}.measure.ts`))).toBe(true);
      expect(scripts['difficulty']?.split(' ')).toContain(`level-${level}.measure`);
    },
  );
});

describe('the table of the Hunter’s measure', () => {
  const reports = resolve(import.meta.dirname, 'difficulty');
  const { scripts } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
  ) as { scripts: Record<string, string> };
  const all = [...HUNTER_KINDS, ...HUNTER_FACE, ...HUNTER_LATE, ...HUNTER_RUNS];

  // docs/milestones/m5.md, decision 1.
  it('holds four of his kinds, all face to face, to the bands that the user gave them', () => {
    const asked = all.filter(({ band }) => band);

    expect(asked.map(({ name, band }) => [name, band?.from, band?.to])).toEqual([
      ['hunter-face-one-goblin', 70, 80],
      ['hunter-face-two-goblins', 45, 55],
      ['hunter-face-three-goblins', 5, 15],
      ['hunter-face-orc-brute', 50, 60],
    ]);
  });

  it('fights 2,000 of each that has a band, and watches 400 of the others', () => {
    for (const kind of all) {
      const fights = kind.parts.reduce((sum, { seeds }) => sum + seeds.to - seeds.from + 1, 0);
      expect(fights, kind.name).toBe(kind.band ? 2000 : 400);
      expect(kind.as?.character, kind.name).toBe('hunter');
    }
  });

  it('fights the rooms that the Rogue’s fights: opened in watch, the rest in the Warrior’s', () => {
    const rooms = (kinds: readonly (typeof KINDS)[number][]) =>
      kinds.map(({ parts }) => parts.map(({ room }) => room.spawns.slice(1)));

    expect(rooms(HUNTER_KINDS)).toEqual(rooms(ROGUE_KINDS));
    expect(rooms(HUNTER_LATE)).toEqual(rooms(ROGUE_KINDS));
    expect(rooms(HUNTER_FACE)).toEqual(rooms(KINDS));
    expect(rooms(HUNTER_RUNS)).toEqual(rooms(KINDS));
    for (const [index] of KINDS.entries()) {
      expect(HUNTER_KINDS[index]?.script).toBeDefined();
      expect(HUNTER_FACE[index]?.script).toBeUndefined();
      expect(HUNTER_RUNS[index]?.script).toBeDefined();
      expect(HUNTER_LATE[index]?.script).toBe(HUNTER_KINDS[index]?.script);
      expect(HUNTER_LATE[index]?.as?.personality).toBe('late-hunter');
    }
  });

  it('has `make difficulty` run a file for each', () => {
    const files = [
      ...HUNTER_KINDS.map(({ name }) => `${name}.measure`),
      ...HUNTER_FACE.filter(({ band }) => band).map(({ name }) => `${name}.measure`),
      ...['face', 'late', 'runs'].map((way) => `hunter-${way}.measure`),
    ];

    for (const file of files) {
      expect(existsSync(resolve(reports, `${file}.ts`)), file).toBe(true);
      expect(scripts['difficulty']?.split(' '), file).toContain(file);
    }
  });
});
