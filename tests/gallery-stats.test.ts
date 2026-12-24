// The numbers that `make gallery` gives for each picture (docs/milestones/m2.md, decision 29).
import { describe, expect, it } from 'vitest';

import { type GalleryShot, pageOf, statsOf } from '../e2e/gallery/stats';

type Colour = readonly [number, number, number];

/** A picture of 20 by 10 pixels in which each half has one colour. */
function halves(left: Colour, right: Colour) {
  const data = new Uint8Array(20 * 10 * 3);
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 20; x++) data.set(x < 10 ? left : right, (y * 20 + x) * 3);
  }
  return { data, width: 20, height: 10 };
}

const at = (name: string, x: number, y = 0.5) => ({ name, x, y });

describe('the numbers of a picture', () => {
  it('give the share of pixels darker than 6 and brighter than 128', () => {
    expect(statsOf(halves([5, 5, 5], [129, 129, 129]), [])).toMatchObject({
      dark: 0.5,
      bright: 0.5,
    });
    expect(statsOf(halves([6, 6, 6], [128, 128, 128]), [])).toMatchObject({ dark: 0, bright: 0 });
  });

  it('give the mean saturation of what is not black', () => {
    // Half a grey and half a pure red.
    expect(statsOf(halves([90, 90, 90], [200, 0, 0]), []).saturation).toBeCloseTo(0.5, 3);
    // Black has no colour to speak of: one step of red in it would count as a pure red.
    expect(statsOf(halves([1, 0, 0], [200, 100, 100]), []).saturation).toBeCloseTo(0.5, 3);
    expect(statsOf(halves([0, 0, 0], [0, 0, 0]), []).saturation).toBe(0);
  });

  it('give the brightness and the hue at each place', () => {
    const { places } = statsOf(halves([200, 100, 0], [0, 0, 240]), [at('a', 0.25), at('b', 0.75)]);

    expect(places).toEqual([
      { name: 'a', brightness: 114, hue: 30 },
      { name: 'b', brightness: 17.3, hue: 240 },
    ]);
  });

  it('give no hue to what is grey or black', () => {
    const { places } = statsOf(halves([90, 90, 90], [2, 0, 0]), [at('a', 0.25), at('b', 0.75)]);

    expect(places.map(({ hue }) => hue)).toEqual([null, null]);
  });

  it('give nothing for a place that lies outside the picture', () => {
    const { places } = statsOf(halves([90, 90, 90], [90, 90, 90]), [at('out', 1.2)]);

    expect(places).toEqual([{ name: 'out', brightness: null, hue: null }]);
  });
});

describe('the page of the gallery', () => {
  const shot: GalleryShot = {
    name: 'duel-start',
    room: 'duel',
    seed: 1,
    tick: 1,
    off: [],
    dark: 0.42,
    bright: 0.031,
    saturation: 0.2,
    places: [{ name: 'floor <goblin>', brightness: 71.5, hue: null }],
  };

  it('shows every picture with its numbers and the address that opens it', () => {
    const page = pageOf([shot, { ...shot, name: 'bay', room: 'bay' }]);

    expect(page).toContain('src="duel-start.png"');
    expect(page).toContain('src="bay.png"');
    expect(page).toContain('?shot=duel-start');
    expect(page).toContain('42.0 %');
    expect(page).toContain('3.1 %');
    expect(page).toContain('0.20');
    expect(page).toContain('71.5');
    // A name is text, never markup.
    expect(page).toContain('floor &lt;goblin&gt;');
  });
});
