import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { CLASSES, DEFAULT_CLASS } from '../src/classes';
import { DEFAULT_LEVEL, LEVEL_NAMES } from '../src/level';
import { OPTION_KEYS, readOptions } from '../src/options';
import { gpuComplaint } from '../src/page/gpu';
import { practiceAddress, showsTitle, startAddress, titleAddress } from '../src/page/start';
import { version } from '../src/page/version';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('the keys of an address', () => {
  it('are all that readOptions reads, and no more', () => {
    const reads = [
      vi.spyOn(URLSearchParams.prototype, 'get'),
      vi.spyOn(URLSearchParams.prototype, 'getAll'),
      vi.spyOn(URLSearchParams.prototype, 'has'),
    ];

    // Some keys are read only beside another, so each is named once.
    for (const query of ['', ...OPTION_KEYS.map((key) => `?${key}=1`)]) readOptions(query);

    const read = new Set(reads.flatMap((spy) => spy.mock.calls.map(([key]) => key)));
    expect([...read].sort()).toEqual([...OPTION_KEYS].sort());
  });
});

describe('showsTitle', () => {
  it.each(['', '?', '?utm=1', '?utm=1&ref=a', '?Dungeon=1'])('shows it at "%s"', (query) => {
    expect(showsTitle(query)).toBe(true);
  });

  it.each(OPTION_KEYS)('does not where the address names %s, whatever it says', (key) => {
    expect(showsTitle(`?${key}=`)).toBe(false);
    expect(showsTitle(`?utm=1&${key}=nonsense`)).toBe(false);
  });

  // The kinds of address that the browser tests open: each must give the game at once.
  it.each([
    'width=160&height=90',
    'width=160&height=90&paused=1&seed=1',
    'room=torch-room&width=640&height=360&paused=1',
    'room=duel&bench=1&width=320&height=180',
    'fight=three-skirmishers&bench=1&crowd=8&width=320&height=180',
    'class=rogue&room=practice&width=640&height=360&atlas=2048&off=soft&seed=1',
    'dungeon=1&width=640&height=360&atlas=2048&off=soft&seed=4',
    'shot=dungeon-exit&width=640&height=360&atlas=2048&off=soft',
  ])('does not at ?%s', (query) => {
    expect(showsTitle(`?${query}`)).toBe(false);
  });
});

describe('a start from the title', () => {
  const drawn = (): number => 123;

  it('opens a drawn dungeon where none is typed', () => {
    expect(startAddress('', 'rogue', drawn)).toBe('?dungeon=123&class=rogue');
    expect(startAddress('  ', 'warrior', drawn)).toBe('?dungeon=123&class=warrior');
  });

  it.each([
    ['0', 0],
    ['7', 7],
    [' 42 ', 42],
    ['007', 7],
    ['4294967295', 4_294_967_295],
  ])('opens the dungeon "%s" as %d', (typed, dungeon) => {
    const address = startAddress(typed, 'hunter', drawn) ?? '';

    expect(address).toBe(`?dungeon=${String(dungeon)}&class=hunter`);
    expect(readOptions(address)).toMatchObject({ dungeon, playerClass: 'hunter' });
  });

  it.each(['-1', '+5', '1.5', '1e3', '0x10', '1 2', 'seven', '4294967296', '3&room=duel', '%31'])(
    'does not start on "%s"',
    (typed) => {
      expect(startAddress(typed, 'warrior', drawn)).toBeNull();
    },
  );

  it('names the level only where it is not Normal', () => {
    expect(startAddress('7', 'rogue', drawn, 'normal')).toBe('?dungeon=7&class=rogue');
    for (const level of ['easy', 'hard'] as const) {
      const address = startAddress('7', 'rogue', drawn, level) ?? '';

      expect(address).toBe(`?dungeon=7&class=rogue&level=${level}`);
      expect(readOptions(address)).toMatchObject({ dungeon: 7, playerClass: 'rogue', level });
    }
  });

  it('goes to practise in its room, as the class chosen', () => {
    const address = practiceAddress('rogue');

    expect(address).toBe('?room=practice&class=rogue');
    expect(readOptions(address)).toMatchObject({ room: 'practice', playerClass: 'rogue' });
  });

  it('is left for the bare address', () => {
    expect(titleAddress({ origin: 'http://localhost:5180', pathname: '/' })).toBe(
      'http://localhost:5180/',
    );
    // A path that begins with two strokes is no other host.
    expect(titleAddress({ origin: 'https://a.example', pathname: '//mastema/' })).toBe(
      'https://a.example//mastema/',
    );
  });
});

describe('the classes of the title', () => {
  const page = readFileSync(resolve(import.meta.dirname, '../index.html'), 'utf8');
  const radios = [...page.matchAll(/type="radio" name="class" value="([^"]*)"([^>]*)>/g)];

  it('are those that there are', () => {
    expect(radios.map(([, value]) => value)).toEqual(Object.keys(CLASSES));
  });

  it('have the default chosen first', () => {
    const chosen = radios.filter(([, , rest]) => rest?.includes('checked'));
    expect(chosen.map(([, value]) => value)).toEqual([DEFAULT_CLASS]);
  });
});

describe('the levels of the title', () => {
  const page = readFileSync(resolve(import.meta.dirname, '../index.html'), 'utf8');
  const radios = [...page.matchAll(/<input[^>]*name="level"[^>]*>/g)].map(([tag]) => ({
    value: /value="([^"]*)"/.exec(tag)?.[1] ?? '',
    checked: /\schecked\b/.test(tag),
  }));

  it('are those that there are, in their order', () => {
    expect(radios.map(({ value }) => value)).toEqual([...LEVEL_NAMES]);
  });

  it('have Normal chosen', () => {
    const chosen = radios.filter(({ checked }) => checked);
    expect(chosen.map(({ value }) => value)).toEqual([DEFAULT_LEVEL]);
  });

  it('each have a line that says what they do', () => {
    for (const { value } of radios) {
      expect(page, value).toMatch(new RegExp(`<p id="level-${value}">[^<]+</p>`));
    }
  });
});

describe('the check for WebGPU', () => {
  const needs = /WebGPU.*Chrome or Edge.*macOS or Windows.*mouse|mouse.*Chrome or Edge/;

  it('says what is needed where the browser has no WebGPU', async () => {
    expect(await gpuComplaint(undefined)).toMatch(needs);
  });

  it('says it where there is no adapter, or asking for one fails', async () => {
    expect(await gpuComplaint({ requestAdapter: () => Promise.resolve(null) })).toMatch(needs);
    const failing = { requestAdapter: () => Promise.reject(new Error('no')) };
    expect(await gpuComplaint(failing)).toMatch(needs);
  });

  it('says nothing where there is one, and makes no device of it', async () => {
    const requestDevice = vi.fn();
    const gpu = { requestAdapter: () => Promise.resolve({ requestDevice }) };

    expect(await gpuComplaint(gpu)).toBeNull();
    expect(requestDevice).not.toHaveBeenCalled();
  });
});

describe('the version', () => {
  it('is what the build was given', () => {
    vi.stubEnv('VITE_MASTEMA_VERSION', 'v0.1.0');
    expect(version()).toBe('v0.1.0');
  });

  it('is a development build without one', () => {
    vi.stubEnv('VITE_MASTEMA_VERSION', '');
    expect(version()).toBe('development build');
  });
});
