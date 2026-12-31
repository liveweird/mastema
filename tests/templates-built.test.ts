// content/templates/ is what the template tool writes (tools/templates/): `make templates`. Nobody
// edits it by hand.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DUNGEONS, entry } from '../apps/game/src/content';
import { templateFiles } from '../tools/templates/files.mjs';
import { templateOf } from '../tools/templates/kit.mjs';

const root = resolve(import.meta.dirname, '../content/templates');
const built = await templateFiles();

describe('the templates of content/', () => {
  it('are those that the tool gives, and no other', () => {
    expect(readdirSync(root).sort()).toEqual(built.map(({ file }) => file).sort());
  });

  it.each(built)('$file is what the tool gives, to the last byte', ({ file, text }) => {
    expect(readFileSync(resolve(root, file), 'utf8')).toBe(text);
  });
});

describe('the template tool', () => {
  const passage = { id: 'a', kind: 'passage', cells: [1, 1], sockets: [] };
  const of = (more: Readonly<Record<string, unknown>>) => () =>
    templateOf({ ...passage, ...more }, entry(DUNGEONS, 'catacombs'), {});

  it('takes what it knows', () => {
    expect(of({ open: [[1, 3]], braziers: [{ x: 2, z: 2, lit: true }] })).not.toThrow();
  });

  it('gives the piles of things that burn as they are stated, and none where none is', () => {
    const piles = [
      [['barrel', 1, 2]],
      [
        ['barrel', 2.5, 1, 90, 0.75],
        ['crate', 3.5, 1, 270],
      ],
    ];
    const thing = (kind: string, x: number, y: number, z: number, turn: number) => ({
      kind,
      position: { x, y, z },
      turn,
    });

    expect(of({ piles })().dressing.burnables).toEqual([
      [thing('barrel', 1, 0, 2, 0)],
      [thing('barrel', 2.5, 0.75, 1, 90), thing('crate', 3.5, 0, 1, 270)],
    ]);
    expect(of({})().dressing.burnables).toEqual([]);
  });

  // A word that is misspelt would otherwise leave out what it was meant to say.
  it('refuses a key that it does not know, in a description and in what it lists', () => {
    expect(of({ thing: [] })).toThrow(/thing/);
    expect(of({ braziers: [{ x: 2, z: 2, lit: true, height: 1 }] })).toThrow(/height/);
    expect(of({ torches: [{ side: '-x', at: 2, lit: true }] })).toThrow(/lit/);
  });

  it('refuses a key that it does not know, in a box of its own', () => {
    const box = { from: [0, 0], to: [4, 4], top: 0.75, stone: 'wall' };

    expect(of({ boxes: [box] })).not.toThrow();
    expect(of({ boxes: [{ ...box, high: 1 }] })).toThrow(/high/);
  });

  // The walls of a stair step with its treads, so a module that is named there would be left out.
  it('refuses a stair that names a module', () => {
    const modules = [['-z', 2, 'storey-loculus']];

    expect(of({ kind: 'stair', cells: [3, 1], stair: 'x', modules })).toThrow(/stair.*modules/u);
  });

  it('refuses a module that differs where no full wall of its own stands', () => {
    expect(of({ modules: [['-x', 2, 'storey-loculus']] })).not.toThrow();
    expect(of({ modules: [['+x', 2, 'storey-loculus']] })).toThrow(/\+x 2/);
    expect(of({ modules: [['-x', 4, 'storey-loculus']] })).toThrow(/-x 4/);
  });

  it('refuses an open square where no slab would lie', () => {
    expect(of({ open: [[2, 2]] })).toThrow(/2,2/);
  });
});
