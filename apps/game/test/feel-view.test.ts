// What of the feel is made once for the picture, and follows content/ when the panel changes it.
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, FEEL, PIECES, ROOMS } from '../src/content';
import { createDuel } from '../src/duel';
import { createSparkView } from '../src/feel/spark-view';
import { createSparks } from '../src/feel/sparks';
import { createFlashView, figureTag } from '../src/feel/view';
import { boxesOf } from '../src/world/pieces';
import { FakeWorld } from '@mastema/sim/testing';
import { headlessApp } from './headless';

describe('the flash', () => {
  it('takes its colour and glow anew when they have changed', () => {
    const numbers = structuredClone(entry(FEEL, 'standard').flash);
    const mesh = { material: null as pc.Material | null };
    const figure = { findComponents: () => [{ meshInstances: [mesh] }] };
    const app = {
      root: { findByTag: (tag: string) => (tag === figureTag(0) ? [figure] : []) },
    } as unknown as pc.AppBase;
    const flash = createFlashView(app, numbers);
    flash(0, true, 1);

    numbers.colour = [0, 1, 0];
    numbers.glow = 7;
    flash.retune();

    const material = mesh.material as unknown as pc.StandardMaterial;
    expect([material.emissive.r, material.emissive.g, material.emissive.b]).toEqual([0, 1, 0]);
    expect(material.emissiveIntensity).toBe(7);
  });

  it('takes the shadow of a figure with it as far as the figure is gone', () => {
    const mesh = { material: null as pc.Material | null };
    const figure = { findComponents: () => [{ meshInstances: [mesh] }] };
    const app = { root: { findByTag: () => [figure] } } as unknown as pc.AppBase;
    createFlashView(app, entry(FEEL, 'standard').flash)(0, true, 0.25);

    const material = mesh.material as unknown as pc.StandardMaterial;
    expect(material.alphaDither).toBe(0.25);
    expect(material.opacityShadowDither).toBe(pc.DITHER_BAYER8);
  });
});

describe('the flash in the build before the run', () => {
  it('lights up every figure it is asked about, at a share of nothing', () => {
    const own = new pc.StandardMaterial();
    const mesh = { material: own as pc.Material | null };
    const figure = { findComponents: () => [{ meshInstances: [mesh] }] };
    const app = { root: { findByTag: () => [figure] } } as unknown as pc.AppBase;
    const flash = createFlashView(app, entry(FEEL, 'standard').flash);

    const warmed = flash.warm();
    flash(0, false, 1);
    expect(mesh.material).not.toBe(own);
    expect((mesh.material as unknown as pc.StandardMaterial).alphaDither).toBe(0);

    warmed();
    flash(0, false, 1);
    expect(mesh.material).toBe(own);
  });
});

describe('the sparks', () => {
  it('take their colours and glows anew when they have changed', () => {
    const room = entry(ROOMS, 'practice');
    const numbers = structuredClone(entry(FEEL, 'standard').sparks);
    const app = headlessApp();
    const duel = createDuel({
      room,
      seed: 1,
      world: new FakeWorld(boxesOf(room, PIECES, BURNABLES)),
    });
    const sparks = createSparkView(
      app,
      new pc.Entity(),
      numbers,
      createSparks(duel, numbers, () => 1),
    );
    const materialOf = (name: string) =>
      (app.root.findByName(name) as pc.Entity).render?.meshInstances[0]
        ?.material as pc.StandardMaterial;

    numbers.parried.colour = [0, 0, 1];
    numbers.parried.glow = 9;
    sparks.retune();

    const parried = materialOf('spark-parried');
    expect([parried.emissive.r, parried.emissive.g, parried.emissive.b]).toEqual([0, 0, 1]);
    expect(parried.emissiveIntensity).toBe(9);
    expect(materialOf('spark-blocked').emissiveIntensity).toBe(numbers.blocked.glow);
  });
});
