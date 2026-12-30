import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it } from 'vitest';

import { localCharacters, localRegister, sculptModels } from '../apps/game/dev/sculpts';
import { entry, LOOKS } from '../apps/game/src/content';
import { paintedLook } from '../apps/game/src/render/characters/painted-look';

const dev = { command: 'serve', mode: 'development' } as const;
const privateBuild = { command: 'build', mode: 'sculpt' } as const;
const production = { command: 'build', mode: 'production' } as const;

const warrior = 'warrior';
const rogue = 'rogue';
const hunter = 'hunter';
const skirmisher = 'goblin-skirmisher';
const published = [
  '| characters/goblin-skirmisher.glb | Public goblin |',
  '| characters/knight.glb | Original knight |',
].join('\n');
const warriorRow = '| characters/warrior.glb | tools/assets/local/warrior.glb | Painted Warrior |';
const rogueRow = '| characters/rogue.glb | tools/assets/local/rogue.glb | Painted Rogue |';
const hunterRow = '| characters/hunter.glb | tools/assets/local/hunter.glb | Painted Hunter |';
const skirmisherRow =
  '| characters/goblin-skirmisher.glb | tools/assets/local/goblin-skirmisher.glb | Sculpted goblin |';
const sculpted = [skirmisherRow, warriorRow, '| characters/knight.glb | Original knight |'].join(
  '\n',
);

it('selects supplied sculpts independently and keeps them out of release builds', () => {
  const root = mkdtempSync(join(tmpdir(), 'sculpts-'));
  const dir = join(root, 'tools/assets/local');
  const runtime = join(dir, 'runtime/characters');
  try {
    expect(localCharacters(root, dev)).toBeUndefined();
    expect(localCharacters(root, production)).toBeUndefined();
    expect(localCharacters(root, { ...dev, isPreview: true })).toBeUndefined();
    expect(() => localCharacters(root, privateBuild)).toThrow('make assets');

    mkdirSync(runtime, { recursive: true });
    writeFileSync(join(dir, `${warrior}.glb`), 'source');
    expect(() => localCharacters(root, dev)).toThrow('warrior');
    writeFileSync(join(runtime, `${warrior}.glb`), 'runtime');
    expect(() => localCharacters(root, dev)).toThrow('make assets');
    writeFileSync(join(runtime, '../LICENSES.md'), sculpted);

    const onlyWarrior = localCharacters(root, privateBuild);
    expect(onlyWarrior?.models).toEqual({ warrior: join(runtime, `${warrior}.glb`) });
    expect(localCharacters(root, dev)).toEqual(onlyWarrior);
    expect(localRegister(published, onlyWarrior)).toBe(published + '\n' + warriorRow);

    writeFileSync(join(dir, `${skirmisher}.glb`), 'source');
    writeFileSync(join(runtime, `${skirmisher}.glb`), 'runtime');
    const both = localCharacters(root, dev);
    expect(both?.models).toEqual({
      [warrior]: join(runtime, `${warrior}.glb`),
      [skirmisher]: join(runtime, `${skirmisher}.glb`),
    });
    expect(localRegister(published, both)).toBe(
      [skirmisherRow, '| characters/knight.glb | Original knight |', warriorRow].join('\n'),
    );
    expect(localCharacters(root, production)).toBeUndefined();

    rmSync(join(dir, `${warrior}.glb`));
    const onlySkirmisher = localCharacters(root, dev);
    expect(onlySkirmisher?.models).toEqual({ [skirmisher]: join(runtime, `${skirmisher}.glb`) });
    expect(localRegister(published, onlySkirmisher)).toBe(
      [skirmisherRow, '| characters/knight.glb | Original knight |'].join('\n'),
    );

    // The old runtime GLB remains on disk when the private register is rebuilt without it.
    writeFileSync(join(runtime, '../LICENSES.md'), skirmisherRow);
    writeFileSync(join(dir, `${warrior}.glb`), 'restored source');
    expect(() => localCharacters(root, dev)).toThrow(
      'The local warrior needs a run of make assets',
    );
    expect(localCharacters(root, production)).toBeUndefined();
    rmSync(join(dir, `${warrior}.glb`));

    // The release row for the skirmisher cannot serve as its private register entry.
    writeFileSync(join(runtime, '../LICENSES.md'), published);
    expect(() => localCharacters(root, privateBuild)).toThrow(
      'The local goblin-skirmisher needs a run of make assets',
    );
    rmSync(join(dir, `${skirmisher}.glb`));
    expect(localCharacters(root, dev)).toBeUndefined();

    writeFileSync(join(dir, `${rogue}.glb`), 'source');
    expect(() => localCharacters(root, dev)).toThrow('The local rogue needs a run of make assets');
    writeFileSync(join(runtime, `${rogue}.glb`), 'runtime');
    writeFileSync(join(runtime, '../LICENSES.md'), rogueRow);
    const onlyRogue = localCharacters(root, dev);
    expect(onlyRogue?.models).toEqual({ rogue: join(runtime, `${rogue}.glb`) });
    expect(localCharacters(root, privateBuild)).toEqual(onlyRogue);
    expect(localRegister(published, onlyRogue)).toBe(published + '\n' + rogueRow);
    expect(localCharacters(root, production)).toBeUndefined();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('serves the painted Hunter beside other local characters and keeps it out of release builds', () => {
  const root = mkdtempSync(join(tmpdir(), 'sculpts-'));
  const dir = join(root, 'tools/assets/local');
  const runtime = join(dir, 'runtime/characters');
  try {
    mkdirSync(runtime, { recursive: true });
    writeFileSync(join(dir, `${hunter}.glb`), 'source');
    expect(() => localCharacters(root, dev)).toThrow('The local hunter needs a run of make assets');
    const file = join(runtime, `${hunter}.glb`);
    writeFileSync(file, 'runtime');
    writeFileSync(join(dir, `${warrior}.glb`), 'source');
    writeFileSync(join(runtime, `${warrior}.glb`), 'runtime');
    writeFileSync(join(runtime, '../LICENSES.md'), [hunterRow, warriorRow].join('\n'));

    const local = localCharacters(root, dev);
    expect(local?.models).toEqual({ hunter: file, warrior: join(runtime, `${warrior}.glb`) });
    expect(localCharacters(root, privateBuild)).toEqual(local);
    const credits = localRegister(published, local).split('\n');
    expect(credits).toContain(hunterRow);
    expect(credits).toContain(warriorRow);
    expect(localCharacters(root, production)).toBeUndefined();
    expect(localCharacters(root, { ...dev, isPreview: true })).toBeUndefined();

    const url = join(root, 'apps/game/src/render/characters/hunter-url.ts');
    const serve = sculptModels(root, local).load;
    const release = sculptModels(root, localCharacters(root, production)).load;
    expect(serve).toBeTypeOf('function');
    expect(release).toBeTypeOf('function');
    if (typeof serve !== 'function' || typeof release !== 'function')
      throw new Error('Expected the Vite sculpt URL hook');
    expect(Reflect.apply(serve, undefined, [url])).toBe(
      `export { default } from ${JSON.stringify(file + '?url')};`,
    );
    expect(Reflect.apply(release, undefined, [url])).toBeUndefined();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('uses the Hunter’s fitted knife and bow with the existing crossbow and torch sling', () => {
  const standardHunter = entry(LOOKS, 'hunter');
  const painted = paintedLook(standardHunter, true);
  expect(standardHunter.attached.length).toBeGreaterThan(0);
  expect(paintedLook(standardHunter, false)).toBe(standardHunter);
  expect(painted).toEqual({
    ...standardHunter,
    attached: [],
    gear: ['Hunter_StringTop', 'Hunter_StringBottom'],
    weapon: { ...standardHunter.weapon, shapes: [], size: 1 },
    shield: { ...standardHunter.shield, shapes: [], size: 1 },
  });
  expect(painted.second).toBe(standardHunter.second);
});

it('serves the painted archer independently of the Rogue and omits it from release builds', () => {
  const root = mkdtempSync(join(tmpdir(), 'sculpts-'));
  const dir = join(root, 'tools/assets/local');
  const runtime = join(dir, 'runtime/characters');
  const id = 'goblin-archer';
  const file = join(runtime, `${id}.glb`);
  const row = `| characters/${id}.glb | tools/assets/local/${id}.glb | Painted Archer |`;
  try {
    mkdirSync(runtime, { recursive: true });
    writeFileSync(join(dir, `${id}.glb`), 'source');
    writeFileSync(file, 'runtime');
    expect(() => localCharacters(root, dev)).toThrow(
      'The local goblin-archer needs a run of make assets',
    );
    writeFileSync(join(runtime, '../LICENSES.md'), row);

    const local = localCharacters(root, dev);
    expect(local?.models).toEqual({ [id]: file });
    expect(localCharacters(root, privateBuild)).toEqual(local);
    expect(localCharacters(root, production)).toBeUndefined();
    expect(localRegister(published, local)).toBe(`${published}\n${row}`);

    const renderer = join(root, 'apps/game/src/render/characters');
    const url = join(renderer, 'archer-url.ts');
    const serve = sculptModels(root, local).load;
    const release = sculptModels(root, localCharacters(root, production)).load;
    if (typeof serve !== 'function' || typeof release !== 'function')
      throw new Error('Expected the Vite sculpt URL hook');
    expect(Reflect.apply(serve, undefined, [url])).toBe(
      `export { default } from ${JSON.stringify(file + '?url')};`,
    );
    expect(Reflect.apply(serve, undefined, [join(renderer, 'rogue-url.ts')])).toBeUndefined();
    expect(Reflect.apply(release, undefined, [url])).toBeUndefined();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('uses the painted archer’s equipment and eyes with its existing motions', () => {
  const stock = entry(LOOKS, 'goblin-archer');
  const archer = paintedLook(stock, true);
  expect(paintedLook(stock, false)).toBe(stock);
  expect(archer.model).toBe(stock.model);
  expect(archer.clips).toBe(stock.clips);
  expect(archer.strikes).toBe(stock.strikes);
  expect(archer.attached).toEqual([]);
  expect(archer.eyes?.colour).toEqual(stock.eyes?.colour);
  expect(archer.gear).toEqual(['Archer_StringTop', 'Archer_StringBottom']);
  expect(archer.shield).toMatchObject({ node: 'Archer_Bow', shapes: [], model: stock.model });
  expect(archer.weapon).toMatchObject({
    node: 'Knife',
    shapes: [],
    only: { for: ['goblin-stab'], both: false, stowed: { bone: 'hips' } },
  });
});

it('serves both painted orcs independently of their shared Barbarian model', () => {
  const root = mkdtempSync(join(tmpdir(), 'sculpts-'));
  const dir = join(root, 'tools/assets/local');
  const runtime = join(dir, 'runtime/characters');
  const brute = 'orc-brute';
  const warrior = 'orc-warrior';
  const bruteFile = join(runtime, `${brute}.glb`);
  const warriorFile = join(runtime, `${warrior}.glb`);
  const bruteRow = `| characters/${brute}.glb | tools/assets/local/${brute}.glb | Painted Orc Brute |`;
  const warriorRow = `| characters/${warrior}.glb | tools/assets/local/${warrior}.glb | Painted Orc Warrior |`;
  const register = join(runtime, '../LICENSES.md');
  const renderer = join(root, 'apps/game/src/render/characters');
  const bruteUrl = join(renderer, 'brute-url.ts');
  const warriorUrl = join(renderer, 'orc-warrior-url.ts');
  try {
    mkdirSync(runtime, { recursive: true });
    writeFileSync(join(dir, `${brute}.glb`), 'source');
    writeFileSync(bruteFile, 'runtime');
    expect(() => localCharacters(root, dev)).toThrow(
      'The local orc-brute needs a run of make assets',
    );
    writeFileSync(register, bruteRow);
    const onlyBrute = localCharacters(root, dev);
    expect(onlyBrute?.models).toEqual({ [brute]: bruteFile });
    expect(localRegister(published, onlyBrute)).toBe(`${published}\n${bruteRow}`);
    const onlyBruteHook = sculptModels(root, onlyBrute).load;
    if (typeof onlyBruteHook !== 'function') throw new Error('Expected the Vite sculpt URL hook');
    expect(Reflect.apply(onlyBruteHook, undefined, [warriorUrl])).toBeUndefined();

    writeFileSync(join(dir, `${warrior}.glb`), 'source');
    writeFileSync(warriorFile, 'runtime');
    expect(() => localCharacters(root, dev)).toThrow(
      'The local orc-warrior needs a run of make assets',
    );
    writeFileSync(register, `${bruteRow}\n${warriorRow}`);
    const local = localCharacters(root, dev);
    expect(local?.models).toEqual({ [brute]: bruteFile, [warrior]: warriorFile });
    expect(localCharacters(root, privateBuild)).toEqual(local);
    expect(localCharacters(root, production)).toBeUndefined();
    const credits = localRegister(published, local).split('\n');
    expect(credits).toContain(bruteRow);
    expect(credits).toContain(warriorRow);

    const serve = sculptModels(root, local).load;
    const release = sculptModels(root, localCharacters(root, production)).load;
    if (typeof serve !== 'function' || typeof release !== 'function')
      throw new Error('Expected the Vite sculpt URL hook');
    for (const [url, file] of [
      [bruteUrl, bruteFile],
      [warriorUrl, warriorFile],
    ] as const) {
      expect(Reflect.apply(serve, undefined, [url])).toBe(
        `export { default } from ${JSON.stringify(file + '?url')};`,
      );
      expect(Reflect.apply(release, undefined, [url])).toBeUndefined();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('keeps the Orc Warrior’s motions and fits its painted equipment', () => {
  const stock = entry(LOOKS, 'orc-warrior');
  const brute = entry(LOOKS, 'orc-brute');
  const painted = paintedLook(stock, true);
  expect(paintedLook(stock, false)).toBe(stock);
  expect(brute.model).toBe(stock.model);
  expect(stock.attached.length).toBeGreaterThan(0);
  expect(stock.weapon.shapes.length).toBeGreaterThan(0);
  expect(stock.shield?.shapes.length).toBeGreaterThan(0);
  expect(painted).toEqual({
    ...stock,
    attached: [],
    // They lie on another head, and glint as they did.
    eyes: { ...stock.eyes, apart: 0.26, up: 0.31, ahead: 0.43, size: 0.07 },
    without: [],
    weapon: { ...stock.weapon, shapes: [], size: 1, brightness: 1 },
    shield: { ...stock.shield, shapes: [], size: 1, brightness: 1 },
  });
});

it('retains the Orc Brute’s motions and equips the fitted greataxe on its existing node', () => {
  const stock = entry(LOOKS, 'orc-brute');
  const painted = paintedLook(stock, true);
  expect(paintedLook(stock, false)).toBe(stock);
  expect(stock.attached.length).toBeGreaterThan(0);
  expect(stock.weapon.shapes.length).toBeGreaterThan(0);
  expect(painted.clips).toBe(stock.clips);
  expect(painted.strikes).toBe(stock.strikes);
  expect(painted).toEqual({
    ...stock,
    attached: [],
    // They lie on another head, and glint as they did.
    eyes: { ...stock.eyes, apart: 0.2, up: 0.3, ahead: 0.66, size: 0.09 },
    without: [],
    weapon: { ...stock.weapon, node: '2H_Axe', shapes: [], size: 1, brightness: 1 },
    second: null,
    shield: null,
  });
});

it('wears both fitted Rogue daggers at their authored size and keeps the offhand torch sling', () => {
  const standardRogue = entry(LOOKS, 'rogue');
  expect(standardRogue.weapon.shapes.length).toBeGreaterThan(0);
  expect(standardRogue.shield?.shapes.length).toBeGreaterThan(0);
  expect(standardRogue.torch?.shield?.bone).toBe('chest');
  expect(paintedLook(standardRogue, false)).toBe(standardRogue);
  expect(paintedLook(standardRogue, true)).toEqual({
    ...standardRogue,
    weapon: { ...standardRogue.weapon, shapes: [], size: 1 },
    shield: { ...standardRogue.shield, shapes: [], size: 1 },
  });
});

it('wears the painted gear without the generated knight parts', () => {
  const standardWarrior = entry(LOOKS, 'warrior');
  const hunter = entry(LOOKS, 'hunter');
  expect(standardWarrior.model).toBe(hunter.model);
  expect(standardWarrior.attached.length).toBeGreaterThan(0);
  expect(paintedLook(hunter, false)).toBe(hunter);
  expect(paintedLook(standardWarrior, false)).toBe(standardWarrior);
  expect(paintedLook(standardWarrior, true)).toEqual({
    ...standardWarrior,
    attached: [],
    weapon: { ...standardWarrior.weapon, shapes: [] },
    second: { ...standardWarrior.second, shapes: [] },
    shield: { ...standardWarrior.shield, shapes: [] },
  });
});
