// The light that lifts a figure off the floor. How it looks is held by e2e/characters.spec.ts.
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { liftBy, withLift } from '../src/render/characters/lift';

describe('the lift of a figure', () => {
  it('goes by the light level, between none and all of it', () => {
    const material = new pc.StandardMaterial();
    const light = (): unknown => material.getParameter('figure_light');
    for (const [level, share] of [
      [0, 0],
      [0.4, 0.4],
      [3, 1],
    ] as const) {
      liftBy([material], level);
      expect(light()).toMatchObject({ data: share });
    }
  });

  it('is nothing without light, for all of it is multiplied by the level', () => {
    const line = withLift('finalRgb = finalRgb + litArgs_emission;').split('\n').at(-1);
    expect(line).toMatch(
      /^\s*finalRgb = finalRgb \+ litArgs_albedo \* uniform\.figure_light \* \(/,
    );
  });

  it('refuses a shader that it does not know', () => {
    expect(() => withLift('something else')).toThrow('another way');
  });
});
