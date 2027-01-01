// What one content file names in another. The schemas cannot check this.
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import type {
  Ammunition,
  Burnable,
  Character,
  DungeonKind,
  Fight,
  Item,
  Level,
  LightSource,
  Look,
  Room,
  RoomLight,
  Skill,
  Template,
} from '../src';

const content = resolve(import.meta.dirname, '../../content');

/** Folder, then file name without `.json`, then what the file holds. */
type Content = Record<string, Record<string, unknown>>;

/** What is wrong with how a room holds and points one of its lights. */
function lightProblems(
  light: RoomLight,
  spawns: number,
  source: LightSource | undefined,
  holder: 'room' | 'template' = 'room',
): string[] {
  const { mount, towards, carriedBy, position } = light;
  const problems: string[] = [];
  if ((mount === 'hand') !== (carriedBy !== null)) {
    problems.push('is carried exactly when its mount is the hand');
  }
  if (carriedBy !== null && carriedBy >= spawns) {
    problems.push(`is carried by spawn ${String(carriedBy)}, which the ${holder} does not have`);
  }
  // A source that is not there is told of by its name.
  if (!source) return problems;
  const cone = source.shape.kind === 'cone';
  if (carriedBy !== null && cone) problems.push('is a cone, which cannot be carried');
  if (carriedBy !== null && !source.castsShadows) {
    problems.push('is carried and casts no shadow, so it would shine through walls');
  }
  if (cone !== (towards !== null)) {
    problems.push(
      cone ? 'is a cone and points nowhere' : 'is not a cone and has a point to aim at',
    );
  }
  if (towards && towards.x === position.x && towards.y === position.y && towards.z === position.z) {
    problems.push('points at itself');
  }
  return problems;
}

const STANDS_A_DOOR = "a thing of the kind 'door', which only a doorway is";

/** The kinds that the flasks among the items spill. */
const spiltBy = (files: Content): string[] =>
  Object.values((files['items'] ?? {}) as Record<string, Item>).flatMap(
    (item) => (item as Partial<Item>).throw?.spills ?? [],
  );

const standsSpilt = (kind: string): string =>
  `a thing of the kind '${kind}', which only a flask spills`;

/** What is wrong with the kinds of the things that stand in a room or a template. */
const spiltProblems = (kinds: readonly string[], spilt: readonly string[]): string[] =>
  spilt.filter((kind) => kinds.includes(kind)).map(standsSpilt);

/**
 * The names that a template holds, and its lights: nobody stands in a template to carry one, and a
 * plug is built as the rest of it is.
 */
function templateProblems(
  { sockets, pieces, lights, dressing }: Template,
  sources: Record<string, LightSource>,
  known: (folder: string, id: string) => void,
): string[] {
  const built = [
    ...pieces,
    ...sockets.flatMap(({ plug }) => plug.pieces),
    ...dressing.cobwebs,
    ...dressing.pyres.map(({ piece }) => piece),
  ];
  for (const { piece } of built) known('pieces', piece);
  for (const { kind } of dressing.burnables.flat()) known('burnables', kind);
  const doors = dressing.burnables.flat().some(({ kind }) => kind === 'door')
    ? [`its piles stand ${STANDS_A_DOOR}`]
    : [];
  const held = [
    ['light', lights],
    ['glow', dressing.glows],
    ['shaft', dressing.shafts],
    ['pyre', dressing.pyres.map(({ light }) => light)],
  ] as const;
  return [
    ...doors,
    ...held.flatMap(([name, list]) =>
      list.flatMap((light, index) => {
        known('light-sources', light.source);
        const found = Object.hasOwn(sources, light.source) ? sources[light.source] : undefined;
        return lightProblems(light, 0, found, 'template').map(
          (problem) => `${name} ${String(index)} ${problem}`,
        );
      }),
    ),
  ];
}

/** Where the looks and the characters do not go together: each has the other, with all its skills. */
function lookProblems(files: Content): string[] {
  const looks = (files['looks'] ?? {}) as Record<string, Look>;
  const characters = (files['characters'] ?? {}) as Record<string, Character>;
  const problems: string[] = [];
  const items = (files['items'] ?? {}) as Record<string, Item>;
  for (const [name, { skills: own }] of Object.entries(characters)) {
    // What it can have in hand: its own skills, and those of each weapon that replaces its own.
    const skills = own.concat(
      Object.values(items).flatMap(({ wield }) => {
        const swaps = wield?.skills ?? [];
        return swaps.every((swap) => own.includes(swap.for)) ? swaps.map(({ skill }) => skill) : [];
      }),
    );
    const strikes = Object.hasOwn(looks, name) ? looks[name]?.strikes : undefined;
    if (!strikes) {
      problems.push(`characters/${name}.json: has no look`);
      continue;
    }
    for (const skill of skills) {
      if (!strikes.some((strike) => strike.skill === skill)) {
        problems.push(`looks/${name}.json: has no clip for '${skill}'`);
      }
    }
    for (const [index, { skill }] of strikes.entries()) {
      if (!skills.includes(skill)) problems.push(`looks/${name}.json: '${skill}' is not its skill`);
      if (strikes.findIndex((strike) => strike.skill === skill) < index) {
        problems.push(`looks/${name}.json: has two clips for '${skill}'`);
      }
    }
  }
  for (const name of Object.keys(looks)) {
    if (!Object.hasOwn(characters, name)) problems.push(`looks/${name}.json: is of no character`);
  }
  return problems;
}

/**
 * Where a web over a thing hangs over nothing, over a light that could not be found lit under it, or
 * over a thing that has one already.
 */
function webProblems(
  { webs, lights, treasures }: Room,
  sources: Record<string, LightSource>,
): string[] {
  const taken = new Set<string>();
  return webs.flatMap(({ over, thing }, index) => {
    const where = `web ${String(index)}`;
    const found = over === 'light' ? lights[thing] : treasures[thing];
    if (!found) return [`${where} hangs over ${over} ${String(thing)}, which there is not`];
    const problems: string[] = [];
    const key = `${over} ${String(thing)}`;
    if (taken.has(key)) problems.push(`${where} hangs over ${key}, which has one`);
    taken.add(key);
    const light = over === 'light' ? lights[thing] : undefined;
    if (!light) return problems;
    if (light.lit) problems.push(`${where} hangs over a lit light`);
    if (light.carriedBy !== null) problems.push(`${where} hangs over a carried light`);
    if (sources[light.source]?.kindle === null) {
      problems.push(`${where} hangs over a light that cannot be kindled`);
    }
    return problems;
  });
}

/**
 * Where a thing that burns names a piece or a light that there is not, or a light that could not be
 * its fire.
 */
function burnableProblems(
  { piece, remains, light }: Burnable,
  sources: Record<string, LightSource>,
  known: (folder: string, id: string) => void,
): string[] {
  known('pieces', piece);
  if (remains) known('pieces', remains);
  known('light-sources', light.source);
  const source = Object.hasOwn(sources, light.source) ? sources[light.source] : undefined;
  if (!source || (source.burns && !source.putOut && !source.kindle && source.castsShadows)) {
    return [];
  }
  return [`its light '${light.source}' has to burn and cast shadows, and be put out by nobody`];
}

/**
 * Every name that stands for nothing, every file that is not named after its id, and every light
 * that is held or pointed wrongly.
 */
function referenceProblems(files: Content): string[] {
  const problems: string[] = [];
  const known = (folder: string, id: string, where: string): void => {
    if (!Object.hasOwn(files[folder] ?? {}, id)) {
      problems.push(`${where}: names '${id}', which ${folder}/ does not have`);
    }
  };
  for (const [folder, byName] of Object.entries(files)) {
    for (const [name, value] of Object.entries(byName)) {
      const { id } = value as { id?: unknown };
      if (id !== name) problems.push(`${folder}/${name}.json: its id is '${String(id)}'`);
    }
  }
  for (const [name, value] of Object.entries(files['characters'] ?? {})) {
    const { skills, supplies } = value as Character;
    for (const skill of skills) known('skills', skill, `characters/${name}.json`);
    for (const { kind } of supplies.ammunition) {
      known('ammunition', kind, `characters/${name}.json`);
    }
  }
  for (const [name, value] of Object.entries(files['skills'] ?? {})) {
    const { gives, ammunition } = value as Skill;
    for (const { effect } of gives) known('effects', effect, `skills/${name}.json`);
    if (ammunition !== null) known('ammunition', ammunition, `skills/${name}.json`);
  }
  for (const [name, value] of Object.entries(files['ammunition'] ?? {})) {
    const { gives } = value as Ammunition;
    for (const { effect } of gives) known('effects', effect, `ammunition/${name}.json`);
  }
  for (const [name, value] of Object.entries(files['fights'] ?? {})) {
    const { room, spawns } = value as Fight;
    known('rooms', room, `fights/${name}.json`);
    for (const { character, personality } of spawns) {
      known('characters', character, `fights/${name}.json`);
      known('personalities', personality, `fights/${name}.json`);
    }
  }
  const sources = (files['light-sources'] ?? {}) as Record<string, LightSource>;
  for (const [name, { shape, burns }] of Object.entries(sources)) {
    if (burns) known('effects', burns.effect, `light-sources/${name}.json`);
    if (shape.kind === 'cone' && !(shape.inner < shape.outer)) {
      problems.push(`light-sources/${name}.json: its inner angle is not under its outer`);
    }
  }
  for (const [name, value] of Object.entries(files['burnables'] ?? {})) {
    const file = `burnables/${name}.json`;
    const found = burnableProblems(value as Burnable, sources, (folder, id) => {
      known(folder, id, file);
    });
    problems.push(...found.map((problem) => `${file}: ${problem}`));
  }
  for (const [name, value] of Object.entries(files['templates'] ?? {})) {
    const file = `templates/${name}.json`;
    const found = templateProblems(value as Template, sources, (folder, id) => {
      known(folder, id, file);
    });
    problems.push(...found.map((problem) => `${file}: ${problem}`));
    const piled = (value as Template).dressing.burnables.flat().map(({ kind }) => kind);
    for (const problem of spiltProblems(piled, spiltBy(files))) {
      problems.push(`${file}: its piles stand ${problem}`);
    }
  }
  for (const [name, value] of Object.entries(files['dungeons'] ?? {})) {
    const { atmosphere, drops, bearers } = value as Partial<DungeonKind> &
      Pick<DungeonKind, 'atmosphere' | 'drops'>;
    known('atmospheres', atmosphere, `dungeons/${name}.json`);
    // The kinds that a test breaks state no more than it is about.
    for (const character of bearers?.characters ?? []) {
      known('characters', character, `dungeons/${name}.json`);
    }
    for (const [index, { character, items }] of drops.entries()) {
      known('characters', character, `dungeons/${name}.json`);
      for (const item of items) known('items', item, `dungeons/${name}.json`);
      // The generator takes the first row of a character, so a second one would say nothing.
      if (drops.findIndex((row) => row.character === character) < index) {
        problems.push(`dungeons/${name}.json: has two rows of drops for '${character}'`);
      }
    }
  }
  const items = (files['items'] ?? {}) as Record<string, Item>;
  for (const [name, value] of Object.entries(files['items'] ?? {})) {
    for (const swap of (value as Partial<Item>).wield?.skills ?? []) {
      known('skills', swap.for, `items/${name}.json`);
      known('skills', swap.skill, `items/${name}.json`);
    }
    const spills = (value as Partial<Item>).throw?.spills;
    if (spills !== undefined) known('burnables', spills, `items/${name}.json`);
  }
  for (const [name, value] of Object.entries(files['levels'] ?? {})) {
    const file = `levels/${name}.json`;
    const held = new Map<Item['slot'], { count: number; most: number }>();
    for (const id of (value as Level).carries) {
      known('items', id, file);
      const item = Object.hasOwn(items, id) ? items[id] : undefined;
      if (!item) continue;
      const slot = held.get(item.slot) ?? { count: 0, most: item.most };
      held.set(item.slot, { ...slot, count: slot.count + 1 });
    }
    for (const [slot, { count, most }] of held) {
      if (count <= most) continue;
      problems.push(
        `${file}: carries ${String(count)} of the slot ${slot}, of which he can hold ${String(most)}`,
      );
    }
  }
  for (const [name, value] of Object.entries(files['rooms'] ?? {})) {
    const { atmosphere, pieces, lights, spawns, finds, burnables } = value as Room;
    for (const { kind } of burnables) known('burnables', kind, `rooms/${name}.json`);
    // Every wooden doorway is one of it: a second, standing by itself, would be a door of nothing.
    if (burnables.some(({ kind }) => kind === 'door')) {
      problems.push(`rooms/${name}.json: stands ${STANDS_A_DOOR}`);
    }
    const stood = burnables.map(({ kind }) => kind);
    for (const problem of spiltProblems(stood, spiltBy(files))) {
      problems.push(`rooms/${name}.json: stands ${problem}`);
    }
    for (const problem of webProblems(value as Room, sources)) {
      problems.push(`rooms/${name}.json: ${problem}`);
    }
    known('atmospheres', atmosphere, `rooms/${name}.json`);
    for (const { piece } of pieces) known('pieces', piece, `rooms/${name}.json`);
    for (const [index, light] of lights.entries()) {
      const { source } = light;
      known('light-sources', source, `rooms/${name}.json`);
      const found = Object.hasOwn(sources, source) ? sources[source] : undefined;
      for (const problem of lightProblems(light, spawns.length, found)) {
        problems.push(`rooms/${name}.json: light ${String(index)} ${problem}`);
      }
    }
    for (const { character, personality } of spawns) {
      known('characters', character, `rooms/${name}.json`);
      known('personalities', personality, `rooms/${name}.json`);
    }
    for (const [index, { heldBy }] of finds.entries()) {
      if (heldBy === null) continue;
      const holder = spawns[heldBy];
      if (holder && holder.control !== 'player') continue;
      const who = holder ? 'the player’s' : 'which the room does not have';
      problems.push(
        `rooms/${name}.json: find ${String(index)} is held by spawn ${String(heldBy)}, ${who}`,
      );
    }
  }
  return problems;
}

async function readContent(): Promise<Content> {
  const files: Content = {};
  for (const folder of await readdir(content, { withFileTypes: true })) {
    if (!folder.isDirectory() || folder.name === 'node_modules') continue;
    const byName: Record<string, unknown> = {};
    for (const file of await readdir(join(content, folder.name))) {
      if (!file.endsWith('.json')) continue;
      const text = await readFile(join(content, folder.name, file), 'utf8');
      byName[file.slice(0, -'.json'.length)] = JSON.parse(text);
    }
    files[folder.name] = byName;
  }
  return files;
}

describe('the names in content', () => {
  it('all stand for something, and every file is named after its id', async () => {
    const files = await readContent();

    expect([...referenceProblems(files), ...lookProblems(files)]).toEqual([]);
  });

  it('would be caught standing for nothing', () => {
    const broken: Content = {
      characters: {
        rat: { id: 'mouse', skills: ['bite'], supplies: { ammunition: [{ kind: 'pebble' }] } },
      },
      rooms: {
        cellar: {
          id: 'cellar',
          atmosphere: 'fair',
          pieces: [{ piece: 'arch' }],
          lights: [{ source: 'candle', mount: 'stand', towards: null, carriedBy: null }],
          spawns: [{ character: 'cat', personality: 'constructor' }],
          finds: [],
          burnables: [],
          webs: [],
        },
      },
    };

    expect(referenceProblems(broken)).toEqual([
      "characters/rat.json: its id is 'mouse'",
      "characters/rat.json: names 'bite', which skills/ does not have",
      "characters/rat.json: names 'pebble', which ammunition/ does not have",
      "rooms/cellar.json: names 'fair', which atmospheres/ does not have",
      "rooms/cellar.json: names 'arch', which pieces/ does not have",
      "rooms/cellar.json: names 'candle', which light-sources/ does not have",
      "rooms/cellar.json: names 'cat', which characters/ does not have",
      "rooms/cellar.json: names 'constructor', which personalities/ does not have",
    ]);
  });

  it('would be caught naming no effect, ammunition, room or fighter', () => {
    const broken: Content = {
      skills: { shot: { id: 'shot', gives: [{ effect: 'itch' }], ammunition: 'pebble' } },
      ammunition: { dart: { id: 'dart', gives: [{ effect: 'sleep' }] } },
      'light-sources': {
        pit: { id: 'pit', shape: { kind: 'point' }, burns: { effect: 'singed' } },
      },
      fights: {
        brawl: { id: 'brawl', room: 'yard', spawns: [{ character: 'cat', personality: 'shy' }] },
      },
    };

    expect(referenceProblems(broken)).toEqual([
      "skills/shot.json: names 'itch', which effects/ does not have",
      "skills/shot.json: names 'pebble', which ammunition/ does not have",
      "ammunition/dart.json: names 'sleep', which effects/ does not have",
      "fights/brawl.json: names 'yard', which rooms/ does not have",
      "fights/brawl.json: names 'cat', which characters/ does not have",
      "fights/brawl.json: names 'shy', which personalities/ does not have",
      "light-sources/pit.json: names 'singed', which effects/ does not have",
    ]);
  });

  it('would be caught standing for nothing in a template or a kind of dungeon', () => {
    const held = { source: 'candle', mount: 'hand', towards: null, carriedBy: 0 };
    const broken: Content = {
      templates: {
        nook: {
          id: 'nook',
          sockets: [{ plug: { boxes: [], pieces: [{ piece: 'hatch' }] } }],
          pieces: [{ piece: 'arch' }],
          lights: [held],
          dressing: {
            glows: [{ ...held, source: 'moss', mount: 'none', carriedBy: null }],
            shafts: [{ ...held, source: 'moon' }],
            cobwebs: [{ piece: 'web' }],
            pyres: [{ light: { ...held, source: 'heap' }, piece: { piece: 'logs' } }],
            burnables: [[{ kind: 'keg' }], [{ kind: 'sack' }, { kind: 'tub' }]],
          },
        },
      },
      dungeons: { mine: { id: 'mine', atmosphere: 'fair', drops: [] } },
    };

    expect(referenceProblems(broken)).toEqual([
      "templates/nook.json: names 'arch', which pieces/ does not have",
      "templates/nook.json: names 'hatch', which pieces/ does not have",
      "templates/nook.json: names 'web', which pieces/ does not have",
      "templates/nook.json: names 'logs', which pieces/ does not have",
      "templates/nook.json: names 'keg', which burnables/ does not have",
      "templates/nook.json: names 'sack', which burnables/ does not have",
      "templates/nook.json: names 'tub', which burnables/ does not have",
      "templates/nook.json: names 'candle', which light-sources/ does not have",
      "templates/nook.json: names 'moss', which light-sources/ does not have",
      "templates/nook.json: names 'moon', which light-sources/ does not have",
      "templates/nook.json: names 'heap', which light-sources/ does not have",
      'templates/nook.json: light 0 is carried by spawn 0, which the template does not have',
      'templates/nook.json: shaft 0 is carried by spawn 0, which the template does not have',
      'templates/nook.json: pyre 0 is carried by spawn 0, which the template does not have',
      "dungeons/mine.json: names 'fair', which atmospheres/ does not have",
    ]);
  });

  it('would be caught starting a run with what is not there, or with more than he can hold', () => {
    const broken: Content = {
      items: { pebble: { id: 'pebble', slot: 'potion', most: 2 } },
      levels: {
        gentle: { id: 'gentle', carries: ['pebble', 'pebble', 'pebble', 'feather'] },
      },
    };

    expect(referenceProblems(broken)).toEqual([
      "levels/gentle.json: names 'feather', which items/ does not have",
      'levels/gentle.json: carries 3 of the slot potion, of which he can hold 2',
    ]);
  });

  it('would be caught with a weapon that names a skill that there is not', () => {
    const broken: Content = {
      items: {
        club: { id: 'club', wield: { skills: [{ for: 'slap', skill: 'thump' }] } },
      },
    };

    expect(referenceProblems(broken)).toEqual([
      "items/club.json: names 'slap', which skills/ does not have",
      "items/club.json: names 'thump', which skills/ does not have",
    ]);
  });

  it('would be caught held by nobody or by the player, or dropped by what is not there', () => {
    const spawn = (control: string) => ({ character: 'cat', personality: 'shy', control });
    const row = (character: string) => ({ character, items: ['pebble'] });
    const broken: Content = {
      characters: { cat: { id: 'cat', supplies: { ammunition: [] }, skills: [] } },
      personalities: { shy: { id: 'shy' } },
      atmospheres: { fair: { id: 'fair' } },
      dungeons: {
        mine: {
          id: 'mine',
          atmosphere: 'fair',
          drops: [row('rat'), row('cat'), row('cat')],
          bearers: { characters: ['cat', 'bat'] },
        },
      },
      rooms: {
        cellar: {
          id: 'cellar',
          atmosphere: 'fair',
          pieces: [],
          lights: [],
          spawns: [spawn('player'), spawn('brain')],
          finds: [{ heldBy: null }, { heldBy: 1 }, { heldBy: 0 }, { heldBy: 2 }],
          burnables: [],
          webs: [],
        },
      },
    };

    expect(referenceProblems(broken)).toEqual([
      "dungeons/mine.json: names 'bat', which characters/ does not have",
      "dungeons/mine.json: names 'rat', which characters/ does not have",
      "dungeons/mine.json: names 'pebble', which items/ does not have",
      "dungeons/mine.json: names 'pebble', which items/ does not have",
      "dungeons/mine.json: names 'pebble', which items/ does not have",
      "dungeons/mine.json: has two rows of drops for 'cat'",
      'rooms/cellar.json: find 2 is held by spawn 0, the player’s',
      'rooms/cellar.json: find 3 is held by spawn 2, which the room does not have',
    ]);
  });

  it('would be caught without a look, and with one that does not fit', () => {
    const broken: Content = {
      characters: {
        cat: { id: 'cat', skills: [] },
        rat: { id: 'rat', skills: ['bite', 'claw'] },
      },
      items: {
        fang: { id: 'fang', wield: { skills: [{ for: 'bite', skill: 'gnaw' }] } },
        horn: { id: 'horn', wield: { skills: [{ for: 'gore', skill: 'toss' }] } },
      },
      looks: {
        dog: { id: 'dog', strikes: [] },
        rat: { id: 'rat', strikes: [{ skill: 'bite' }, { skill: 'sting' }, { skill: 'bite' }] },
      },
    };

    expect(lookProblems(broken)).toEqual([
      'characters/cat.json: has no look',
      "looks/rat.json: has no clip for 'claw'",
      "looks/rat.json: has no clip for 'gnaw'",
      "looks/rat.json: 'sting' is not its skill",
      "looks/rat.json: has two clips for 'bite'",
      'looks/dog.json: is of no character',
    ]);
  });

  it('would be caught hanging a web over nothing, over a light that is no use, or two over one', () => {
    const light = (source: string, lit: boolean, carriedBy: number | null) => ({
      source,
      lit,
      mount: carriedBy === null ? 'none' : 'hand',
      towards: null,
      carriedBy,
    });
    const web = (over: 'treasure' | 'light', thing: number) => ({ over, thing });
    const broken: Content = {
      'light-sources': {
        lamp: { id: 'lamp', castsShadows: true, shape: { kind: 'point' }, kindle: {} },
        shine: { id: 'shine', castsShadows: true, shape: { kind: 'point' }, kindle: null },
      },
      rooms: {
        cellar: {
          id: 'cellar',
          atmosphere: 'dim',
          pieces: [],
          lights: [
            light('lamp', false, null),
            light('lamp', true, null),
            light('lamp', false, 0),
            light('shine', false, null),
          ],
          spawns: [{ character: 'cat', personality: 'shy' }],
          treasures: [{}],
          finds: [],
          burnables: [],
          webs: [
            web('treasure', 0),
            web('light', 0),
            web('treasure', 1),
            web('light', 4),
            web('light', 1),
            web('light', 2),
            web('light', 3),
            web('treasure', 0),
          ],
        },
      },
      characters: { cat: { id: 'cat', skills: [], supplies: { ammunition: [] } } },
      personalities: { shy: { id: 'shy' } },
      atmospheres: { dim: { id: 'dim' } },
    };

    expect(referenceProblems(broken)).toEqual([
      'rooms/cellar.json: web 2 hangs over treasure 1, which there is not',
      'rooms/cellar.json: web 3 hangs over light 4, which there is not',
      'rooms/cellar.json: web 4 hangs over a lit light',
      'rooms/cellar.json: web 5 hangs over a carried light',
      'rooms/cellar.json: web 6 hangs over a light that cannot be kindled',
      'rooms/cellar.json: web 7 hangs over treasure 0, which has one',
    ]);
  });

  it('would be caught burning a thing wrongly', () => {
    const burnable = (piece: string, source: string) => ({ piece, light: { source, above: 0.5 } });
    const fire = { castsShadows: true, shape: { kind: 'point' }, putOut: null, kindle: null };
    const broken: Content = {
      'light-sources': {
        flames: { id: 'flames', ...fire, burns: { radius: 1, effect: 'sore' } },
        lamp: { id: 'lamp', ...fire, burns: null },
      },
      effects: { sore: { id: 'sore' } },
      pieces: { keg: { id: 'keg' } },
      burnables: {
        keg: { id: 'keg', ...burnable('keg', 'flames') },
        cold: { id: 'cold', ...burnable('keg', 'lamp') },
        gone: { id: 'gone', ...burnable('crate', 'embers') },
      },
      rooms: {
        cellar: {
          id: 'cellar',
          atmosphere: 'dim',
          pieces: [],
          lights: [],
          spawns: [],
          finds: [],
          burnables: [{ kind: 'keg' }, { kind: 'sack' }],
          webs: [],
        },
      },
      atmospheres: { dim: { id: 'dim' } },
    };

    expect(referenceProblems(broken).toSorted()).toEqual([
      "burnables/cold.json: its light 'lamp' has to burn and cast shadows, and be put out by nobody",
      "burnables/gone.json: names 'crate', which pieces/ does not have",
      "burnables/gone.json: names 'embers', which light-sources/ does not have",
      "rooms/cellar.json: names 'sack', which burnables/ does not have",
    ]);
  });

  it('would be caught spilling what there is not, or standing what a flask spills', () => {
    const broken: Content = {
      items: {
        jug: { id: 'jug', throw: { spills: 'oil' } },
        gourd: { id: 'gourd', throw: { spills: 'tar' } },
      },
      'light-sources': {},
      pieces: { puddle: { id: 'puddle' } },
      burnables: { oil: { id: 'oil', piece: 'puddle', light: { source: 'none', above: 1 } } },
      templates: {
        nook: {
          id: 'nook',
          sockets: [],
          pieces: [],
          lights: [],
          dressing: {
            cobwebs: [],
            pyres: [],
            glows: [],
            shafts: [],
            burnables: [[{ kind: 'oil' }]],
          },
        },
      },
      rooms: {
        cellar: {
          id: 'cellar',
          atmosphere: 'dim',
          pieces: [],
          lights: [],
          spawns: [],
          finds: [],
          burnables: [{ kind: 'oil' }],
          webs: [],
        },
      },
      atmospheres: { dim: { id: 'dim' } },
    };

    expect(referenceProblems(broken).toSorted()).toEqual([
      "burnables/oil.json: names 'none', which light-sources/ does not have",
      "items/gourd.json: names 'tar', which burnables/ does not have",
      "rooms/cellar.json: stands a thing of the kind 'oil', which only a flask spills",
      "templates/nook.json: its piles stand a thing of the kind 'oil', which only a flask spills",
    ]);
  });

  it('would be caught holding or pointing a light wrongly', () => {
    const position = { x: 1, y: 2, z: 3 };
    const light = (source: string, mount: string, towards: unknown, carriedBy: number | null) => ({
      source,
      mount,
      towards,
      carriedBy,
      position,
    });
    const cone = (inner: number, outer: number) => ({ shape: { kind: 'cone', inner, outer } });
    const broken: Content = {
      'light-sources': {
        lamp: { id: 'lamp', castsShadows: true, shape: { kind: 'point' } },
        glow: { id: 'glow', castsShadows: false, shape: { kind: 'point' } },
        beam: { id: 'beam', castsShadows: true, ...cone(5, 9) },
        flat: { id: 'flat', ...cone(9, 9) },
      },
      rooms: {
        cellar: {
          id: 'cellar',
          atmosphere: 'dim',
          pieces: [],
          lights: [
            light('lamp', 'hand', null, null),
            light('lamp', 'stand', null, 0),
            light('lamp', 'hand', null, 1),
            light('beam', 'none', null, null),
            light('lamp', 'none', { x: 0, y: 0, z: 0 }, null),
            light('beam', 'none', position, null),
            light('beam', 'hand', { x: 0, y: 0, z: 0 }, 0),
            light('glow', 'hand', null, 0),
          ],
          spawns: [{ character: 'cat', personality: 'shy' }],
          finds: [],
          burnables: [],
          webs: [],
        },
      },
      characters: { cat: { id: 'cat', skills: [], supplies: { ammunition: [] } } },
      personalities: { shy: { id: 'shy' } },
      atmospheres: { dim: { id: 'dim' } },
    };

    expect(referenceProblems(broken)).toEqual([
      'light-sources/flat.json: its inner angle is not under its outer',
      'rooms/cellar.json: light 0 is carried exactly when its mount is the hand',
      'rooms/cellar.json: light 1 is carried exactly when its mount is the hand',
      'rooms/cellar.json: light 2 is carried by spawn 1, which the room does not have',
      'rooms/cellar.json: light 3 is a cone and points nowhere',
      'rooms/cellar.json: light 4 is not a cone and has a point to aim at',
      'rooms/cellar.json: light 5 points at itself',
      'rooms/cellar.json: light 6 is a cone, which cannot be carried',
      'rooms/cellar.json: light 7 is carried and casts no shadow, so it would shine through walls',
    ]);
  });
});
