import { describe, expect, it } from 'vitest';

import { createSwitches, type Switch } from '../src/debug/picture';

/** The switches of a picture, which writes down what it is told to leave out. */
function switches(off: readonly Switch[] = []) {
  const drawn: (readonly Switch[])[] = [];
  const picture = createSwitches(off, (left) => {
    drawn.push(left);
  });
  return { picture, drawn };
}

describe('the switches while the game runs', () => {
  it('start as the URL has them, and draw nothing until asked', () => {
    const { picture, drawn } = switches(['bloom']);

    expect([picture.isOn('bloom'), picture.isOn('fog')]).toEqual([false, true]);
    expect(drawn).toEqual([]);
  });

  it('draw the picture anew with what is then off', () => {
    const { picture, drawn } = switches(['bloom']);

    picture.set('grading', false);
    picture.set('fog', false);
    picture.set('bloom', true);

    expect(drawn).toEqual([
      ['bloom', 'grading'],
      ['fog', 'bloom', 'grading'],
      ['fog', 'grading'],
    ]);
    expect(picture.isOn('bloom')).toBe(true);
  });

  it('draw it anew after a number has changed, with the same left out', () => {
    const { picture, drawn } = switches(['vignette']);

    picture.apply();

    expect(drawn).toEqual([['vignette']]);
  });
});
