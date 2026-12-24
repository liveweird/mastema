import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { entry, FEEL } from '../src/content';
import { createFlashView } from '../src/feel/view';

const GOBLIN = 1;

/** A figure of two meshes, found as the engine finds it. */
function rig() {
  const own = [new pc.StandardMaterial(), new pc.StandardMaterial()];
  const meshes = own.map((material) => ({ material }));
  const figure = { findComponents: () => [{ meshInstances: meshes }] };
  const app = { root: { findByTag: () => [figure] } } as unknown as pc.AppBase;
  const flash = createFlashView(app, entry(FEEL, 'standard').flash);
  return { own, meshes, flash };
}

describe('the flash of a struck figure', () => {
  it('lies over it with as much as is drawn of it, and follows it as it fades', () => {
    const { own, meshes, flash } = rig();

    flash(GOBLIN, true, 0.5);
    const [over] = meshes.map(({ material }) => material);
    expect(own).not.toContain(over);
    expect(meshes.every(({ material }) => material === over)).toBe(true);
    expect(over?.opacityDither).toBe(pc.DITHER_BAYER8);
    expect(over?.alphaDither).toBe(0.5);

    flash(GOBLIN, true, 0.25);
    expect(meshes.every(({ material }) => material === over)).toBe(true);
    expect(over?.alphaDither).toBe(0.25);
    // What it is made of keeps the share that the figure gives it.
    expect(own.map(({ alphaDither }) => alphaDither)).toEqual([1, 1]);
  });

  it('gives every mesh its own material back, and starts with the share of its time', () => {
    const { own, meshes, flash } = rig();
    flash(GOBLIN, true, 0.25);
    flash(GOBLIN, false, 0.25);
    expect(meshes.map(({ material }) => material)).toEqual(own);
    meshes.forEach(({ material }, i) => {
      expect(material).toBe(own[i]);
    });

    flash(GOBLIN, true, 1);
    expect(meshes[0]?.material.alphaDither).toBe(1);
  });
});
