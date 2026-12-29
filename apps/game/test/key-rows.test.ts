// What the panel of the keys says (`src/page/keys.ts`).
import { describe, expect, it } from 'vitest';

import { CHANGEABLE } from '../src/input/bindings';
import { keyRowsOf, refusalLine } from '../src/page/keys';

const rowOf = (id: string, choices = {}) => keyRowsOf(choices).find((row) => row.id === id);

describe('the rows of the keys', () => {
  it('are one for each act that can be changed, with its key', () => {
    const rows = keyRowsOf({});

    expect(rows.map(({ id }) => id).sort()).toEqual(CHANGEABLE.map(({ id }) => id).sort());
    for (const { id, name, keys } of rows) {
      expect(name, id).not.toBe('');
      expect(keys, id).not.toBe('');
    }
    expect(rowOf('run')?.keys).toBe('Shift');
    // Escape is no key that can be changed.
    expect(rowOf('pause')?.keys).toBe('P');
  });

  it('name a place among the skills by the skills of every class', () => {
    expect(rowOf('skill-1')?.name).toBe('Skill 1 (Cleave, Stab, Quick Shot)');
    // The last is the bandage, which every class has.
    expect(rowOf('skill-6')?.name).toBe('Skill 6 (Bandage)');
    expect(rowOf('potion')).toMatchObject({ name: 'Healing potion', keys: '3' });
    expect(rowOf('elixir')).toMatchObject({ name: 'Elixir', keys: '4' });
    expect(rowOf('weapon')).toMatchObject({ name: 'Change weapon', keys: 'X' });
  });

  it('keep the skills together, in the order of their places', () => {
    const ids = keyRowsOf({}).map(({ id }) => id);
    const first = ids.indexOf('skill-1');

    expect(ids.slice(first, first + 6)).toEqual(
      [1, 2, 3, 4, 5, 6].map((n) => `skill-${String(n)}`),
    );
  });

  it('show what is chosen', () => {
    expect(rowOf('dodge', { dodge: 'Mouse1' })?.keys).toBe('MMB');
    expect(rowOf('up', { up: 'ArrowUp' })?.keys).toBe('↑');
    expect(rowOf('mute', { mute: 'Numpad5' })?.keys).toBe('Num 5');
    expect(rowOf('pause', { pause: 'BracketLeft' })?.keys).toBe('[');
  });

  it('say which act has a key that is refused', () => {
    expect(refusalLine({ refused: 'taken', by: 'sneak' }, 'KeyC')).toBe('C is taken by Sneak.');
  });

  it.each(['modifier', 'function', 'panel', 'halt', 'side', 'button', 'kept'] as const)(
    'say a plain word for %s',
    (why) => {
      expect(refusalLine({ refused: why }, 'KeyX')).toMatch(/^[A-Z].*\.$/);
    },
  );
});
