// The model browser: who it shows, its address, and the room and lights that it shows them in.
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { lightLevelAt, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, LIGHT_SOURCES, PIECES, ROOMS } from '../src/content';
import { createDuel } from '../src/duel';
import { readModels, writeModels } from '../src/models/address';
import { MODELS, modelNamed } from '../src/models/catalogue';
import { DEFAULT_LAMP, type Lamp, LAMP, lampSource, PRESETS } from '../src/models/lighting';
import { adaptOf, stageOf } from '../src/models/stage';
import { readOptions } from '../src/options';
import { modelsAddress, showsTitle } from '../src/page/start';
import { boxesOf } from '../src/world/pieces';

const content = resolve(import.meta.dirname, '../../../content');

const FIGURES = MODELS.filter((model) => model.kind === 'figure');

const lamp: Lamp = { round: 90, height: 2.5, colour: 'ff8000', percent: 150 };

/** The room `models` with this figure and these lights, as a run. */
function show(model: string, light: string, lit: Lamp | null = null) {
  const room = stageOf(modelNamed(model));
  return createDuel({
    room,
    seed: 1,
    world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    adapt: adaptOf(modelNamed(model), { light, lamp: lit, clip: 'idle' }),
  });
}

describe('the catalogue', () => {
  it('has every character of content once, before all else', () => {
    const files = readdirSync(resolve(content, 'characters')).map((file) =>
      file.replace(/\.json$/, ''),
    );

    expect(FIGURES.map(({ id }) => id).sort()).toEqual(files.sort());
    expect(MODELS.slice(0, files.length)).toEqual(FIGURES);
  });

  it('gives each its character, its look and a name', () => {
    for (const { id, name, character, look, own } of FIGURES) {
      expect(character).toBe(entry(CHARACTERS, id));
      expect(look.id).toBe(id);
      expect(name).not.toBe('');
      expect(own, id).toBe(character.side === 'adventurers');
    }
    expect(modelNamed('orc-brute').name).toBe('Orc brute');
  });

  it('gives the first for a name that it does not have', () => {
    for (const name of ['', 'dragon', 'constructor', null]) {
      expect(modelNamed(name)).toBe(MODELS[0]);
    }
    expect(MODELS[0]?.id).toBe('warrior');
  });
});

describe('the address of the model browser', () => {
  it('is the title’s "Models": the first model, and not the title', () => {
    expect(modelsAddress()).toBe('?models=warrior');
    expect(showsTitle('?models=warrior')).toBe(false);
  });

  it('shows the model, the torch, no lamp and it standing, where it names only that', () => {
    expect(readModels('?models=orc-brute')).toEqual({
      model: 'orc-brute',
      light: 'torch',
      lamp: null,
      clip: 'idle',
    });
  });

  it('is read by the options of a page, which have none without `models`', () => {
    expect(readOptions('?models=rogue&light=gloom').models).toEqual(
      readModels('?models=rogue&light=gloom'),
    );
    expect(readOptions('?room=duel&light=gloom&clip=walk').models).toBeNull();
  });

  it.each([
    { model: 'orc-brute', light: 'brazier', lamp: null, clip: 'brute-slam' },
    { model: 'hunter', light: 'daylight', lamp, clip: 'crippling-bolt' },
    { model: 'warrior', light: 'gloom', lamp: DEFAULT_LAMP, clip: 'sunder' },
  ])('comes back as it was written: $model, $light, $clip', (state) => {
    expect(readModels(writeModels('', state))).toEqual(state);
  });

  it('keeps every other key as it is written', () => {
    const state = readModels('?models=warrior');

    const written = new URLSearchParams(
      writeModels('?models=rogue&width=640&paused=1&off=soft&lamp=1,1,ffffff,100', state),
    );

    expect(Object.fromEntries(written)).toEqual({
      models: 'warrior',
      light: 'torch',
      clip: 'idle',
      width: '640',
      paused: '1',
      off: 'soft',
    });
  });

  it('falls back to the first model and its first light', () => {
    expect(readModels('?models=dragon&light=sun')).toEqual({
      model: 'warrior',
      light: 'torch',
      lamp: null,
      clip: 'idle',
    });
  });

  it.each([
    '',
    '1,2,ffffff',
    '1,2,ffffff,100,1',
    'x,2,ffffff,100',
    '1,,ffffff,100',
    '1,2,fff,100',
    '1,2,#ffffff,100',
    '1,2,ffffff,1e3',
    `${'9'.repeat(400)},2,ffffff,100`,
  ])('has no lamp for lamp="%s"', (written) => {
    expect(readModels(`?models=warrior&lamp=${encodeURIComponent(written)}`).lamp).toBeNull();
  });

  it('keeps the lamp within what it can do', () => {
    expect(readModels('?models=warrior&lamp=-90,99,00FF00,1').lamp).toEqual({
      round: 270,
      height: LAMP.height.most,
      colour: '00ff00',
      percent: LAMP.percent.least,
    });
    expect(readModels('?models=warrior&lamp=720,0,00ff00,9999').lamp).toMatchObject({
      round: 0,
      height: LAMP.height.least,
      percent: LAMP.percent.most,
    });
  });
});

describe('the stage', () => {
  it('is the room `models` with the figure alone in its middle, and no brain', () => {
    const room = stageOf(modelNamed('orc-warrior'));

    expect(room).toEqual({ ...entry(ROOMS, 'models'), spawns: room.spawns });
    expect(room.spawns).toMatchObject([
      { character: 'orc-warrior', control: 'player', position: { x: 0, y: 0, z: 0 } },
    ]);
    expect(entry(ROOMS, 'models').spawns).toEqual([]);
  });

  it('has each light where the presets take it to be', () => {
    const sources = entry(ROOMS, 'models').lights.map(({ source }) => source);

    expect(sources).toEqual([
      'torch',
      'brazier',
      'torch',
      'fungus',
      'daylight',
      'lamp',
      'daylight',
    ]);
    expect(PRESETS.map(({ id, lit }) => [id, lit.map((at) => sources[at])])).toEqual([
      ['torch', ['torch']],
      ['brazier', ['brazier']],
      ['gloom', ['torch', 'fungus']],
      // The second from behind, for a figure that is turned.
      ['daylight', ['daylight', 'daylight']],
    ]);
    expect(sources[LAMP.at]).toBe('lamp');
  });

  it('has at most 7 lights that cast, so that each has its shadow', () => {
    const casters = entry(ROOMS, 'models').lights.filter(
      ({ source }) => entry(LIGHT_SOURCES, source).castsShadows,
    );

    expect(casters.length).toBeLessThanOrEqual(7);
  });

  it('leaves fog, vignette and grading out of plain daylight, and nothing of the others', () => {
    expect(PRESETS.map(({ off }) => off)).toEqual([[], [], [], ['fog', 'vignette', 'grading']]);
  });

  it.each(FIGURES.flatMap(({ id }) => PRESETS.map((preset) => [id, preset.id] as const)))(
    'builds a run of %s under %s, with the lights of that preset lit',
    (model, light) => {
      const { sim } = show(model, light);
      const preset = PRESETS.find(({ id }) => id === light);

      expect(sim.characters.map(({ stats }) => stats.id)).toEqual([model]);
      expect(sim.lights.map(({ lit }) => lit)).toEqual(
        sim.lights.map((_, at) => preset?.lit.includes(at) === true),
      );
    },
  );

  // Else the stand of an unlit torch or a dead brazier would stand about the figure.
  it.each(PRESETS.map(({ id }) => id))(
    'leaves nothing standing under %s but what lights it: the rest is under the floor',
    (light) => {
      const { sim } = show('warrior', light);

      for (const { lit, position } of sim.lights) expect(position.y < 0).toBe(!lit);
    },
  );

  /** The least and the most that the light at the middle of a Warrior is over ten seconds. */
  function levels(light: string, lit: Lamp | null = null): { least: number; most: number } {
    const { sim } = show('warrior', light, lit);
    const middle = { x: 0, y: 0.9, z: 0 };
    const all: number[] = [];
    for (let tick = 0; tick < 600; tick++) {
      all.push(lightLevelAt(sim, middle));
      step(sim);
    }
    return { least: Math.min(...all), most: Math.max(...all) };
  }

  it('has light on the figure under each preset, and less in the gloom than by the torch', () => {
    for (const { id } of PRESETS) expect(levels(id).least, id).toBeGreaterThan(0);
    expect(levels('gloom').most).toBeLessThan(levels('torch').least);
  });

  it('adds the lamp to whatever preset there is', () => {
    expect(levels('gloom', DEFAULT_LAMP).least).toBeGreaterThan(levels('gloom').most);
  });

  it('puts the lamp round the figure, at its height, with its colour and brightness', () => {
    const before = show('warrior', 'torch', { ...DEFAULT_LAMP, round: 0, height: 3 });
    const beside = show('warrior', 'torch', lamp);
    const at = (duel: typeof before) => duel.sim.lights[LAMP.at];
    const spawn = stageOf(modelNamed('warrior')).spawns[0];
    const facing = ((spawn?.facing ?? 0) * Math.PI) / 180;

    // At 0 it is before the figure.
    expect(at(before)?.position.x).toBeCloseTo(Math.cos(facing) * LAMP.far, 9);
    expect(at(before)?.position.z).toBeCloseTo(Math.sin(facing) * LAMP.far, 9);
    expect(at(before)?.position.y).toBe(3);
    expect(at(beside)?.position.y).toBe(2.5);
    expect(at(beside)?.lit).toBe(true);
    expect(at(beside)?.source).toMatchObject({
      colour: [1, 128 / 255, 0],
      brightness: entry(LIGHT_SOURCES, 'lamp').brightness * 1.5,
    });
  });

  // The picture divides by how bright a colour looks (render/lights.ts).
  it.each([
    ['000000', [1, 1, 1]],
    ['000040', [0, 0, 1]],
    ['804000', [1, 0.5, 0]],
  ])('takes the colour %s at its full value, and never black', (colour, expected) => {
    const source = lampSource({ ...DEFAULT_LAMP, colour });

    for (const [index, value] of source.colour.entries()) {
      expect(value).toBeCloseTo(expected[index] ?? 0, 2);
    }
  });
});
