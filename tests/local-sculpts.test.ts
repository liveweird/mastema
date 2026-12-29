import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it } from 'vitest';

import { localCharacters, localRegister } from '../apps/game/dev/sculpts';
import { entry, LOOKS } from '../apps/game/src/content';
import { paintedLook } from '../apps/game/src/render/characters/painted-look';

const dev = { command: 'serve', mode: 'development' } as const;
const privateBuild = { command: 'build', mode: 'sculpt' } as const;
const production = { command: 'build', mode: 'production' } as const;

const warrior = 'warrior';
const skirmisher = 'goblin-skirmisher';
const published = [
  '| characters/goblin-skirmisher.glb | Public goblin |',
  '| characters/knight.glb | Original knight |',
].join('\n');
const warriorRow = '| characters/warrior.glb | tools/assets/local/warrior.glb | Painted Warrior |';
const skirmisherRow =
  '| characters/goblin-skirmisher.glb | tools/assets/local/goblin-skirmisher.glb | Sculpted goblin |';
const sculpted = [skirmisherRow, warriorRow, '| characters/knight.glb | Original knight |'].join(
  '\n',
);

it('selects supplied sculpts independently and keeps both out of release builds', () => {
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
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('wears the painted gear without the generated knight parts', () => {
  const standardWarrior = entry(LOOKS, 'warrior');
  const hunter = entry(LOOKS, 'hunter');
  expect(standardWarrior.model).toBe(hunter.model);
  expect(standardWarrior.attached.length).toBeGreaterThan(0);
  expect(paintedLook(hunter, true)).toBe(hunter);
  expect(paintedLook(standardWarrior, false)).toBe(standardWarrior);
  expect(paintedLook(standardWarrior, true)).toEqual({
    ...standardWarrior,
    attached: [],
    weapon: { ...standardWarrior.weapon, shapes: [] },
    second: { ...standardWarrior.second, shapes: [] },
    shield: { ...standardWarrior.shield, shapes: [] },
  });
});
