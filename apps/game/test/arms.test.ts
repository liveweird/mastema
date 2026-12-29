// What a figure has in its hands, by what its character is doing.
import { describe, expect, it } from 'vitest';

import { createArms } from '../src/render/characters/arms';

/** Things that say whether they were put away last, and a sling for the other hand. */
function hands() {
  const away = { knife: false, crossbow: false, bow: false };
  const put = (name: keyof typeof away) => (stowed: boolean) => {
    away[name] = stowed;
  };
  const stowed = { bone: 'hips', at: { x: 0, y: 0, z: 0 }, turn: { x: 0, y: 0, z: 0 } };
  const arms = createArms(
    [
      { only: { for: ['knife'], stowed, both: false }, stow: put('knife') },
      { only: { for: ['crippling-bolt'], stowed, both: true }, stow: put('crossbow') },
    ],
    put('bow'),
  );
  return { away, arms };
}

describe('the things in the hands', () => {
  it.each([
    ['stands free', null, false, { knife: true, crossbow: true, bow: false }],
    ['uses a skill of neither', 'quick-shot', false, { knife: true, crossbow: true, bow: false }],
    ['uses the knife', 'knife', false, { knife: false, crossbow: true, bow: false }],
    // It takes both hands, so the bow goes where a torch would put it.
    ['uses the crossbow', 'crippling-bolt', false, { knife: true, crossbow: false, bow: true }],
    ['carries a torch', null, true, { knife: true, crossbow: true, bow: true }],
    ['uses the knife with a torch', 'knife', true, { knife: false, crossbow: true, bow: true }],
  ])('are as they should be while he %s', (_, skill, torch, expected) => {
    const { away, arms } = hands();

    arms({ skill, torch, wields: null });

    expect(away).toEqual(expected);
  });

  it('come back when the skill is over', () => {
    const { away, arms } = hands();

    arms({ skill: 'crippling-bolt', torch: false, wields: null });
    arms({ skill: null, torch: false, wields: null });

    expect(away).toEqual({ knife: true, crossbow: true, bow: false });
  });

  it('need no other hand', () => {
    expect(() => {
      createArms([], undefined)({ skill: null, torch: true, wields: null });
    }).not.toThrow();
  });

  it('are of the weapon that he holds, and no other of them is drawn', () => {
    const drawn = { sword: false, axe: false };
    const show = (name: keyof typeof drawn) => (shown: boolean) => {
      drawn[name] = shown;
    };
    const arms = createArms([], undefined, [
      { wielded: null, show: show('sword') },
      { wielded: 'axe', show: show('axe') },
    ]);
    // From the first moment on, before anybody has been asked what he does.
    expect(drawn).toEqual({ sword: true, axe: false });

    arms({ skill: null, torch: false, wields: 'axe' });
    expect(drawn).toEqual({ sword: false, axe: true });
    arms({ skill: null, torch: false, wields: null });
    expect(drawn).toEqual({ sword: true, axe: false });
  });
});
