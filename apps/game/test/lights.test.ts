import type { LightSource } from '@mastema/contracts';
import type { SimLight } from '@mastema/sim';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import {
  copyLight,
  engineIntensity,
  FLAME_HEIGHT,
  flameHeight,
  INTENSITY_PER_BRIGHTNESS,
} from '../src/render/lights';

const SOURCE: LightSource = {
  id: 'test-flame',
  colour: [0.1, 0.2, 0.3],
  brightness: 1,
  reach: 7,
  flicker: { amount: 0, perSecond: 0 },
  canBePutOut: true,
  castsShadows: false,
  shape: { kind: 'point' },
  drawnAs: 'flame',
};

const simLight = (brightness: number, source = SOURCE): SimLight => ({
  source,
  position: { x: 0, y: 0, z: 0 },
  lit: brightness > 0,
  brightness,
  carriedBy: null,
  cone: null,
});

/** How PlayCanvas turns an intensity into the light it gives (`scene/light.js`). */
const lightGiven = (intensity: number): number => (intensity >= 1 ? intensity : intensity ** 2.2);

describe('copyLight', () => {
  /** An engine light in name only. Like the engine's, it keeps its own copy of the colour. */
  const drawn = () => {
    const colour = new pc.Color();
    return {
      get color() {
        return colour;
      },
      set color(value: pc.Color) {
        colour.copy(value);
      },
      intensity: 0,
      range: 0,
      castShadows: true,
    };
  };

  it('takes colour, reach, shadows and brightness from the simulation', () => {
    const to = drawn();

    copyLight(simLight(0.9), to, new pc.Color());

    expect([to.color.r, to.color.g, to.color.b]).toEqual([0.1, 0.2, 0.3]);
    expect(to.range).toBe(7);
    expect(to.castShadows).toBe(false);
    expect(to.intensity).toBe(engineIntensity(0.9));
  });

  it('follows each change of brightness', () => {
    const to = drawn();
    const colour = new pc.Color();

    copyLight(simLight(1.2), to, colour);
    copyLight(simLight(0), to, colour);

    expect(to.intensity).toBe(0);
  });
});

describe('engineIntensity', () => {
  it.each([0, 0.1, 0.4, 0.5, 0.77, 1, 1.23, 3])(
    'gives light in proportion to a brightness of %s',
    (brightness) => {
      expect(lightGiven(engineIntensity(brightness))).toBeCloseTo(
        brightness * INTENSITY_PER_BRIGHTNESS,
        10,
      );
    },
  );
});

describe('the height of a flame', () => {
  it('follows the brightness', () => {
    expect(flameHeight(1)).toBe(FLAME_HEIGHT);
    expect(flameHeight(1.2)).toBeGreaterThan(flameHeight(0.8));
  });

  it('stays within what looks like fire', () => {
    expect(flameHeight(0.01)).toBeCloseTo(FLAME_HEIGHT * 0.3, 12);
    expect(flameHeight(50)).toBeCloseTo(FLAME_HEIGHT * 1.6, 12);
  });
});
