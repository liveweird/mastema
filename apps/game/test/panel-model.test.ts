import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';

import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CONTENT, entry, PIECES, ROOMS } from '../src/content';
import {
  createPanelModel,
  type ContentFile,
  type Field,
  type NumberField,
  type Section,
} from '../src/debug/model';
import { SCHEMAS } from '../src/debug/schemas';
import { createDuel } from '../src/duel';
import { boxesOf } from '../src/world/pieces';

/** A model of a copy of the content, so that no test changes what another reads. */
function model() {
  const content = structuredClone(CONTENT);
  const felt: string[] = [];
  const sections = createPanelModel({
    content,
    schemas: SCHEMAS,
    atOnce: (kind) => felt.push(kind),
  });
  return { content, sections, felt };
}

function fileOf(sections: readonly Section[], path: string): ContentFile {
  const found = sections.flatMap(({ files }) => files).find((file) => file.path === path);
  if (!found) throw new Error(`There is no ${path}`);
  return found;
}

function numberAt(fields: readonly Field[], ...labels: string[]): NumberField {
  const [label, ...rest] = labels;
  const found = fields.find((field) => field.label === label);
  if (found?.kind === 'group') return numberAt(found.fields, ...rest);
  if (!found || rest.length > 0) throw new Error(`There is no number at ${labels.join('.')}`);
  return found;
}

const numbersIn = (value: unknown): number => {
  if (typeof value === 'number') return 1;
  if (typeof value !== 'object' || value === null) return 0;
  return Object.values(value).reduce<number>((sum, inner) => sum + numbersIn(inner), 0);
};

const fieldsIn = (fields: readonly Field[]): number =>
  fields.reduce((sum, field) => sum + (field.kind === 'group' ? fieldsIn(field.fields) : 1), 0);

describe('the folders of the panel', () => {
  it('are the content tables, each with its files', async () => {
    const { sections } = model();
    const folders = await readdir(resolve(import.meta.dirname, '../../../content'), {
      withFileTypes: true,
    });

    expect(sections.map(({ kind }) => kind)).toEqual(
      folders.filter((entry) => entry.isDirectory()).map(({ name }) => name),
    );
    for (const { kind, files } of sections) {
      const names = await readdir(resolve(import.meta.dirname, '../../../content', kind));
      expect(files.map(({ path }) => path).sort()).toEqual(
        names.map((name) => `${kind}/${name}`).sort(),
      );
    }
  });

  it('list every number of every content file', () => {
    const { sections, content } = model();

    for (const { kind, files } of sections) {
      for (const file of files) {
        const table = content[kind] as Record<string, unknown>;
        expect([file.path, fieldsIn(file.fields)]).toEqual([
          file.path,
          numbersIn(table[file.name]),
        ]);
      }
    }
  });
});

describe('a number of the panel', () => {
  it('takes its bounds and its help from the schema', () => {
    const windup = numberAt(fileOf(model().sections, 'skills/cleave.json').fields, 'windup');

    expect(windup).toMatchObject({
      min: 0.05,
      max: 5,
      step: 0.01,
      help: 'How long before it can hit, in seconds.',
    });
    expect(windup.read()).toBe(0.4);
  });

  it('takes them through a reference, a choice of shapes and a list', () => {
    const { sections } = model();

    expect(numberAt(fileOf(sections, 'skills/cleave.json').fields, 'aim', 'arc')).toMatchObject({
      min: 1,
      max: 360,
      help: 'The whole angle of the area, in degrees.',
    });
    expect(
      numberAt(fileOf(sections, 'feel/standard.json').fields, 'flash', 'colour', '1'),
    ).toMatchObject({ min: 0, max: 1 });
    expect(numberAt(fileOf(sections, 'rooms/duel.json').fields, 'spawns', '1', 'facing').max).toBe(
      360,
    );
  });

  it('is pulled in when it lies beyond its bounds', () => {
    const windup = numberAt(fileOf(model().sections, 'skills/cleave.json').fields, 'windup');

    windup.write(100);
    expect(windup.read()).toBe(5);
    windup.write(-1);
    expect(windup.read()).toBe(0.05);
  });

  it('keeps what it has when it is given no number', () => {
    const windup = numberAt(fileOf(model().sections, 'skills/cleave.json').fields, 'windup');

    windup.write(Number.NaN);
    windup.write(Number.POSITIVE_INFINITY);

    expect(windup.read()).toBe(0.4);
  });

  it('is whole where the schema asks for a whole number', () => {
    const voices = numberAt(
      fileOf(model().sections, 'feel/standard.json').fields,
      'sound',
      'voices',
    );

    voices.write(3.6);

    expect(voices).toMatchObject({ step: 1 });
    expect(voices.read()).toBe(4);
  });

  it('loses the dust of binary fractions', () => {
    const windup = numberAt(fileOf(model().sections, 'skills/cleave.json').fields, 'windup');

    windup.write(0.1 + 0.2);

    expect(windup.read()).toBe(0.3);
  });

  it('can be typed as finely as it is written', () => {
    const { sections } = model();
    const gate = fileOf(sections, 'pieces/gate.json').fields;

    expect(numberAt(gate, 'boxes', '3', 'centre', 'x').step).toBe(0.0001);
    expect(numberAt(fileOf(sections, 'skills/cleave.json').fields, 'damage').step).toBe(1);
  });
});

const room = entry(ROOMS, 'duel');
const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));

describe('when a number applies', () => {
  it('is at once for a feel number, and the panel says so', () => {
    const { content, sections, felt } = model();
    const offset = numberAt(fileOf(sections, 'feel/standard.json').fields, 'shake', 'maxOffset');

    offset.write(1);

    expect(entry(content.feel, 'standard').shake.maxOffset).toBe(1);
    expect(felt).toEqual(['feel']);
    expect(sections.find(({ kind }) => kind === 'feel')?.when).toBe('now');
  });

  it('is at the next restart for a number of the fight, which holds its own copy', () => {
    // The tables themselves, for the duel reads them.
    const sections = createPanelModel({ content: CONTENT, schemas: SCHEMAS });
    const windup = numberAt(fileOf(sections, 'skills/cleave.json').fields, 'windup');
    const duel = createDuel({ room, seed: 1, world });
    const running = () => duel.sim.characters[0]?.skills[0]?.windup;

    windup.write(0.9);
    const before = running();
    duel.restart();

    expect(before).toBe(0.4);
    expect(running()).toBe(0.9);
    expect(sections.find(({ kind }) => kind === 'skills')?.when).toBe('restart');
    windup.write(0.4);
  });

  it('is at once for a number of an atmosphere, a tint among them', () => {
    const { content, sections, felt } = model();
    const plain = fileOf(sections, 'atmospheres/plain.json').fields;

    numberAt(plain, 'exposure').write(2);
    numberAt(plain, 'fog', 'tint', '1').write(0.5);

    expect(entry(content.atmospheres, 'plain').exposure).toBe(2);
    expect(entry(content.atmospheres, 'plain').fog.tint).toEqual([1, 0.5, 1]);
    expect(felt).toEqual(['atmospheres', 'atmospheres']);
    expect(sections.find(({ kind }) => kind === 'atmospheres')?.when).toBe('now');
  });

  it('is at once for a camera', () => {
    const { content, sections, felt } = model();

    numberAt(fileOf(sections, 'cameras/standard.json').fields, 'eye', 'y').write(20);

    expect(entry(content.cameras, 'standard').eye.y).toBe(20);
    expect(felt).toEqual(['cameras']);
  });

  it('is after a save and a reload for the look of a room', () => {
    const { content, sections, felt } = model();
    const normal = numberAt(fileOf(sections, 'materials/dressed.json').fields, 'normal');
    const before = structuredClone(entry(content.materials, 'dressed'));

    normal.write(1);

    expect(normal.read()).toBe(1);
    expect(entry(content.materials, 'dressed')).toEqual(before);
    expect(felt).toEqual([]);
    expect(sections.filter(({ when }) => when === 'reload').map(({ kind }) => kind)).toEqual([
      'burnables',
      'dungeons',
      'fights',
      'looks',
      'materials',
      'pieces',
      'rooms',
      'templates',
    ]);
  });
});

describe('what there is to save', () => {
  it('is each file that differs from what was saved, as a whole', () => {
    const { sections } = model();
    const cleave = fileOf(sections, 'skills/cleave.json');
    const windup = numberAt(cleave.fields, 'windup');
    expect(cleave.changed()).toBe(false);

    windup.write(0.6);
    const body = cleave.body();

    expect(cleave.changed()).toBe(true);
    expect(JSON.parse(body)).toEqual({ ...entry(CONTENT.skills, 'cleave'), windup: 0.6 });

    cleave.saved(body);
    expect(cleave.changed()).toBe(false);
    windup.write(0.4);
    expect(cleave.changed()).toBe(true);
  });
});
