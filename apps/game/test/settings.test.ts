import { isDeepStrictEqual } from 'node:util';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';
import type { Settings } from '@mastema/contracts';
import schema from '../../../contracts/schemas/settings.schema.json';
import {
  DEFAULT_SETTINGS,
  createPageSettings,
  readSettings,
  writeSettings,
} from '../src/store/settings';
import { createStore } from '../src/store/store';
import { fakeStorage } from './fake-storage';

const follows = new Ajv({ strict: true }).compile(schema);

/** What the game does with an empty store. */
const TODAY: Settings = {
  loudness: 100,
  resolution: null,
  quality: 'high',
  shake: 100,
  zoom: 100,
  readout: false,
};

/** No default stands in it, so that a field that falls back shows. */
const OTHER: Settings = {
  loudness: 40,
  resolution: { width: 1280, height: 720 },
  quality: 'low',
  shake: 0,
  zoom: 60,
  readout: true,
};

/** The settings that a store gives whose text for them is `text`. */
const from = (text: string): Settings =>
  readSettings(createStore(() => fakeStorage({ 'mastema.settings': text })));

const GOOD: readonly (readonly [string, unknown])[] = [
  ['the defaults', TODAY],
  ['others', OTHER],
  ['the least of each', { ...OTHER, loudness: 0, zoom: 10, resolution: { width: 1, height: 1 } }],
  [
    'the most of each',
    { ...OTHER, loudness: 100, shake: 100, zoom: 200, resolution: { width: 8192, height: 8192 } },
  ],
  ['medium quality', { ...OTHER, quality: 'medium' }],
  ['a chosen key', { ...OTHER, keys: { dodge: 'KeyX' } }],
  ['a swap', { ...OTHER, keys: { interact: 'KeyG', drop: 'KeyF', 'skill-1': 'Mouse1' } }],
];

/**
 * Stored keys that the schema does not allow. A key that two acts have, or that leaves an act without
 * one, no schema can say: `bindings.test.ts` holds the game to it.
 */
const BROKEN_KEYS: readonly unknown[] = [
  7,
  [],
  null,
  {},
  { jump: 'KeyX' },
  { dodge: 7 },
  { dodge: 'Escape' },
  { dodge: 'F5' },
  { dodge: 'ControlLeft' },
  { dodge: 'ShiftRight' },
  { pause: 'Mouse1' },
  { mute: 'Mouse1' },
];

/** A broken value of one field. All the others are good ones. */
const BROKEN: readonly (readonly [keyof Settings, unknown])[] = [
  ['loudness', -1],
  ['loudness', 101],
  ['loudness', 50.5],
  ['loudness', '50'],
  ['loudness', null],
  ['zoom', 9],
  ['zoom', 201],
  ['zoom', 99.5],
  ['shake', -1],
  ['shake', 101],
  ['shake', 0.5],
  ['shake', true],
  ['quality', 'ultra'],
  ['quality', 'High'],
  ['quality', 2],
  ['quality', null],
  ['readout', 0],
  ['readout', 'false'],
  ['readout', null],
  ['resolution', 'auto'],
  ['resolution', 1080],
  ['resolution', []],
  ['resolution', {}],
  ['resolution', { width: 1280 }],
  ['resolution', { width: 0, height: 720 }],
  ['resolution', { width: 1280, height: 8193 }],
  ['resolution', { width: 1280.5, height: 720 }],
  ['resolution', { width: '1280', height: 720 }],
];

describe('the settings', () => {
  it('are what the game does today where nothing is stored', () => {
    expect(readSettings(createStore(() => fakeStorage()))).toEqual(TODAY);
    expect(DEFAULT_SETTINGS).toEqual(TODAY);
  });

  it.each(['', 'nothing', '{', 'null', '7', '"low"', 'true', '[]', '[{"loudness":40}]'])(
    'are the defaults for a stored text of "%s"',
    (text) => {
      expect(from(text)).toEqual(TODAY);
    },
  );

  it('are the defaults where the store throws', () => {
    const store = createStore(() => {
      throw new Error('refused');
    });

    expect(readSettings(store)).toEqual(TODAY);
    expect(writeSettings(store, OTHER)).toBe(false);
  });

  it('read back what was written', () => {
    const storage = fakeStorage();
    const store = createStore(() => storage);

    expect(writeSettings(store, OTHER)).toBe(true);
    expect(readSettings(store)).toEqual(OTHER);
    expect([...storage.items.keys()]).toEqual(['mastema.settings']);
  });

  it.each(BROKEN)('lose only %s for one of %j', (field, value) => {
    const text = JSON.stringify({ ...OTHER, [field]: value });

    expect(from(text)).toEqual({ ...OTHER, [field]: TODAY[field] });
  });

  // Settings of an older version must survive a field that is new.
  it.each(Object.keys(TODAY) as (keyof Settings)[])(
    'keep the others where %s is missing',
    (key) => {
      const older = Object.fromEntries(Object.entries(OTHER).filter(([name]) => name !== key));

      expect(from(JSON.stringify(older))).toEqual({ ...OTHER, [key]: TODAY[key] });
    },
  );

  it('drop what they do not know', () => {
    const text = JSON.stringify({
      ...OTHER,
      music: 50,
      resolution: { width: 1280, height: 720, refresh: 60 },
    });

    expect(from(text)).toStrictEqual(OTHER);
  });

  // A number too large for a double is read from JSON as infinity.
  it('take no number without an end', () => {
    expect(from('{"loudness":1e999,"shake":40}')).toEqual({ ...TODAY, shake: 40 });
  });

  // Settings of an older version have no keys, and only what differs from the table is stored.
  it('hold keys only where one is chosen', () => {
    expect(from(JSON.stringify(TODAY))).not.toHaveProperty('keys');
    expect(from(JSON.stringify({ ...OTHER, keys: { dodge: 'Tab' } }))).toStrictEqual(OTHER);
    const chosen = { ...OTHER, keys: { dodge: 'KeyX' } };
    expect(from(JSON.stringify(chosen))).toStrictEqual(chosen);
  });

  it('cannot have their defaults changed by whoever read them', () => {
    const read = readSettings(createStore(() => fakeStorage()));
    read.loudness = 3;

    expect(DEFAULT_SETTINGS.loudness).toBe(100);
  });
});

describe('the settings as a page holds them', () => {
  it('stores a change at once, over what is stored by then', () => {
    const storage = fakeStorage();
    const store = createStore(() => storage);
    const page = createPageSettings(store);

    expect(page.change({ loudness: 40 })).toBe(true);
    // As another page of the game would.
    writeSettings(store, { ...readSettings(store), shake: 20 });
    expect(page.change({ quality: 'low' })).toBe(true);

    const kept = { ...TODAY, loudness: 40, shake: 20, quality: 'low' };
    expect(readSettings(store)).toEqual(kept);
    expect(page.read()).toEqual(kept);
  });

  it('stores no keys once they are all the defaults again', () => {
    const storage = fakeStorage();
    const page = createPageSettings(createStore(() => storage));

    page.change({ keys: { dodge: 'KeyX' } });
    expect(page.read().keys).toEqual({ dodge: 'KeyX' });
    page.change({ keys: {} });

    expect(page.read()).toStrictEqual(TODAY);
    expect(storage.items.get('mastema.settings')).not.toContain('keys');
  });

  it('keeps what the store refuses, until the page is closed', () => {
    const page = createPageSettings(
      createStore(() => {
        throw new Error('refused');
      }),
    );

    expect(page.change({ loudness: 40 })).toBe(false);
    expect(page.change({ shake: 20 })).toBe(false);

    expect(page.read()).toEqual({ ...TODAY, loudness: 40, shake: 20 });
  });
});

// The game has a guard of its own, with no validator in the bundle. A text that follows the schema
// comes through it as it is, and no other does.
describe('the guard of the settings and their schema', () => {
  const missing = Object.keys(TODAY).map((key) => {
    const rest = Object.fromEntries(Object.entries(OTHER).filter(([name]) => name !== key));
    return [`no ${key}`, rest] as const;
  });
  const fixtures: readonly (readonly [string, unknown])[] = [
    ...GOOD,
    ...BROKEN.map(
      ([field, value]) =>
        [`${field} ${JSON.stringify(value)}`, { ...OTHER, [field]: value }] as const,
    ),
    ...missing,
    ...BROKEN_KEYS.map((keys) => [`keys ${JSON.stringify(keys)}`, { ...OTHER, keys }] as const),
    ['a key more', { ...OTHER, music: 50 }],
    ['a third side', { ...OTHER, resolution: { width: 1, height: 1, depth: 1 } }],
    ['nothing in it', {}],
    ['a list', [OTHER]],
    ['nothing', null],
  ];

  it.each(GOOD)('takes %s', (_what, fixture) => {
    expect(follows(fixture)).toBe(true);
  });

  it.each(fixtures)('agree on %s', (_what, fixture) => {
    const read = from(JSON.stringify(fixture));

    expect(isDeepStrictEqual(read, fixture)).toBe(follows(fixture));
    expect(follows(read)).toBe(true);
  });
});
