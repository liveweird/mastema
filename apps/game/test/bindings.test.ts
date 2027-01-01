// The keys of a page: the table's, with those that a player has chosen in their place
// (`src/input/bindings.ts`).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import schema from '../../../contracts/schemas/settings.schema.json';
import {
  actOf,
  ANY_PATTERN,
  bindingsOf,
  CHANGEABLE,
  KEY_PATTERN,
  keyChoicesOf,
  withKey,
} from '../src/input/bindings';
import { KEYS } from '../src/input/keys';
import { type Bindings, listenForHalt } from '../src/input/input';
import { readSettings } from '../src/store/settings';
import { createStore } from '../src/store/store';
import { fakeStorage } from './fake-storage';

const IDS = CHANGEABLE.map(({ id }) => id);

/** The codes of an act in the bindings. */
const codesOf = (bindings: ReturnType<typeof bindingsOf>, id: string): string[] =>
  Object.entries(bindings)
    .filter(([, action]) => actOf(action) === id)
    .map(([code]) => code);

/** The keys of a page whose store holds this text for the settings. */
const pageOf = (text: string) =>
  bindingsOf(readSettings(createStore(() => fakeStorage({ 'mastema.settings': text }))).keys);

/** The two Shifts are one key, and the table has a second code for the panel's. */
const keyOfCode = (code: string): string => (code === 'ShiftRight' ? 'ShiftLeft' : code);

describe('the acts that a key can be chosen for', () => {
  it('are all of the table but the panel, each once', () => {
    expect([...IDS].sort()).toEqual(
      [...new Set(Object.values(KEYS).map(actOf))].filter((id) => id !== 'panel').sort(),
    );
    expect(IDS).toContain('skill-6');
    expect(IDS).toContain('restart-new');
  });

  it('leave Escape to the halt, and the second key of the halt can be chosen', () => {
    expect(CHANGEABLE.find(({ id }) => id === 'pause')?.defaults).toEqual(['KeyP']);
  });

  it('are named by the schema, as are their codes', () => {
    const { keys } = schema.properties;

    expect(keys.propertyNames.enum).toEqual(IDS);
    expect(keys.additionalProperties.pattern).toBe(ANY_PATTERN.source);
    expect(keys.patternProperties['^(pause|mute|interface)$'].pattern).toBe(KEY_PATTERN.source);
  });
});

describe('the keys of a page with nothing stored', () => {
  it('are the table, in its order', () => {
    expect(Object.entries(bindingsOf())).toEqual(Object.entries(KEYS));
    expect(Object.entries(pageOf(''))).toEqual(Object.entries(KEYS));
  });
});

describe('a chosen key', () => {
  it('takes the place of the default', () => {
    const keys = bindingsOf({ dodge: 'KeyX' });

    expect(codesOf(keys, 'dodge')).toEqual(['KeyX']);
    expect(keys['Space']).toBeUndefined();
  });

  it('takes the place of both Shifts, and a chosen Shift is either of them', () => {
    expect(codesOf(bindingsOf({ run: 'KeyX' }), 'run')).toEqual(['KeyX']);
    expect(codesOf(bindingsOf({ dodge: 'ShiftLeft', run: 'Space' }), 'dodge')).toEqual([
      'ShiftLeft',
      'ShiftRight',
    ]);
  });

  it('for the halt stands beside Escape', () => {
    expect(codesOf(bindingsOf({ pause: 'KeyX' }), 'pause')).toEqual(['Escape', 'KeyX']);
  });
});

// The key of the weapon came after keys could be chosen: a player may have X elsewhere already.
describe('a chosen key that is the default of a later act', () => {
  it('stays with the act that it was chosen for, and the later one takes another', () => {
    const chosen = keyChoicesOf({ dodge: 'KeyX' });

    expect(chosen).toEqual({ dodge: 'KeyX' });
    expect(codesOf(bindingsOf(chosen), 'dodge')).toEqual(['KeyX']);
    expect(codesOf(bindingsOf(chosen), 'weapon')).toEqual(['KeyZ']);
    expect(codesOf(pageOf('{"keys":{"dodge":"KeyX"}}'), 'dodge')).toEqual(['KeyX']);
  });

  it('leaves it one that nothing else has', () => {
    const keys = bindingsOf(keyChoicesOf({ dodge: 'KeyX', sneak: 'KeyZ' }));

    expect(codesOf(keys, 'sneak')).toEqual(['KeyZ']);
    expect(codesOf(keys, 'weapon')).toEqual(['KeyV']);
  });

  it('goes as well for the key that hides the interface', () => {
    const keys = bindingsOf(keyChoicesOf({ dodge: 'KeyU', sneak: 'KeyI' }));

    expect(codesOf(keys, 'dodge')).toEqual(['KeyU']);
    expect(codesOf(keys, 'interface')).toEqual(['KeyO']);
  });

  it('goes as well for the key of the oil, which takes the next of its own', () => {
    const one = bindingsOf(keyChoicesOf({ dodge: 'Digit5' }));
    const two = bindingsOf(keyChoicesOf({ dodge: 'Digit5', sneak: 'Digit6' }));

    expect(codesOf(one, 'dodge')).toEqual(['Digit5']);
    expect(codesOf(one, 'oil')).toEqual(['Digit6']);
    expect(codesOf(two, 'oil')).toEqual(['Digit7']);
  });

  it('gives way where every key that the later one could take instead is chosen too', () => {
    const all = { dodge: 'KeyX', sneak: 'KeyZ', run: 'KeyV', drop: 'KeyH', throw: 'KeyY' };
    const keys = bindingsOf(keyChoicesOf(all));

    for (const id of IDS) expect(codesOf(keys, id).length, id).toBeGreaterThan(0);
  });

  it('is not given to another act while the later one has it as its own', () => {
    expect(withKey({}, 'dodge', 'KeyX')).toEqual({ refused: 'taken', by: 'weapon' });
    expect(codesOf(bindingsOf(), 'weapon')).toEqual(['KeyX']);
  });
});

describe('the swap, which took G, and the drop, which went to H', () => {
  const keys = (stored: Record<string, string>): Bindings => bindingsOf(keyChoicesOf(stored));

  it('are on G and H for one who chose nothing', () => {
    expect(codesOf(keys({}), 'swap')).toEqual(['KeyG']);
    expect(codesOf(keys({}), 'drop')).toEqual(['KeyH']);
  });

  it('keeps the drop on G for who chose that, and the swap takes another', () => {
    expect(codesOf(keys({ drop: 'KeyG' }), 'drop')).toEqual(['KeyG']);
    expect(codesOf(keys({ drop: 'KeyG' }), 'swap')).toEqual(['KeyL']);
    expect(keys({ drop: 'KeyG' }).KeyH).toBeUndefined();
  });

  it.each([
    ['G', 'KeyG', 'swap', 'KeyL'],
    ['H', 'KeyH', 'drop', 'Comma'],
  ])('keeps another act on %s where it was chosen', (_what, code, moved, to) => {
    const bound = keys({ dodge: code });

    expect(codesOf(bound, 'dodge')).toEqual([code]);
    expect(codesOf(bound, moved)).toEqual([to]);
  });

  it('give the weapon no spare key that the drop is on', () => {
    const bound = keys({ dodge: 'KeyX', sneak: 'KeyZ', run: 'KeyV' });

    expect(codesOf(bound, 'weapon')).toEqual(['KeyY']);
    expect(codesOf(bound, 'drop')).toEqual(['KeyH']);
  });

  it('leave no key to two acts, whatever is chosen of theirs', () => {
    const chosen = ['KeyG', 'KeyH', 'KeyL', 'Comma', 'KeyF'];
    for (const first of chosen) {
      for (const second of chosen) {
        const bound = keys({ weapon: first, interact: second });
        for (const id of IDS) expect(codesOf(bound, id).length, id).toBeGreaterThan(0);
      }
    }
  });
});

describe('what is stored of the keys', () => {
  it('is kept where it is good', () => {
    const stored = { interact: 'KeyG', drop: 'KeyF', 'skill-1': 'Mouse1' };

    expect(keyChoicesOf(stored)).toEqual(stored);
  });

  it.each<[string, Record<string, unknown>, Record<string, string>]>([
    ['is not a text', { dodge: 7, sneak: 'KeyX' }, { sneak: 'KeyX' }],
    ['names an unknown act', { jump: 'KeyX' }, {}],
    ['is no key', { dodge: 'Hyper' }, {}],
    ['is Escape', { dodge: 'Escape' }, {}],
    ['is the key of the panel', { dodge: 'Backquote' }, {}],
    ['is Ctrl', { dodge: 'ControlLeft' }, {}],
    ['is Alt', { dodge: 'AltRight' }, {}],
    ['is Cmd', { dodge: 'MetaLeft' }, {}],
    ['is a function key', { dodge: 'F5' }, {}],
    ['is Tab', { dodge: 'Tab' }, {}],
    ['is the second Shift by its own name', { dodge: 'ShiftRight' }, {}],
    ['is a side button', { dodge: 'Mouse3' }, {}],
    ['is a button for the halt', { pause: 'Mouse1' }, {}],
    ['is a button for the sound', { mute: 'Mouse1' }, {}],
    // The act that comes first in the table keeps it.
    ['is there twice', { dodge: 'KeyX', sneak: 'KeyX' }, { sneak: 'KeyX' }],
    ['is the only key of another act', { interact: 'KeyT' }, {}],
    ['is a Shift that leaves no key to run', { dodge: 'ShiftLeft' }, {}],
  ])('gives way where it %s', (_what, stored, kept) => {
    expect(keyChoicesOf(stored)).toEqual(kept);
  });

  it('gives way down a chain, until every act has a key', () => {
    // Drop takes the key of the free hand, which has a choice that leaves throw without one.
    expect(keyChoicesOf({ interact: 'KeyT', drop: 'KeyF' })).toEqual({});
  });

  it.each(['{"keys":7}', '{"keys":[]}', '{"keys":null}', '{"keys":"KeyX"}', '{"keys":{}}'])(
    'gives the table for %s',
    (text) => {
      expect(pageOf(text)).toEqual(KEYS);
    },
  );

  // Whatever is stored, a page can be played.
  it('gives each act a key and each key one act, whatever it is', async () => {
    const codes = [
      // The spare keys of the weapon among them.
      ...new Set([
        ...Object.keys(KEYS),
        'KeyZ',
        'KeyV',
        'KeyH',
        'KeyY',
        // And of the swap and the drop.
        'KeyL',
        'Period',
        'Digit0',
        'Comma',
        'Semicolon',
        'ArrowUp',
        'Mouse1',
        'Mouse4',
        'F1',
        'Tab',
      ]),
    ];
    const act = fc.oneof(fc.constantFrom(...IDS), fc.string());
    const code = fc.oneof(fc.constantFrom(...codes), fc.string(), fc.jsonValue());
    const keys = fc.oneof(fc.dictionary(act, code, { maxKeys: 30 }), fc.jsonValue());

    await fc.assert(
      fc.property(keys, (stored) => {
        const bindings = pageOf(JSON.stringify({ keys: stored }));

        // A code holds one act by itself, so an act that had lost its key to another would be bare.
        // The two Shifts count as one key.
        for (const { id } of CHANGEABLE) {
          const own = codesOf(bindings, id).filter((one) => one !== 'Escape');
          expect(new Set(own.map(keyOfCode)).size, id).toBe(1);
        }
        // The fixed keys stay, whatever is stored.
        expect(codesOf(bindings, 'pause')).toContain('Escape');
        expect(codesOf(bindings, 'panel')).toEqual(['Backquote', 'IntlBackslash']);
      }),
      { numRuns: 1000 },
    );
  });
});

describe('to give an act a key', () => {
  it('stores only what differs from the table', () => {
    expect(withKey({}, 'dodge', 'KeyL')).toEqual({ keys: { dodge: 'KeyL' } });
    expect(withKey({ dodge: 'KeyL' }, 'dodge', 'Space')).toEqual({ keys: {} });
    expect(withKey({ run: 'KeyX' }, 'run', 'ShiftRight')).toEqual({ keys: {} });
    expect(withKey({}, 'pause', 'KeyP')).toEqual({ keys: {} });
    expect(withKey({}, 'dodge', 'ShiftRight')).toEqual({ refused: 'taken', by: 'run' });
  });

  it('refuses the key of another act, and names it', () => {
    expect(withKey({}, 'dodge', 'KeyC')).toEqual({ refused: 'taken', by: 'sneak' });
    expect(withKey({ sneak: 'KeyX' }, 'dodge', 'KeyX')).toEqual({ refused: 'taken', by: 'sneak' });
    // Once that act has another, the key is free.
    expect(withKey({ sneak: 'KeyX' }, 'dodge', 'KeyC')).toEqual({
      keys: { sneak: 'KeyX', dodge: 'KeyC' },
    });
  });

  it.each([
    ['ControlLeft', 'modifier'],
    ['AltRight', 'modifier'],
    ['MetaLeft', 'modifier'],
    ['OSRight', 'modifier'],
    ['F1', 'function'],
    ['F12', 'function'],
    ['Backquote', 'panel'],
    ['IntlBackslash', 'panel'],
    ['Escape', 'halt'],
    ['Mouse3', 'side'],
    ['Tab', 'kept'],
    ['CapsLock', 'kept'],
    ['ContextMenu', 'kept'],
    ['', 'kept'],
  ])('refuses %s as %s', (code, why) => {
    expect(withKey({}, 'dodge', code)).toEqual({ refused: why });
  });

  it.each(['pause', 'mute', 'interface'])('refuses a mouse button for %s', (id) => {
    expect(withKey({}, id, 'Mouse1')).toEqual({ refused: 'button' });
  });
});

describe('Escape', () => {
  it.each(['', '{"keys":{"pause":"KeyX"}}', '{"keys":{"dodge":"Escape","pause":"Escape"}}'])(
    'halts whatever is stored: %s',
    (text) => {
      const keys = new EventTarget();
      let halts = 0;
      listenForHalt(keys, pageOf(text), () => {
        halts += 1;
      });

      keys.dispatchEvent(Object.assign(new Event('keydown'), { code: 'Escape' }));

      expect(halts).toBe(1);
    },
  );
});
