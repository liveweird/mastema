import { describe, expect, it } from 'vitest';

import { type FlameShown, flameAt } from '../src/render/flames';
import { flameStretch } from '../src/render/lights';
import type { Tongue } from '../src/scene/light-looks';

const TONGUE: Tongue = { at: { x: 0.1, y: 0.05, z: -0.2 }, width: 0.2, height: 0.5, glow: 8 };

const shown = (stretch: number, seconds: number, seed = 3): FlameShown =>
  flameAt(TONGUE, stretch, seconds, seed, { foot: 0, width: 0, height: 0, lean: 0, rise: 0 });

describe('a flame', () => {
  it.each([0.3, 0.8, 1, 1.4])('is as high as its brightness says, at %s of its own', (stretch) => {
    for (let tick = 0; tick < 200; tick++) {
      expect(shown(stretch, tick / 60).height).toBeCloseTo(TONGUE.height * stretch, 9);
    }
  });

  it('keeps its foot on what burns, however high it leaps', () => {
    const foot = TONGUE.at.y - TONGUE.height / 2;
    for (const stretch of [0.3, 1, 1.6]) expect(shown(stretch, 2).foot).toBeCloseTo(foot, 9);
  });

  it('is the same for the same tick, and moves from one to the next', () => {
    for (const tick of [0, 53, 120, 99_999]) {
      expect(shown(1, tick / 60)).toEqual(shown(1, tick / 60));
      expect(shown(1, tick / 60)).not.toEqual(shown(1, (tick + 1) / 60));
    }
  });

  it('leans no farther than its own width, and not in step with another', () => {
    let apart = 0;
    for (let tick = 0; tick < 2000; tick++) {
      const { lean } = shown(1, tick / 60);
      expect(Math.abs(lean)).toBeLessThanOrEqual(TONGUE.width);
      apart = Math.max(apart, Math.abs(lean - shown(1, tick / 60, 4).lean));
    }
    expect(apart).toBeGreaterThan(TONGUE.width / 4);
  });

  // The shader counts in 32 bits, so a large number would make the flame jump.
  it('hands the shader small numbers after hours of play', () => {
    const { rise } = shown(1, 36_000);
    expect(rise).toBeGreaterThanOrEqual(0);
    expect(rise).toBeLessThan(256);
  });

  it('is at its lowest when its light is all but gone', () => {
    const light = { brightness: 0.001, source: { brightness: 1 } } as never;
    expect(shown(flameStretch(light), 1).height).toBeCloseTo(0.3 * TONGUE.height, 9);
  });
});
