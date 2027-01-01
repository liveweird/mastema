import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { Ajv } from 'ajv';
import { afterEach, describe, expect, it } from 'vitest';

// Each folder of content/ and the schema that every file in it follows.
import SCHEMA_OF from '../schema-of.json';

const contracts = resolve(import.meta.dirname, '..');
const content = resolve(contracts, '../content');

const ajv = new Ajv({ strict: true, allErrors: true });

/** The schemas of no folder of content/: what the game stores in the browser, or writes to a file. */
const STORED = ['export', 'record', 'save', 'settings'];
const EVERY_SCHEMA = [...Object.values(SCHEMA_OF), ...STORED];

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8'));
}

const schemas = new Map(
  await Promise.all(
    EVERY_SCHEMA.map(async (name) => {
      const schema = await readJson(join(contracts, 'schemas', `${name}.schema.json`));
      return [name, schema as object] as const;
    }),
  ),
);

const validators = new Map(
  Object.entries(SCHEMA_OF).map(([folder, name]) => [folder, ajv.compile(schemas.get(name) ?? {})]),
);

/** Dot files, such as the .DS_Store that macOS leaves behind, are not content. */
async function entries(folder: string) {
  const all = await readdir(folder, { withFileTypes: true });
  return all.filter((entry) => !entry.name.startsWith('.'));
}

/** What stands beside the folders of content: the workspace's manifest and the rules for agents. */
const BESIDE_CONTENT: ReadonlySet<string> = new Set(['package.json', 'CLAUDE.md']);

/** Every way the content under `root` breaks its contracts, one message each. */
async function contentProblems(root: string): Promise<string[]> {
  const problems: string[] = [];
  const found = await entries(root);

  // Git drops an empty folder, so a mapped folder that is missing counts as empty.
  for (const folder of validators.keys()) {
    if (!found.some((entry) => entry.name === folder)) {
      problems.push(`${folder}/: missing or empty folder`);
    }
  }

  for (const entry of found) {
    if (BESIDE_CONTENT.has(entry.name)) continue;
    const validate = validators.get(entry.name);
    if (!entry.isDirectory() || !validate) {
      problems.push(`${entry.name}: not a folder that has a schema, see SCHEMA_OF`);
      continue;
    }

    const files = await entries(join(root, entry.name));
    if (files.length === 0) problems.push(`${entry.name}/: missing or empty folder`);

    for (const file of files) {
      const name = `${entry.name}/${file.name}`;
      if (!file.isFile() || !file.name.endsWith('.json')) {
        problems.push(`${name}: only JSON files belong here`);
      } else if (!validate(await readJson(join(root, name)))) {
        for (const { instancePath, message, params } of validate.errors ?? []) {
          problems.push(`${name}${instancePath}: ${message ?? ''} ${JSON.stringify(params)}`);
        }
      }
    }
  }
  return problems;
}

/** Every part of a schema that is an object, with where it is. */
function* parts(value: unknown, path: string): Generator<[string, Record<string, unknown>]> {
  if (typeof value !== 'object' || value === null) return;
  if (!Array.isArray(value)) yield [path, value as Record<string, unknown>];
  for (const [key, inner] of Object.entries(value)) yield* parts(inner, `${path}/${key}`);
}

/**
 * The keys that what is stored may leave out, where each is in its schema. One that it gained later
 * means what was before where it is left out, or what was stored then could no longer be read.
 */
const MAY_BE_LEFT_OUT: ReadonlyMap<string, readonly string[]> = new Map([
  ['export #/definitions/savedRun', ['worth']],
  ['record #/definitions/run', ['level', 'worth']],
  ['save #', ['level']],
  ['settings #', ['keys']],
]);

/**
 * Where a schema leaves something open: an object that takes other keys or lets one be left out, a
 * number without both its bounds, or a property that nothing describes.
 */
function schemaProblems(schema: unknown, name = ''): string[] {
  const problems: string[] = [];
  for (const [path, part] of parts(schema, '#')) {
    const { type, properties = {}, required, additionalProperties } = part;
    if (type === 'object' && 'properties' in part) {
      const keys = Object.keys(properties as object).sort();
      const free = MAY_BE_LEFT_OUT.get(`${name} ${path}`) ?? [];
      const needed = [...(Array.isArray(required) ? (required as string[]) : []), ...free].sort();
      if (additionalProperties !== false) problems.push(`${path}: takes other keys`);
      if (keys.join() !== needed.join()) problems.push(`${path}: not every key is required`);
      for (const [key, property] of Object.entries(properties as Record<string, object>)) {
        if (!('description' in property) && !('$ref' in property)) {
          problems.push(`${path}/properties/${key}: has no description`);
        }
      }
    }
    if (type === 'number' || type === 'integer') {
      if (typeof part['minimum'] !== 'number') problems.push(`${path}: has no minimum`);
      if (typeof part['maximum'] !== 'number') problems.push(`${path}: has no maximum`);
    }
  }
  return problems;
}

const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true })));
});

/**
 * A copy of content/ with `files` added. A path ending in `/` is a folder that is emptied; a path
 * that starts with `-` is taken away.
 */
async function contentWith(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'content-'));
  temporary.push(root);
  await cp(content, root, {
    recursive: true,
    filter: (source) => !source.includes('node_modules'),
  });
  for (const [path, text] of Object.entries(files)) {
    if (path.startsWith('-')) {
      await rm(join(root, path.slice(1)), { recursive: true });
      continue;
    }
    const target = join(root, path);
    if (path.endsWith('/')) await rm(target, { recursive: true });
    await mkdir(path.endsWith('/') ? target : dirname(target), { recursive: true });
    if (!path.endsWith('/')) await writeFile(target, text);
  }
  return root;
}

/** For each folder, the fixture that its schema rejects and every complaint about it. */
const REJECTED: [string, string[]][] = [
  [
    'burnables',
    [
      ': must NOT have additional properties {"additionalProperty":"radius"}',
      '/remains: must NOT have fewer than 1 characters {"limit":1}',
      '/remains: must be null {"type":"null"}',
      '/remains: must match exactly one schema in oneOf {"passingSchemas":null}',
      '/lasts: must be >= 0.5 {"comparison":">=","limit":0.5}',
      `/light: must have required property 'above' {"missingProperty":"above"}`,
    ],
  ],
  [
    'light-sources',
    [
      ': must NOT have additional properties {"additionalProperty":"warmth"}',
      '/brightness: must be >= 0 {"comparison":">=","limit":0}',
      '/drawnAs: must be equal to one of the allowed values {"allowedValues":["flame","shaft","fungus","rune"]}',
    ],
  ],
  [
    'characters',
    [
      ': must NOT have additional properties {"additionalProperty":"mana"}',
      `: must have required property 'hearing' {"missingProperty":"hearing"}`,
      '/radius: must be >= 0.1 {"comparison":">=","limit":0.1}',
      '/skills: must NOT have duplicate items (items ## 1 and 0 are identical) {"i":0,"j":1}',
      '/carry/height: must be >= 0 {"comparison":">=","limit":0}',
      `/supplies/ammunition/0: must have required property 'most' {"missingProperty":"most"}`,
      '/supplies/ammunition/0/kind: must NOT have fewer than 1 characters {"limit":1}',
      '/supplies/ammunition/0/count: must be >= 0 {"comparison":">=","limit":0}',
      '/fearsFire/keeps: must be >= 0 {"comparison":">=","limit":0}',
      '/fearsFire/fear: must be <= 1 {"comparison":"<=","limit":1}',
    ],
  ],
  [
    'skills',
    [
      ': must NOT have additional properties {"additionalProperty":"mana"}',
      '/timing: must be equal to one of the allowed values {"allowedValues":["instant","delayed","channelled"]}',
      '/windup: must be >= 0.05 {"comparison":">=","limit":0.05}',
    ],
  ],
  [
    'combat',
    [
      ': must NOT have additional properties {"additionalProperty":"mana"}',
      `: must have required property 'buffer' {"missingProperty":"buffer"}`,
      '/commitmentShare: must be <= 1 {"comparison":"<=","limit":1}',
    ],
  ],
  [
    'fights',
    [
      ': must NOT have additional properties {"additionalProperty":"weather"}',
      `: must have required property 'room' {"missingProperty":"room"}`,
      '/timeOut: must be >= 10 {"comparison":">=","limit":10}',
      '/spawns/0/facing: must be <= 360 {"comparison":"<=","limit":360}',
      '/torches/0: must be >= 0 {"comparison":">=","limit":0}',
    ],
  ],
  [
    'senses',
    [
      ': must NOT have additional properties {"additionalProperty":"smell"}',
      `/noise: must have required property 'fighting' {"missingProperty":"fighting"}`,
      '/searchFor: must be >= 0 {"comparison":">=","limit":0}',
    ],
  ],
  [
    'effects',
    [
      ': must NOT have additional properties {"additionalProperty":"colour"}',
      `: must have required property 'stacks' {"missingProperty":"stacks"}`,
      '/multiplies/windup: must be >= 0.1 {"comparison":">=","limit":0.1}',
    ],
  ],
  [
    'ammunition',
    [
      ': must NOT have additional properties {"additionalProperty":"feathers"}',
      '/speed: must be >= 1 {"comparison":">=","limit":1}',
      '/harm: must be equal to one of the allowed values {"allowedValues":["slash","pierce","blunt"]}',
      `/survives: must have required property 'stone' {"missingProperty":"stone"}`,
      '/survives/body: must be <= 1 {"comparison":"<=","limit":1}',
    ],
  ],
  [
    'groups',
    [
      ': must NOT have additional properties {"additionalProperty":"morale"}',
      `: must have required property 'clearOfAllies' {"missingProperty":"clearOfAllies"}`,
      '/near: must be >= 0 {"comparison":">=","limit":0}',
      '/fear/alone: must be <= 1 {"comparison":"<=","limit":1}',
    ],
  ],
  [
    'items',
    [
      ': must NOT have additional properties {"additionalProperty":"tastes"}',
      '/piece: must NOT have fewer than 1 characters {"limit":1}',
      '/most: must be >= 1 {"comparison":">=","limit":1}',
      `/drink: must have required property 'heals' {"missingProperty":"heals"}`,
      `/drink: must have required property 'gives' {"missingProperty":"gives"}`,
      '/slot: must be equal to one of the allowed values {"allowedValues":["potion","elixir","weapon","oil"]}',
      '/drink/seconds: must be >= 0.05 {"comparison":">=","limit":0.05}',
      '/drink: must be null {"type":"null"}',
      '/drink: must match exactly one schema in oneOf {"passingSchemas":null}',
      '/wield/seconds: must be >= 0.05 {"comparison":">=","limit":0.05}',
      `/wield/skills/0: must have required property 'skill' {"missingProperty":"skill"}`,
      '/wield/skills/0/for: must NOT have fewer than 1 characters {"limit":1}',
      '/wield: must be null {"type":"null"}',
      '/wield: must match exactly one schema in oneOf {"passingSchemas":null}',
      '/throw/range: must be >= 1 {"comparison":">=","limit":1}',
      '/throw/spills: must NOT have fewer than 1 characters {"limit":1}',
      `/throw: must have required property 'noise' {"missingProperty":"noise"}`,
      `/throw: must have required property 'seconds' {"missingProperty":"seconds"}`,
      '/throw: must be null {"type":"null"}',
      '/throw: must match exactly one schema in oneOf {"passingSchemas":null}',
    ],
  ],
  [
    'levels',
    [
      ': must NOT have additional properties {"additionalProperty":"morale"}',
      `: must have required property 'lapses' {"missingProperty":"lapses"}`,
      '/id: must be equal to one of the allowed values {"allowedValues":["easy","normal","hard"]}',
      '/health: must be >= 0.1 {"comparison":">=","limit":0.1}',
      '/reaction: must be <= 10 {"comparison":"<=","limit":10}',
    ],
  ],
  // A personality is one of two shapes, so the validator complains about both.
  [
    'personalities',
    [
      ...[
        'weights',
        'reaction',
        'decideEvery',
        'randomness',
        'parryShare',
        'timingError',
        'lapses',
        'courage',
        'keepDistance',
        'roams',
        'waitsTurn',
        'emboldened',
        'flanks',
      ].map((key) => `: must have required property '${key}' {"missingProperty":"${key}"}`),
      ': must NOT have additional properties {"additionalProperty":"everySeconds"}',
      '/brain: must be equal to one of the allowed values {"allowedValues":["utility"]}',
      '/everySeconds: must be >= 0.5 {"comparison":">=","limit":0.5}',
      ': must match exactly one schema in oneOf {"passingSchemas":null}',
    ],
  ],
  [
    'rooms',
    [
      ': must NOT have additional properties {"additionalProperty":"roof"}',
      '/boxes/0/stone: must be equal to one of the allowed values {"allowedValues":["floor","wall","none"]}',
      '/atmosphere: must NOT have fewer than 1 characters {"limit":1}',
      '/pieces/0/turn: must be equal to one of the allowed values {"allowedValues":[0,90,180,270]}',
      '/spawns/1/facing: must be <= 360 {"comparison":"<=","limit":360}',
      '/lights/0/mount: must be equal to one of the allowed values {"allowedValues":["stand","wall","hand","none"]}',
      '/lights/1/carriedBy: must be >= 0 {"comparison":">=","limit":0}',
      '/lights/1/carriedBy: must be null {"type":"null"}',
      '/lights/1/carriedBy: must match exactly one schema in oneOf {"passingSchemas":null}',
      '/areas/0/size/x: must be >= 0.05 {"comparison":">=","limit":0.05}',
      '/doorways/0/between/1: must be <= 63 {"comparison":"<=","limit":63}',
      '/doorways/0/door: must be equal to one of the allowed values {"allowedValues":["none","open","shut","web"]}',
      `/treasures/0: must have required property 'worth' {"missingProperty":"worth"}`,
      '/treasures/0/position/z: must be <= 100 {"comparison":"<=","limit":100}',
      '/treasures/1/worth: must be <= 10000 {"comparison":"<=","limit":10000}',
      '/finds/0/item: must NOT have fewer than 1 characters {"limit":1}',
      '/finds/0/position/y: must be >= -100 {"comparison":">=","limit":-100}',
      '/finds/0/heldBy: must be >= 0 {"comparison":">=","limit":0}',
      '/finds/0/heldBy: must be null {"type":"null"}',
      '/finds/0/heldBy: must match exactly one schema in oneOf {"passingSchemas":null}',
    ],
  ],
  [
    'looks',
    [
      ': must NOT have additional properties {"additionalProperty":"wings"}',
      `: must have required property 'eyes' {"missingProperty":"eyes"}`,
      '/model: must be equal to one of the allowed values {"allowedValues":["knight","rogue-hooded","barbarian","goblin-skirmisher"]}',
      '/bones/0/scale: must be >= 0.1 {"comparison":">=","limit":0.1}',
      '/rests: must be >= 0 {"comparison":">=","limit":0}',
      '/attached/0/shapes/0/sides: must be >= 3 {"comparison":">=","limit":3}',
      `/attached/0/shapes/0/rings/0: must have required property 'deep' {"missingProperty":"deep"}`,
      '/torch/above: must be >= 0 {"comparison":">=","limit":0}',
      '/torch: must be null {"type":"null"}',
      '/torch: must match exactly one schema in oneOf {"passingSchemas":null}',
      '/palette/0/rough: must be <= 1 {"comparison":"<=","limit":1}',
      '/palette/0/top: must NOT have fewer than 3 items {"limit":3}',
      `/clips: must have required property 'death' {"missingProperty":"death"}`,
      `/strikes/0: must have required property 'contact' {"missingProperty":"contact"}`,
    ],
  ],
  [
    'feel',
    [
      `/events: must have required property 'ended' {"missingProperty":"ended"}`,
      '/events/hit/pause: must be >= 0 {"comparison":">=","limit":0}',
      '/view/fadeOut: must be >= 0 {"comparison":">=","limit":0}',
      `/view/ring: must have required property 'every' {"missingProperty":"every"}`,
      '/door/slide: must be >= 0 {"comparison":">=","limit":0}',
      '/aim/near: must be >= 0 {"comparison":">=","limit":0}',
    ],
  ],
  [
    'atmospheres',
    [
      ': must NOT have additional properties {"additionalProperty":"sky"}',
      `: must have required property 'vignette' {"missingProperty":"vignette"}`,
      '/toneMapping: must be equal to one of the allowed values {"allowedValues":["linear","aces","agx"]}',
      '/fog/density: must be >= 0 {"comparison":">=","limit":0}',
      '/fog/tint: must NOT have fewer than 3 items {"limit":3}',
      '/shadows/atlas: must be integer {"type":"integer"}',
    ],
  ],
  [
    'cameras',
    [
      ': must NOT have additional properties {"additionalProperty":"roll"}',
      `: must have required property 'halfLife' {"missingProperty":"halfLife"}`,
      '/fieldOfView: must be <= 90 {"comparison":"<=","limit":90}',
      '/eye/y: must be >= 1 {"comparison":">=","limit":1}',
    ],
  ],
  [
    'pieces',
    [
      `: must have required property 'fades' {"missingProperty":"fades"}`,
      '/model: must match pattern "^(pieces|props)/[a-z0-9-]+\\.glb$" {"pattern":"^(pieces|props)/[a-z0-9-]+\\\\.glb$"}',
      `/boxes/0: must have required property 'filled' {"missingProperty":"filled"}`,
      '/boxes/0: must NOT have additional properties {"additionalProperty":"stone"}',
      '/boxes/0/size/z: must be >= 0.05 {"comparison":">=","limit":0.05}',
    ],
  ],
  [
    'templates',
    [
      ': must NOT have additional properties {"additionalProperty":"weight"}',
      '/kind: must be equal to one of the allowed values {"allowedValues":["room","passage","stair"]}',
      '/roles: must NOT have duplicate items (items ## 1 and 0 are identical) {"i":0,"j":1}',
      '/cells/x: must be >= 1 {"comparison":">=","limit":1}',
      '/rise: must be <= 1 {"comparison":"<=","limit":1}',
      '/rise: must be equal to one of the allowed values {"allowedValues":[0,1]}',
      '/sockets/0/side: must be equal to one of the allowed values {"allowedValues":["+x","-x","+z","-z"]}',
      '/sockets/0/cell: must be >= 0 {"comparison":">=","limit":0}',
      `/sockets/0: must have required property 'plug' {"missingProperty":"plug"}`,
      `/sockets/0: must have required property 'doorway' {"missingProperty":"doorway"}`,
      '/boxes/0/stone: must be equal to one of the allowed values {"allowedValues":["floor","wall","none"]}',
      '/boxes/0/size/y: must be >= 0.05 {"comparison":">=","limit":0.05}',
      '/marks/0/mark: must be equal to one of the allowed values {"allowedValues":["start","exit","treasure","find","post","middle"]}',
      '/marks/0/position/x: must be <= 100 {"comparison":"<=","limit":100}',
      ...['source', 'position', 'lit', 'mount', 'towards', 'carriedBy'].map(
        (key) =>
          `/dressing/glows/0: must have required property '${key}' {"missingProperty":"${key}"}`,
      ),
      '/dressing/shafts: must be array {"type":"array"}',
      `/dressing: must have required property 'cobwebs' {"missingProperty":"cobwebs"}`,
      '/dressing/pyres/0/instead/light: must be >= 0 {"comparison":">=","limit":0}',
      `/dressing/pyres/0/instead: must have required property 'piece' {"missingProperty":"piece"}`,
      `/dressing/pyres/0: must have required property 'light' {"missingProperty":"light"}`,
      `/dressing/pyres/0: must have required property 'piece' {"missingProperty":"piece"}`,
      '/dressing/burnables: must NOT have more than 4 items {"limit":4}',
      '/dressing/burnables/0: must NOT have fewer than 1 items {"limit":1}',
      '/dressing/burnables/1: must NOT have more than 2 items {"limit":2}',
      '/dressing/burnables/1/0/kind: must NOT have fewer than 1 characters {"limit":1}',
      '/dressing/burnables/1/0/turn: must be equal to one of the allowed values {"allowedValues":[0,90,180,270]}',
      '/dressing: must NOT have additional properties {"additionalProperty":"moss"}',
    ],
  ],
  [
    'dungeons',
    [
      ': must NOT have additional properties {"additionalProperty":"seed"}',
      '/atmosphere: must NOT have fewer than 1 characters {"limit":1}',
      '/cell: must be >= 2 {"comparison":">=","limit":2}',
      '/storeys: must be integer {"type":"integer"}',
      '/mainRooms/least: must be >= 3 {"comparison":">=","limit":3}',
      `/sideRooms: must have required property 'most' {"missingProperty":"most"}`,
      '/stairs/most: must be <= 32 {"comparison":"<=","limit":32}',
      '/loops: must NOT have additional properties {"additionalProperty":"typical"}',
      '/loopCells: must be >= 1 {"comparison":">=","limit":1}',
      '/attempts: must be <= 128 {"comparison":"<=","limit":128}',
      '/doors/into: must NOT have duplicate items (items ## 2 and 0 are identical) {"i":0,"j":2}',
      '/doors/into/1: must be equal to one of the allowed values {"allowedValues":["entrance","main","side","exit","passage","stair","loop"]}',
      '/webs/perLoop: must be <= 1 {"comparison":"<=","limit":1}',
      '/webs/over: must be <= 1 {"comparison":"<=","limit":1}',
      '/fights/halls/0/0: must NOT have additional properties {"additionalProperty":"facing"}',
      '/fights/halls/0/0/character: must NOT have fewer than 1 characters {"limit":1}',
      `/fights/beforeExit/0: must have required property 'personality' {"missingProperty":"personality"}`,
      '/fights/side/0: must NOT have additional properties {"additionalProperty":"facing"}',
      '/fights/side/0/worth: must be <= 10000 {"comparison":"<=","limit":10000}',
      `/fights/side/1: must have required property 'group' {"missingProperty":"group"}`,
      `/fights/side/1: must have required property 'worth' {"missingProperty":"worth"}`,
      '/finds/0/items/0: must NOT have fewer than 1 characters {"limit":1}',
      '/finds/0/count/least: must be >= 0 {"comparison":">=","limit":0}',
      '/finds/1/items: must NOT have fewer than 1 items {"limit":1}',
      `/finds/1: must have required property 'count' {"missingProperty":"count"}`,
      '/drops/0/character: must NOT have fewer than 1 characters {"limit":1}',
      '/drops/0/chance: must be <= 1 {"comparison":"<=","limit":1}',
      '/drops/0/items/0: must NOT have fewer than 1 characters {"limit":1}',
      `/drops/1: must have required property 'character' {"missingProperty":"character"}`,
      '/drops/1/chance: must be >= 0 {"comparison":">=","limit":0}',
      '/drops/1/items: must NOT have fewer than 1 items {"limit":1}',
      '/bearers: must NOT have additional properties {"additionalProperty":"light"}',
      '/bearers/characters: must NOT have duplicate items (items ## 2 and 0 are identical) {"i":0,"j":2}',
      '/bearers/characters/0: must NOT have fewer than 1 characters {"limit":1}',
      '/bearers/characters/2: must NOT have fewer than 1 characters {"limit":1}',
      '/bearers/count/least: must be >= 0 {"comparison":">=","limit":0}',
      '/bearers/count/most: must be <= 32 {"comparison":"<=","limit":32}',
      '/dressing/glows/least: must be >= 0 {"comparison":">=","limit":0}',
      `/dressing/shafts: must have required property 'most' {"missingProperty":"most"}`,
      '/dressing/cobwebs: must be <= 1 {"comparison":"<=","limit":1}',
      '/dressing/pyres/most: must be <= 32 {"comparison":"<=","limit":32}',
      '/dressing/burnables/least: must be >= 0 {"comparison":">=","limit":0}',
      '/dressing/clear: must be >= 0 {"comparison":">=","limit":0}',
    ],
  ],
  // As a personality, a material is one of several shapes, and each of them complains.
  [
    'materials',
    [
      ...['textures', 'metres', 'tint', 'normal'].map(
        (key) => `: must have required property '${key}' {"missingProperty":"${key}"}`,
      ),
      ': must NOT have additional properties {"additionalProperty":"colour"}',
      ': must NOT have additional properties {"additionalProperty":"gloss"}',
      '/kind: must be equal to one of the allowed values {"allowedValues":["textured"]}',
      '/colour: must NOT have fewer than 3 items {"limit":3}',
      '/gloss: must be <= 1 {"comparison":"<=","limit":1}',
      `: must have required property 'atlas' {"missingProperty":"atlas"}`,
      ': must NOT have additional properties {"additionalProperty":"colour"}',
      '/kind: must be equal to one of the allowed values {"allowedValues":["atlas"]}',
      '/gloss: must be <= 1 {"comparison":"<=","limit":1}',
      ...['textured', 'plain', 'atlas'].map(
        () => `: must have required property 'metalness' {"missingProperty":"metalness"}`,
      ),
      ': must match exactly one schema in oneOf {"passingSchemas":null}',
    ],
  ],
];

describe('content', () => {
  it('follows its contracts', async () => {
    expect(await contentProblems(content)).toEqual([]);
  });

  it.each(REJECTED)('is rejected in %s, as the fixture shows', async (folder, expected) => {
    const schema = SCHEMA_OF[folder as keyof typeof SCHEMA_OF];
    const fixture = join(import.meta.dirname, `fixtures/invalid-${schema}.json`);
    const root = await contentWith({ [`${folder}/bad.json`]: await readFile(fixture, 'utf8') });

    expect((await contentProblems(root)).sort()).toEqual(
      expected.map((problem) => `${folder}/bad.json${problem}`).sort(),
    );
  });

  it('has a rejected fixture for every schema', () => {
    expect(REJECTED.map(([folder]) => folder).sort()).toEqual(Object.keys(SCHEMA_OF).sort());
  });

  // A fixture can show a list that is empty or what is wrong in its entries, not both.
  it('is rejected for a template without a socket', async () => {
    const side = await readFile(join(content, 'templates/crypt-side.json'), 'utf8');
    const shut = JSON.stringify({ ...(JSON.parse(side) as object), sockets: [] });
    const root = await contentWith({ 'templates/bad.json': shut });

    expect(await contentProblems(root)).toEqual([
      'templates/bad.json/sockets: must NOT have fewer than 1 items {"limit":1}',
    ]);
  });

  // The fixture of a skill is aimed as a cone: of a line it can show nothing.
  it('is rejected for a line that states no scatter', async () => {
    const shot = JSON.parse(await readFile(join(content, 'skills/goblin-shot.json'), 'utf8')) as {
      aim: { kind: string; length: number };
    };
    const bare = { ...shot, aim: { kind: 'line', length: shot.aim.length } };
    const root = await contentWith({ 'skills/bad.json': JSON.stringify(bare) });

    expect(await contentProblems(root)).toContain(
      `skills/bad.json/aim: must have required property 'scatter' {"missingProperty":"scatter"}`,
    );
  });

  it('cannot have a folder or a file that no schema covers', async () => {
    const root = await contentWith({ 'monsters/rat.json': '{}', 'loose.json': '{}' });

    expect((await contentProblems(root)).sort()).toEqual([
      'loose.json: not a folder that has a schema, see SCHEMA_OF',
      'monsters: not a folder that has a schema, see SCHEMA_OF',
    ]);
  });

  it('cannot have an empty or a missing folder', async () => {
    const root = await contentWith({ 'light-sources/': '', '-skills': '' });

    expect((await contentProblems(root)).sort()).toEqual([
      'light-sources/: missing or empty folder',
      'skills/: missing or empty folder',
    ]);
  });
});

describe('the schemas', () => {
  it('cover every file in schemas/', async () => {
    const files = await entries(join(contracts, 'schemas'));

    expect(files.map(({ name }) => name).sort()).toEqual(
      EVERY_SCHEMA.map((name) => `${name}.schema.json`).sort(),
    );
  });

  it.each([...schemas])('leave nothing open in %s', (name, schema) => {
    expect(schemaProblems(schema, name)).toEqual([]);
  });

  // The panel and the dev server read one schema at a time, so a fight repeats it.
  it('state a spawn the same way in a room and in a fight', () => {
    const spawnOf = (name: string) =>
      (schemas.get(name) as { definitions: { spawn: unknown } }).definitions.spawn;

    expect(spawnOf('fight')).toEqual(spawnOf('room'));
  });

  // For the same reason, a template repeats what a room is built from.
  it('state a box, a piece, a light and a thing that burns the same way in a room and in a template', () => {
    const builtFrom = (name: string) => {
      const { definitions } = schemas.get(name) as { definitions: Record<string, unknown> };
      return ['box', 'piece', 'light', 'towards', 'burnable'].map((key) => definitions[key]);
    };

    expect(builtFrom('template')).toEqual(builtFrom('room'));
    expect(builtFrom('template')).not.toContain(undefined);
  });

  it('would be caught leaving something open', () => {
    const open = {
      type: 'object',
      required: [],
      properties: { size: { type: 'number', minimum: 0 } },
    };

    expect(schemaProblems(open)).toEqual([
      '#: takes other keys',
      '#: not every key is required',
      '#/properties/size: has no description',
      '#/properties/size: has no maximum',
    ]);
  });
});
