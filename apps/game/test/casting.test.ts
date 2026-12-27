// What of a character casts a shadow, and where its torch is drawn.
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { castShadows } from '../src/render/characters/casting';
import { ditherable } from '../src/render/characters/fade';
import { createDirt, createPaints, wornMaterial } from '../src/render/characters/surfaces';
import { Hands } from '../src/render/characters/torch';
import {
  addShadowProxies,
  CARRIED_LAYERS,
  CARRIERS,
  castingBoxes,
  FIGURES,
  LIT_LAYERS,
} from '../src/scene/shadow-proxies';
import { headlessApp } from './headless';

const GRIP = { bone: 'hand', at: { x: 0, y: 0.1, z: 0 }, above: 0.5, shield: null };
const WARRIOR = 0;

/** A room, and the body of the Warrior. */
function scene() {
  const app = headlessApp();
  addShadowProxies(app, [], []);
  app.root.addComponent('light', { type: 'omni', layers: LIT_LAYERS });

  const body = new pc.Entity('body');
  body.addComponent('render', { type: 'box', castShadows: false });
  const hand = new pc.Entity('hand');
  hand.setLocalPosition(1, 1, 2);
  body.addChild(hand);
  app.root.addChild(body);
  const meshes = body.render?.meshInstances ?? [];
  const casters = (layer: number) => app.scene.layers.getLayerById(layer)?.shadowCasters ?? [];
  return { app, body, meshes, casters };
}

describe('the shadow of a figure', () => {
  it.each([
    [false, FIGURES, CARRIERS],
    [true, CARRIERS, FIGURES],
  ])('is cast by a copy that no camera sees, who carries a light: %s', (carries, own, other) => {
    const { body, meshes, casters } = scene();
    castShadows(meshes, carries);

    expect(casters(own)).toHaveLength(1);
    expect(casters(other)).toHaveLength(0);
    expect(casters(pc.LAYERID_WORLD)).toHaveLength(0);
    // The same material: it fades with the figure.
    expect(casters(own)[0]?.material).toBe(meshes[0]?.material);

    body.enabled = false;
    expect(casters(own)).toHaveLength(0);
  });

  it('moves from one kind of light to the other as he takes up a torch or lets it go', () => {
    const { meshes, casters } = scene();
    const carry = castShadows(meshes, true);

    carry(false);
    expect(casters(FIGURES)).toHaveLength(1);
    expect(casters(CARRIERS)).toHaveLength(0);

    carry(true);
    expect(casters(FIGURES)).toHaveLength(0);
    expect(casters(CARRIERS)).toHaveLength(1);
  });

  // The engine drops the bones of what is not drawn, and makes new ones when it is drawn again.
  it('shares the bones of the figure, also after it was out of sight', () => {
    const { app, casters } = scene();
    const mesh = pc.Mesh.fromGeometry(app.graphicsDevice, new pc.BoxGeometry());
    mesh.skin = new pc.Skin(app.graphicsDevice, [new pc.Mat4()], ['bone']);
    const figure = new pc.Entity('figure');
    figure.addChild(new pc.Entity('bone'));
    const drawn = new pc.MeshInstance(mesh, new pc.StandardMaterial(), figure);
    figure.addComponent('render', { meshInstances: [drawn], castShadows: false });
    if (figure.render) figure.render.rootBone = figure;
    app.root.addChild(figure);
    castShadows([drawn], false);

    const first = drawn.skinInstance;
    expect(first).toBeTruthy();
    expect(casters(FIGURES)[0]?.skinInstance).toBe(first);

    figure.enabled = false;
    figure.enabled = true;
    expect(drawn.skinInstance).not.toBe(first);
    expect(casters(FIGURES)[0]?.skinInstance).toBe(drawn.skinInstance);
  });

  it('fades with the figure, for its material dithers its shadow', () => {
    const { app } = scene();
    const paints = createPaints(app.graphicsDevice, 'nobody', []);
    const worn = wornMaterial(paints, createDirt(app.graphicsDevice), 1);
    expect(worn.opacityShadowDither).toBe(pc.DITHER_BAYER8);
    expect(ditherable(new pc.StandardMaterial()).opacityShadowDither).toBe(pc.DITHER_BAYER8);
  });

  it('does not count among those of the room', () => {
    const { app, meshes } = scene();
    castShadows(meshes, false);
    expect(castingBoxes(app)).toEqual([]);
  });
});

describe('the light in a hand', () => {
  it('takes no shadow from whoever carries one, and every other light does', () => {
    expect(CARRIED_LAYERS).toEqual(LIT_LAYERS.filter((layer) => layer !== CARRIERS));
    expect(CARRIED_LAYERS).toContain(FIGURES);
    expect(LIT_LAYERS).toContain(CARRIERS);
  });
});

describe('the hands', () => {
  it('hold a torch where the bone is, until they let it go', () => {
    const { body } = scene();
    const hands = new Hands();
    const hold = hands.give(WARRIOR, body, GRIP);
    expect(hands.of(WARRIOR)).toBeNull();

    hold(true);
    expect(hands.of(WARRIOR)?.distance(new pc.Vec3(1, 1.6, 2))).toBeLessThan(1e-6);
    body.setLocalPosition(3, 0, 0);
    hold(true);
    expect(hands.of(WARRIOR)?.distance(new pc.Vec3(4, 1.6, 2))).toBeLessThan(1e-6);

    hold(false);
    expect(hands.of(WARRIOR)).toBeNull();
  });

  it('leave the torch of one without a grip at its light', () => {
    const hands = new Hands();
    hands.give(WARRIOR, scene().body, null)(true);
    expect(hands.of(WARRIOR)).toBeNull();
  });

  it('need the bone that a grip names', () => {
    const grip = { ...GRIP, bone: 'tail' };
    expect(() => new Hands().give(WARRIOR, scene().body, grip)).toThrow("no bone 'tail'");
  });
});
